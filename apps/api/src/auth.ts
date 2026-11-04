import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { type Config, identityConfigured, lifecycleConfigured } from './config.js';
import { Database, audit, type Queryable } from './db.js';
import { ApiError } from './errors.js';
import { decryptJson, digest, encryptJson, pkceChallenge, randomToken, safeEqual } from './crypto.js';
import { Oidc, type Tokens } from './oidc.js';

export interface Session {
  token_hash: string; account_id: string; display_name: string; issuer: string; subject: string;
  oidc_sid: string | null; csrf_token: string; encrypted_tokens: string; auth_time: string;
  access_expires_at: Date; expires_at: Date; last_seen_at: Date;
}
interface LoginData { nonce: string; verifier: string; returnTo: string; initiatedAt: number; accountId?: string; oldSessionHash?: string; action?: 'add-passkey' }
export class Auth {
  readonly sessionCookie: string; readonly transactionCookie: string;
  constructor(readonly db: Database, readonly config: Config, readonly oidc: Oidc) {
    this.sessionCookie = config.insecureLocal ? 'avaz_local_session' : '__Host-avaz_session';
    this.transactionCookie = config.insecureLocal ? 'avaz_local_login' : '__Host-avaz_login';
  }
  private cookieOptions(transaction = false) {
    return { path: '/', httpOnly: true, secure: !this.config.insecureLocal,
      sameSite: transaction ? 'lax' as const : 'strict' as const };
  }
  clearSession(reply:FastifyReply){reply.clearCookie(this.sessionCookie,this.cookieOptions());}
  private tokenHash(request: FastifyRequest): string | undefined {
    const token = request.cookies[this.sessionCookie];
    return token && /^[\w-]{43}$/.test(token) ? digest(token) : undefined;
  }
  async session(request: FastifyRequest, required = true): Promise<Session | undefined> {
    if (!identityConfigured(this.config)) { if (required) throw new ApiError(503, 'identity_unavailable'); return; }
    const hash = this.tokenHash(request);
    if (!hash) { if (required) throw new ApiError(401, 'authentication_required'); return; }
    const session = await this.db.transaction(async tx => {
      const result = await tx.query<Session>(`SELECT s.*,a.display_name FROM sessions s
        JOIN app_accounts a ON a.id=s.account_id AND a.disabled_at IS NULL
        WHERE s.token_hash=$1 AND s.expires_at>now() AND s.last_seen_at>now()-($2*interval '1 second') FOR UPDATE OF s`,
        [hash, this.config.sessionIdleSeconds]);
      const row = result.rows[0]; if (!row) return undefined;
      if (row.access_expires_at.getTime() < Date.now() + 30000) {
        const old = decryptJson<Tokens>(row.encrypted_tokens, this.config.encryptionKey!, hash);
        if (!old.refresh_token) { await tx.query('DELETE FROM sessions WHERE token_hash=$1', [hash]); return undefined; }
        let fresh: Tokens;
        try {
          fresh = await this.oidc.token({ grant_type: 'refresh_token', refresh_token: old.refresh_token });
          if (fresh.id_token) {
            const claims = await this.oidc.idToken(fresh.id_token);
            if (claims.sub !== row.subject) throw new ApiError(401, 'invalid_identity_response');
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) { await tx.query('DELETE FROM sessions WHERE token_hash=$1', [hash]); return undefined; }
          throw e;
        }
        row.encrypted_tokens = encryptJson({ ...old, ...fresh }, this.config.encryptionKey!, hash);
        row.access_expires_at = new Date(Date.now() + fresh.expires_in * 1000);
        await tx.query('UPDATE sessions SET encrypted_tokens=$2,access_expires_at=$3 WHERE token_hash=$1',
          [hash, row.encrypted_tokens, row.access_expires_at]);
      }
      await tx.query('UPDATE sessions SET last_seen_at=now() WHERE token_hash=$1', [hash]);
      return row;
    });
    if (!session && required) throw new ApiError(401, 'authentication_required');
    return session;
  }
  csrf(request: FastifyRequest, session: Session): void {
    const origin = request.headers.origin, token = request.headers['x-csrf-token'];
    if (origin !== this.config.appOrigin || typeof token !== 'string' || !safeEqual(token, session.csrf_token))
      throw new ApiError(403, 'csrf_rejected');
  }
  stepUp(session: Session): void {
    if (Date.now() / 1000 - Number(session.auth_time) > this.config.stepUpSeconds)
      throw new ApiError(403, 'step_up_required', { loginUrl: '/auth/login?stepUp=true' });
  }
  // Call after resource locks: revocation committed while this request waited must win.
  // The session share lock linearizes subsequent mutation against session deletion.
  async assertCurrent(tx: Queryable, session: Session, recent = false): Promise<void> {
    const result = await tx.query(`SELECT s.auth_time FROM sessions s
      JOIN app_accounts a ON a.id=s.account_id AND a.disabled_at IS NULL AND NOT a.identity_pending
      WHERE s.token_hash=$1 AND s.account_id=$2 AND s.expires_at>now()
      AND s.last_seen_at>now()-($3*interval '1 second') FOR SHARE OF s`,
      [session.token_hash,session.account_id,this.config.sessionIdleSeconds]);
    if (!result.rowCount) throw new ApiError(401,'authentication_required');
    if (recent) this.stepUp({...session,auth_time:result.rows[0].auth_time});
  }
  async actor(request: FastifyRequest, mutation = false, recent = false): Promise<Session> {
    const s = (await this.session(request))!;
    if (mutation) this.csrf(request, s);
    if (recent) this.stepUp(s);
    return s;
  }
  register(app: FastifyInstance): void {
    app.get('/auth/session', async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const s = await this.session(request, false);
      return s ? { authenticated: true, available: true, account: { id: s.account_id, displayName: s.display_name },
        csrfToken: s.csrf_token, expiresAt: s.expires_at.toISOString(), authTime: Number(s.auth_time) }
        : { authenticated: false, available: identityConfigured(this.config) };
    });
    app.get('/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
      this.oidc.requireConfigured();
      const query = z.object({ stepUp: z.enum(['true','false']).optional(), action:z.literal('add-passkey').optional(), returnTo: z.string().max(1000).optional() }).parse(request.query);
      if(query.action&&!lifecycleConfigured(this.config))throw new ApiError(503,'identity_lifecycle_unavailable');
      const existing = query.stepUp === 'true'||query.action ? await this.actor(request) : undefined;
      const destination = new URL(query.returnTo || '/', this.config.appOrigin);
      if (destination.origin !== this.config.appOrigin || destination.username || destination.password) throw new ApiError(400, 'invalid_return_url');
      const state = randomToken(), binding = randomToken(), hash = digest(state), verifier = randomToken(), nonce = randomToken();
      const data: LoginData = { nonce, verifier, returnTo: destination.href, initiatedAt: Date.now() / 1000,
        accountId: existing?.account_id, oldSessionHash: this.tokenHash(request),action:query.action };
      await this.db.query('DELETE FROM login_transactions WHERE expires_at<now()');
      await this.db.query('INSERT INTO login_transactions(state_hash,binding_hash,encrypted_payload,expires_at) VALUES($1,$2,$3,now()+interval \'5 minutes\')',
        [hash, digest(binding), encryptJson(data, this.config.encryptionKey!, hash)]);
      reply.setCookie(this.transactionCookie, binding, { ...this.cookieOptions(true), maxAge: 300 });
      const url = new URL(`${this.config.issuer}/protocol/openid-connect/auth`);
      url.search = new URLSearchParams({ client_id: this.config.clientId, response_type: 'code', scope: 'openid profile',
        redirect_uri: `${this.config.appOrigin}/auth/callback`, state, nonce, code_challenge: pkceChallenge(verifier),
        code_challenge_method: 'S256', max_age: existing ? '0' : String(this.config.sessionMaxSeconds),
        ...(existing ? { prompt: 'login' } : {}),...(query.action?{kc_action:'webauthn-register-passwordless'}:{}) }).toString();
      return reply.header('Cache-Control','no-store').redirect(url.href);
    });
    app.get('/auth/callback', async (request, reply) => {
      this.oidc.requireConfigured(); reply.header('Cache-Control', 'no-store').header('Referrer-Policy','no-referrer');
      const query = z.object({ state: z.string().min(1).max(200), code: z.string().max(8192).optional(),
        error: z.string().max(200).optional(), iss: z.string().max(1000).optional() }).parse(request.query);
      const binding = request.cookies[this.transactionCookie];
      reply.clearCookie(this.transactionCookie, this.cookieOptions(true));
      if (!binding) throw new ApiError(400, 'invalid_login_transaction');
      const hash = digest(query.state);
      const consumed = await this.db.query(`DELETE FROM login_transactions WHERE state_hash=$1 AND binding_hash=$2 AND expires_at>now() RETURNING encrypted_payload`,
        [hash, digest(binding)]);
      if (!consumed.rowCount || query.error || !query.code || query.iss && query.iss !== this.config.issuer)
        throw new ApiError(400, 'invalid_login_transaction');
      const data = decryptJson<LoginData>(consumed.rows[0]!.encrypted_payload, this.config.encryptionKey!, hash);
      const tokens = await this.oidc.token({ grant_type: 'authorization_code', code: query.code,
        redirect_uri: `${this.config.appOrigin}/auth/callback`, code_verifier: data.verifier });
      if (!tokens.id_token) throw new ApiError(401, 'invalid_identity_response');
      const claims = await this.oidc.idToken(tokens.id_token, data.nonce);
      if (Date.now()/1000-Number(claims.auth_time)>this.config.sessionMaxSeconds+30) throw new ApiError(401,'fresh_authentication_required');
      if (data.accountId && Number(claims.auth_time) < data.initiatedAt - 30) throw new ApiError(401, 'fresh_authentication_required');
      const token = randomToken(), tokenHash = digest(token), csrf = randomToken();
      await this.db.transaction(async tx => {
        const account = await tx.query(`INSERT INTO app_accounts(id,issuer,subject,display_name) VALUES($1,$2,$3,$4)
          ON CONFLICT(issuer,subject) DO UPDATE SET display_name=EXCLUDED.display_name RETURNING id,disabled_at,identity_pending,login_not_before`,
          [randomUUID(), this.config.issuer, claims.sub, String(claims.name || claims.preferred_username || 'Account').slice(0,120)]);
        const row = account.rows[0];
        if (row.disabled_at || data.accountId && row.id !== data.accountId) throw new ApiError(403, 'account_unavailable');
        if(row.identity_pending)throw new ApiError(409,'identity_change_pending');
        const cutoff=new Date(row.login_not_before).getTime()/1000;
        if(data.initiatedAt<cutoff||Number(claims.auth_time)<Math.floor(cutoff))throw new ApiError(401,'fresh_authentication_required');
        if (data.oldSessionHash) await tx.query('DELETE FROM sessions WHERE token_hash=$1', [data.oldSessionHash]);
        await tx.query(`INSERT INTO sessions(token_hash,account_id,issuer,subject,oidc_sid,csrf_token,encrypted_tokens,auth_time,access_expires_at,expires_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [tokenHash,row.id,this.config.issuer,claims.sub,
          typeof claims.sid === 'string' ? claims.sid : null,csrf,encryptJson(tokens,this.config.encryptionKey!,tokenHash),claims.auth_time,
          new Date(Date.now()+tokens.expires_in*1000),new Date(Date.now()+this.config.sessionMaxSeconds*1000)]);
        await audit(tx,row.id,null,data.action?'passkey.registration_returned':data.accountId ? 'session.step_up' : 'session.login');
      });
      reply.setCookie(this.sessionCookie,token,{...this.cookieOptions(),maxAge:this.config.sessionMaxSeconds});
      return reply.redirect(data.returnTo);
    });
    const logout = async (request: FastifyRequest, reply: FastifyReply) => {
      const s = await this.actor(request, true);
      await this.db.transaction(async tx => { await tx.query('DELETE FROM sessions WHERE token_hash=$1',[s.token_hash]);
        await audit(tx,s.account_id,null,'session.logout'); });
      reply.clearCookie(this.sessionCookie,this.cookieOptions());
      const logoutUrl = new URL(`${this.config.issuer}/protocol/openid-connect/logout`);
      logoutUrl.search = new URLSearchParams({client_id:this.config.clientId,post_logout_redirect_uri:`${this.config.appOrigin}/`}).toString();
      return { loggedOut:true,logoutUrl:logoutUrl.href };
    };
    app.post('/auth/logout',logout);
    // GET never mutates a session: callers must obtain CSRF and use POST.
    app.get('/auth/logout',async (_request,reply) => reply.code(405).header('Allow','POST').send({error:{code:'method_not_allowed'}}));
    app.addContentTypeParser('application/x-www-form-urlencoded',{parseAs:'string',bodyLimit:16384},(_req,body,done) => {
      try { done(null,Object.fromEntries(new URLSearchParams(body as string))); } catch(error) { done(error as Error); }
    });
    app.post('/auth/backchannel-logout',{bodyLimit:16384},async (request,reply) => {
      const body = z.object({logout_token:z.string().min(1).max(16000)}).parse(request.body);
      const p = await this.oidc.logoutToken(body.logout_token);
      await this.db.transaction(async tx => {
        await tx.query('DELETE FROM logout_replays WHERE expires_at<now()');
        const replay = await tx.query('INSERT INTO logout_replays(issuer,jti,expires_at) VALUES($1,$2,now()+interval \'10 minutes\') ON CONFLICT DO NOTHING RETURNING jti',[this.config.issuer,p.jti]);
        if (!replay.rowCount) return;
        await tx.query(`DELETE FROM sessions WHERE issuer=$1 AND ($2::text IS NULL OR oidc_sid=$2) AND ($3::text IS NULL OR subject=$3)`,
          [this.config.issuer,typeof p.sid === 'string'?p.sid:null,p.sub??null]);
        await audit(tx,null,null,'session.backchannel_logout');
      });
      return reply.code(200).send();
    });
  }
}
