import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';
import { type Config, identityConfigured } from './config.js';
import { ApiError } from './errors.js';
import { safeEqual } from './crypto.js';

const tokensSchema = z.object({ access_token: z.string().min(1), refresh_token: z.string().optional(),
  id_token: z.string().optional(), token_type: z.string(), expires_in: z.number().int().positive().max(86400) });
export type Tokens = z.infer<typeof tokensSchema>;
export class Oidc {
  private jwks;
  constructor(readonly config: Config) {
    this.jwks = config.internalIssuer ? createRemoteJWKSet(new URL(`${config.internalIssuer}/protocol/openid-connect/certs`),
      { timeoutDuration: 5000, cooldownDuration: 30000, cacheMaxAge: 600000 }) : undefined;
  }
  requireConfigured(): void { if (!identityConfigured(this.config)) throw new ApiError(503, 'identity_unavailable'); }
  async token(parameters: Record<string, string>): Promise<Tokens> {
    this.requireConfigured();
    let response: Response;
    try {
      response = await fetch(`${this.config.internalIssuer}/protocol/openid-connect/token`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ ...parameters, client_id: this.config.clientId, client_secret: this.config.clientSecret! }) });
    } catch { throw new ApiError(503, 'identity_unavailable'); }
    if (!response.ok) throw new ApiError(response.status >= 500 ? 503 : 401, response.status >= 500 ? 'identity_unavailable' : 'authentication_failed');
    const parsed = tokensSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success || parsed.data.token_type.toLowerCase() !== 'bearer') throw new ApiError(401, 'invalid_identity_response');
    return parsed.data;
  }
  async idToken(token: string, nonce?: string): Promise<JWTPayload> {
    this.requireConfigured();
    let payload: JWTPayload;
    try { ({ payload } = await jwtVerify(token, this.jwks!, { issuer: this.config.issuer,
      audience: this.config.clientId, algorithms: ['RS256'], requiredClaims: ['sub','iat','exp','auth_time'], clockTolerance: 5 })); }
    catch (error) {
      const failure = error as {code?:string;claim?:string};
      // Bounded protocol diagnostics: never return/log token values, provider bodies or identity claims.
      const allowedClaims = ['iss','aud','sub','iat','exp','auth_time'];
      throw new ApiError(401, 'invalid_identity_response', {validation:{
        code: typeof failure.code==='string' && /^ERR_JWT_|^ERR_JWS_|^ERR_JWKS_/.test(failure.code) ? failure.code : 'verification_failed',
        ...(failure.claim && allowedClaims.includes(failure.claim) ? {claim:failure.claim} : {}) }});
    }
    if ((Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== this.config.clientId) ||
      (payload.azp !== undefined && payload.azp !== this.config.clientId) ||
      typeof payload.auth_time !== 'number' || !Number.isFinite(payload.auth_time) || payload.auth_time < 0 || payload.auth_time > Date.now() / 1000 + 5 ||
      (nonce !== undefined && (typeof payload.nonce !== 'string' || !safeEqual(payload.nonce, nonce))))
      throw new ApiError(401, 'invalid_identity_response');
    return payload;
  }
  async logoutToken(token: string): Promise<JWTPayload> {
    this.requireConfigured();
    let payload: JWTPayload;
    try { ({ payload } = await jwtVerify(token, this.jwks!, { issuer: this.config.issuer,
      audience: this.config.clientId, algorithms: ['RS256'], requiredClaims: ['iat','jti','events'],
      maxTokenAge: '5m', clockTolerance: 5 })); }
    catch { throw new ApiError(400, 'invalid_logout_token'); }
    const events = payload.events as Record<string, unknown> | undefined;
    const event = events?.['http://schemas.openid.net/event/backchannel-logout'];
    if (!payload.jti || payload.nonce !== undefined || !event || typeof event !== 'object' || Array.isArray(event) ||
      !(typeof payload.sid === 'string' && payload.sid || typeof payload.sub === 'string' && payload.sub))
      throw new ApiError(400, 'invalid_logout_token');
    return payload;
  }
}
