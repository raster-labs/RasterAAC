import { test, expect, type Page } from '@playwright/test';

// Synthetic API contracts only. These tests do not qualify WebAuthn, server
// authorization, CSRF, revocation propagation or physical authenticators.
type Role = 'owner' | 'caregiver' | 'communicator' | 'auditor';
type Profile = { id: string; name: string; role: Role; revision: number; primaryOwnerId: string; ownedByMe: boolean };
const ownedId = '11111111-1111-4111-8111-111111111111';
const sharedId = '22222222-2222-4222-8222-222222222222';
const expires = '2100-01-01T00:00:00.000Z';
const token = 's'.repeat(43);
const sharingCode = 'AAC-0123456789ABCDEF0123';
type RequestRecord = { method: string; path: string; body: Record<string, unknown> };

async function mockAccount(page: Page) {
  const state = {
    authenticated: true, accountId: 'account-a', profiles: [] as Profile[],
    passkeys: [{ id: 'key-one', label: 'First test passkey', createdAt: 1 }],
    members: [{ accountId: 'account-a', displayName: 'Test owner', role: 'owner' as Role }, { accountId: 'account-b', displayName: 'Test caregiver', role: 'communicator' as Role }],
    invitations: [] as { id: string; recipientName: string; role: Role; expiresAt: string }[],
    pendingTransfers: [] as { id: string; recipientName: string; expiresAt: string }[],
    incomingTransfers: [] as { id: string; profileId: string; profileName: string; fromName: string; expiresAt: string }[],
    requests: [] as RequestRecord[], unexpected: [] as string[], errors: [] as string[],
  };
  page.on('pageerror', error => state.errors.push(error.message));
  await page.route('**/auth/session', route => route.fulfill({ json: state.authenticated ? {
    authenticated: true, csrfToken: 'synthetic-csrf', account: { id: state.accountId, displayName: 'Test owner' },
  } : { authenticated: false, available: true } }));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    const body = request.postData() ? JSON.parse(request.postData()!) as Record<string, unknown> : {};
    state.requests.push({ method, path, body });
    let result: unknown;
    if (method === 'GET' && path === '/api/profiles') result = { profiles: state.profiles };
    else if (method === 'GET' && path === '/api/account') result = { id: 'account-a', displayName: 'Test owner', sharingCode, ownedProfiles: state.profiles.filter(p => p.ownedByMe).length, lifecycleAvailable: true };
    else if (method === 'GET' && path === '/api/account/sessions') result = { sessions: [{ id: 'current-session', current: true, createdAt: '2026-01-01T00:00:00Z', lastSeenAt: '2026-01-01T00:00:00Z', expiresAt: expires }] };
    else if (method === 'GET' && path === '/api/account/passkeys') result = { passkeys: state.passkeys, canRemove: state.passkeys.length > 1 };
    else if (method === 'GET' && path === '/api/account/invitations') result = { invitations: [] };
    else if (method === 'GET' && path === '/api/account/transfers') result = { transfers: state.incomingTransfers };
    else if (method === 'POST' && path === '/api/account/invitations/accept') {
      state.profiles.push({ id: sharedId, name: 'Shared vocabulary', role: 'caregiver', revision: 4, primaryOwnerId: 'account-b', ownedByMe: false }); result = {};
    } else if (method === 'DELETE' && path === '/api/account/passkeys/key-one') { state.authenticated = false; state.passkeys = state.passkeys.filter(key => key.id !== 'key-one'); result = {}; }
    else if (method === 'GET' && path === `/api/profiles/${ownedId}/members`) result = { members: state.members };
    else if (method === 'GET' && path === `/api/profiles/${ownedId}/invitations`) result = { invitations: state.invitations };
    else if (method === 'POST' && path === `/api/profiles/${ownedId}/invitations`) {
      state.invitations.push({ id: 'invitation-one', recipientName: 'Test invitee', role: body.role as Role, expiresAt: expires }); result = { recipientName: 'Test invitee', invitationUrl: `https://aac.example/?invitation=${token}` };
    } else if (method === 'POST' && path === `/api/profiles/${ownedId}/members`) {
      state.members = state.members.map(member => member.accountId === body.accountId ? { ...member, role: body.role as Role } : member);
      if(body.accountId===state.accountId)state.profiles=state.profiles.map(profile=>profile.id===ownedId?{...profile,role:body.role as Role}:profile);result = {};
    } else if (method === 'DELETE' && path === `/api/profiles/${ownedId}/members/${state.accountId}`) {
      state.members=state.members.filter(member=>member.accountId!==state.accountId);state.profiles=state.profiles.filter(profile=>profile.id!==ownedId);result={};
    } else if (method === 'GET' && path === `/api/profiles/${ownedId}/ownership-transfers`) result = { transfers: state.pendingTransfers };
    else if (method === 'POST' && path === `/api/profiles/${ownedId}/ownership-transfer`) {
      state.pendingTransfers.push({ id: 'outgoing-transfer', recipientName: 'Test caregiver', expiresAt: expires }); result = {};
    } else if (method === 'DELETE' && path === `/api/profiles/${ownedId}/ownership-transfer/outgoing-transfer`) { state.pendingTransfers = []; result = {}; }
    else if (method === 'POST' && path === '/api/account/transfers/incoming-transfer/accept') {
      state.incomingTransfers = []; state.profiles = state.profiles.map(profile => profile.id === sharedId ? { ...profile, role: 'owner', primaryOwnerId: 'account-a', ownedByMe: true } : profile); result = {};
    } else {
      state.unexpected.push(`${method} ${path}`); await route.fulfill({ status: 501, json: { error: { message: `Unexpected synthetic route: ${method} ${path}` } } }); return;
    }
    await route.fulfill({ json: result });
  });
  return state;
}

async function start(page: Page, query = '') {
  await page.goto(`/${query}`);
  await page.getByRole('button', { name: 'Create my communication space' }).click();
  await expect(page.getByRole('button', { name: 'Edit board', exact: true })).toBeVisible();
  if (!query) await page.getByRole('button', { name: 'Cloud account', exact: true }).click();
  await expect(page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Account & cloud', exact: true }) })).toContainText('Signed in as');
}

test('invitation links are staged privately and require a click before membership and role refresh', async ({ page }) => {
  const state = await mockAccount(page); await start(page, `?invitation=${token}`);
  const account = page.getByRole('region', { name: 'Account security' });
  await expect(account.getByRole('button', { name: 'Accept invitation link', exact: true })).toBeEnabled();
  expect(new URL(page.url()).searchParams.has('invitation')).toBe(false);
  expect(await page.evaluate(() => sessionStorage.getItem('aac-pending-invitation'))).toBe(token);
  expect(state.requests.filter(r => r.method !== 'GET')).toEqual([]);
  await account.getByRole('button', { name: 'Accept invitation link', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Invitation accepted.');
  expect(state.requests.filter(r => r.method === 'POST')).toEqual([{ method: 'POST', path: '/api/account/invitations/accept', body: { token } }]);
  expect(await page.evaluate(() => sessionStorage.getItem('aac-pending-invitation'))).toBeNull();
  await expect(page.getByLabel('Cloud profile', { exact: true }).locator('option').filter({ hasText: 'Shared vocabulary · caregiver' })).toHaveCount(1);
  await expect(account.getByRole('button', { name: 'Accept invitation link', exact: true })).toHaveCount(0);
  expect(state.requests.some(r => r.path.endsWith('/snapshot'))).toBe(false);
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

test('last-passkey removal is disabled; cancellation is inert and confirmed removal signs out without losing local AAC', async ({ page }) => {
  const state = await mockAccount(page); await start(page);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const account = page.getByRole('region', { name: 'Account security' });
  await expect(account.getByRole('button', { name: 'Remove passkey', exact: true })).toBeDisabled();
  state.passkeys.push({ id: 'key-two', label: 'Second test passkey', createdAt: 2 });
  await account.getByRole('button', { name: 'Refresh account', exact: true }).click();
  const remove = account.getByRole('button', { name: 'Remove passkey', exact: true }).first();
  await expect(remove).toBeEnabled();
  page.once('dialog', dialog => dialog.dismiss()); await remove.click();
  expect(state.requests.filter(r => r.method === 'DELETE')).toEqual([]);
  page.once('dialog', dialog => dialog.accept()); await remove.click();
  await expect(page.getByRole('link', { name: 'Sign in with a passkey', exact: true })).toBeVisible();
  await expect(account).toHaveCount(0);
  expect(state.requests.filter(r => r.method === 'DELETE').map(r => r.path)).toEqual(['/api/account/passkeys/key-one']);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Core words, folder', exact: true }).click();
  await page.getByRole('button', { name: 'help', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Current message' })).toContainText('help');
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

test('sharing creates an invitation rather than a grant and refreshes confirmed member role changes', async ({ page }) => {
  const state = await mockAccount(page); state.profiles.push({ id: ownedId, name: 'Owned vocabulary', role: 'owner', revision: 2, primaryOwnerId: 'account-a', ownedByMe: true });
  await start(page); await page.getByLabel('Cloud profile', { exact: true }).selectOption(ownedId);
  await page.getByRole('button', { name: 'Sharing', exact: true }).click();
  const sharing = page.getByRole('region', { name: 'Profile sharing' });
  await expect(sharing.getByLabel('Role for Test owner', { exact: true })).toBeDisabled();
  await sharing.getByLabel('Recipient sharing code', { exact: true }).fill('AAC-ABCDEFGHIJKLMNOP');
  await expect(sharing.getByRole('button', { name: 'Create invitation', exact: true })).toBeDisabled();
  await sharing.getByLabel('Recipient sharing code', { exact: true }).fill(sharingCode);
  await sharing.getByLabel('Invitation role', { exact: true }).selectOption('caregiver');
  await sharing.getByRole('button', { name: 'Create invitation', exact: true }).click();
  await expect(sharing.getByLabel('Invitation link', { exact: true })).toHaveValue(`https://aac.example/?invitation=${token}`);
  await expect(sharing.getByRole('button', { name: 'Revoke invitation', exact: true })).toBeVisible();
  expect(state.requests.filter(r => r.method === 'POST')).toEqual([{ method: 'POST', path: `/api/profiles/${ownedId}/invitations`, body: { recipientCode: sharingCode, role: 'caregiver' } }]);
  expect(state.members).toHaveLength(2);
  const profileReads = state.requests.filter(r => r.path === '/api/profiles').length;
  const memberRole = sharing.getByLabel('Role for Test caregiver', { exact: true });
  page.once('dialog', dialog => dialog.dismiss()); await memberRole.selectOption('caregiver');
  await expect(memberRole).toHaveValue('communicator');
  expect(state.requests.filter(r => r.method === 'POST' && r.path.endsWith('/members'))).toEqual([]);
  page.once('dialog', dialog => dialog.accept()); await memberRole.selectOption('caregiver');
  await expect(page.getByRole('status')).toContainText('Member role updated.');
  await expect(memberRole).toHaveValue('caregiver');
  expect(state.requests.filter(r => r.path === '/api/profiles').length).toBeGreaterThan(profileReads);
  expect(state.requests.filter(r => r.method === 'POST' && r.path.endsWith('/members')).map(r => r.body)).toEqual([{ accountId: 'account-b', role: 'caregiver' }]);
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

test('ownership requests can be cancelled and recipient acceptance is explicit before role refresh', async ({ page }) => {
  const state = await mockAccount(page);
  state.profiles.push({ id: ownedId, name: 'Owned vocabulary', role: 'owner', revision: 2, primaryOwnerId: 'account-a', ownedByMe: true }, { id: sharedId, name: 'Incoming vocabulary', role: 'caregiver', revision: 3, primaryOwnerId: 'account-b', ownedByMe: false });
  state.incomingTransfers.push({ id: 'incoming-transfer', profileId: sharedId, profileName: 'Incoming vocabulary', fromName: 'Other owner', expiresAt: expires });
  await start(page); await page.getByLabel('Cloud profile', { exact: true }).selectOption(ownedId);
  await page.getByRole('button', { name: 'Sharing', exact: true }).click();
  const sharing = page.getByRole('region', { name: 'Profile sharing' });
  await sharing.getByLabel('New primary owner', { exact: true }).selectOption('account-b');
  page.once('dialog', dialog => dialog.dismiss()); await sharing.getByRole('button', { name: 'Request ownership transfer', exact: true }).click();
  expect(state.requests.filter(r => r.method === 'POST')).toEqual([]);
  page.once('dialog', dialog => dialog.accept()); await sharing.getByRole('button', { name: 'Request ownership transfer', exact: true }).click();
  await expect(sharing.getByRole('button', { name: 'Cancel transfer', exact: true })).toBeEnabled();
  expect(state.profiles.find(p => p.id === ownedId)?.primaryOwnerId).toBe('account-a');
  await sharing.getByRole('button', { name: 'Cancel transfer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Ownership request cancelled.');
  await expect(sharing.getByRole('button', { name: 'Cancel transfer', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const accept = page.getByRole('region', { name: 'Account security' }).getByRole('button', { name: 'Accept ownership', exact: true });
  await expect(accept).toBeEnabled();
  page.once('dialog', dialog => dialog.dismiss()); await accept.click();
  expect(state.requests.some(r => r.path === '/api/account/transfers/incoming-transfer/accept')).toBe(false);
  page.once('dialog', dialog => dialog.accept()); await accept.click();
  await expect(page.getByRole('status')).toContainText('Ownership transferred.');
  await expect(page.getByLabel('Cloud profile', { exact: true }).locator('option').filter({ hasText: 'Incoming vocabulary · owner' })).toHaveCount(1);
  await expect(accept).toHaveCount(0);
  expect(state.requests.filter(r => r.method === 'POST' && r.path.includes('/transfers/')).map(r => r.path)).toEqual(['/api/account/transfers/incoming-transfer/accept']);
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

test('passkey return restores only same-account profile/tab intent and never replays a sharing mutation', async ({ page }) => {
  const state = await mockAccount(page); state.profiles.push({ id: ownedId, name: 'Owned vocabulary', role: 'owner', revision: 2, primaryOwnerId: 'account-a', ownedByMe: true });
  await page.route('**/auth/login?*', route => route.fulfill({ status: 302, headers: { location: '/?account=security' }, body: '' }));
  await start(page); await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Keyboard', exact: true }).click(); await page.getByRole('textbox', { name: 'Type your message' }).fill('Keep this message');
  await page.getByRole('button', { name: 'Cloud account', exact: true }).click();
  await page.getByLabel('Cloud profile', { exact: true }).selectOption(ownedId); await page.getByRole('button', { name: 'Sharing', exact: true }).click();
  const sharing = page.getByRole('region', { name: 'Profile sharing' });
  await sharing.getByLabel('Recipient sharing code', { exact: true }).fill(sharingCode);
  await sharing.getByRole('link', { name: 'Confirm passkey again', exact: true }).click();
  await expect(sharing).toBeVisible(); await expect(page.getByLabel('Cloud profile', { exact: true })).toHaveValue(ownedId);
  await expect(sharing.getByLabel('Recipient sharing code', { exact: true })).toHaveValue('');
  await expect(page.getByRole('region', { name: 'Current message' })).toContainText('Keep this message');
  expect(state.requests.filter(request => request.method !== 'GET')).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem('aac-auth-ui-intent'))).toBeNull();
  expect(new URL(page.url()).searchParams.has('account')).toBe(false);
  state.accountId = 'another-account';
  await sharing.getByRole('link', { name: 'Confirm passkey again', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Account security' })).toBeVisible();
  await expect(page.getByLabel('Cloud profile', { exact: true })).toHaveValue('');
  expect(state.requests.filter(request => request.method !== 'GET')).toEqual([]);
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

for (const operation of ['demote', 'revoke'] as const) test(`secondary owner self-${operation} reports success without another forbidden member request`, async ({ page }) => {
  const state = await mockAccount(page); state.profiles.push({ id: ownedId, name: 'Secondary ownership', role: 'owner', revision: 2, primaryOwnerId: 'account-b', ownedByMe: false });
  state.members[1].role = 'owner';
  await start(page); await page.getByLabel('Cloud profile', { exact: true }).selectOption(ownedId); await page.getByRole('button', { name: 'Sharing', exact: true }).click();
  const selfRole = page.getByLabel('Role for Test owner', { exact: true }); await expect(selfRole).toBeEnabled();
  page.once('dialog', dialog => dialog.accept());
  if(operation==='demote')await selfRole.selectOption('caregiver');
  else await page.locator('.list-row').filter({has:selfRole}).getByRole('button',{name:'Revoke access',exact:true}).click();
  await expect(page.getByRole('status')).toContainText(operation==='demote'?'Your role is now caregiver.':'Your cloud access was revoked.');
  await expect(page.getByRole('region',{name:'Profile sharing'})).toHaveCount(0);
  const mutation=state.requests.findIndex(request=>request.method!=='GET');
  expect(mutation).toBeGreaterThan(-1);expect(state.requests.slice(mutation+1).some(request=>request.path.endsWith('/members'))).toBe(false);
  expect(state.unexpected).toEqual([]); expect(state.errors).toEqual([]);
});

test('profile activity is owner/auditor-only metadata and stale results cannot appear under another profile', async ({ page }) => {
  const state=await mockAccount(page),thirdId='33333333-3333-4333-8333-333333333333';
  state.profiles.push({id:ownedId,name:'Owner events',role:'owner',revision:1,primaryOwnerId:'account-a',ownedByMe:true},{id:sharedId,name:'Auditor events',role:'auditor',revision:1,primaryOwnerId:'account-b',ownedByMe:false},{id:thirdId,name:'Communicator profile',role:'communicator',revision:1,primaryOwnerId:'account-b',ownedByMe:false});
  const auditRequests:string[]=[];let releaseOwner!:()=>void;const ownerWait=new Promise<void>(resolve=>{releaseOwner=resolve;});let deny=false;
  await page.route('**/api/audit?*',async route=>{const id=new URL(route.request().url()).searchParams.get('profileId')!;auditRequests.push(id);if(id===ownedId&&!deny)await ownerWait;if(deny)return route.fulfill({status:403,json:{error:{code:'permission_denied'}}});await route.fulfill({json:{events:[{id:`event-${id}`,action:id===ownedId?'owner.event':'auditor.event',actorId:'account-b',resourceId:id,createdAt:'2026-01-01T00:00:00Z',privateUnexpected:'PRIVATE_UTTERANCE_SENTINEL'}]}});});
  await start(page);await page.getByLabel('Cloud profile',{exact:true}).selectOption(ownedId);await page.getByRole('button',{name:'Activity',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Loading security activity');
  await page.getByLabel('Cloud profile',{exact:true}).selectOption(sharedId);
  const activity=page.getByRole('region',{name:'Profile security activity'});await expect(activity).toContainText('auditor.event');
  releaseOwner();await expect(activity).not.toContainText('owner.event');await expect(activity).not.toContainText('PRIVATE_UTTERANCE_SENTINEL');
  await expect(activity).toContainText('Latest 200 security events');
  await page.getByLabel('Cloud profile',{exact:true}).selectOption(thirdId);await expect(activity).toHaveCount(0);expect(auditRequests).not.toContain(thirdId);
  deny=true;await page.getByLabel('Cloud profile',{exact:true}).selectOption(sharedId);await expect(page.getByRole('alert')).toContainText('Activity access is no longer available');await expect(activity).not.toContainText('auditor.event');
  expect(state.unexpected).toEqual([]);expect(state.errors).toEqual([]);
});
