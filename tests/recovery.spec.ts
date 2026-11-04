import { test, expect, type Page } from '@playwright/test';
import { createStarterProfile, exportBackup, freezeCards, sha256 } from '@avaz/domain';

async function prepare(page: Page) {
  await page.goto('/'); await page.getByRole('button',{name:'Create my communication space'}).click();
  await page.getByRole('button',{name:'Open library',exact:true}).click(); await page.getByRole('tab',{name:'Import & backup'}).click();
  let source=createStarterProfile('Recovery source');const card=source.placements['starter:40:core:0'];
  source=freezeCards({...source,placements:{...source.placements,[card.id]:{...card,image:'media:recovery-picture'}},settings:{...source.settings,web_cloud_profile:'old-cloud',web_cloud_account:'old-account',web_cloud_revision:3},raw:{tables:{FUTURE:[{preserve:'synthetic'}]},settings:{raw_future:true}}},[card.id]);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB2kAAAAASUVORK5CYII=','base64');
  const backup=await exportBackup(source,[{id:'recovery-picture',mime:'image/png',bytes:bytes.length,sha256:await sha256(bytes),base64:bytes.toString('base64')}]);
  await page.getByLabel('AAC backup (.aac.json)',{exact:true}).setInputFiles({name:'recovery.aac.json',mimeType:'application/json',buffer:Buffer.from(backup)});
  await page.getByRole('button',{name:'Check backup',exact:true}).click();await page.getByRole('button',{name:'Import as new profile',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Imported'})).toBeVisible();
  await page.getByRole('tab',{name:'Profiles',exact:true}).click();
  for(const [name,revision] of [['Recovery changed',2],['Recovery current',3]] as const){
    await page.getByLabel('Current profile name',{exact:true}).fill(name);await page.getByRole('button',{name:'Rename profile',exact:true}).click();
    await expect(page.getByRole('listitem').filter({hasText:`${name} · Current`})).toContainText(`revision ${revision}`);
  }
  await page.getByRole('tab',{name:'Import & backup'}).click();
}
async function storedProfiles(page:Page){return page.evaluate(async()=>new Promise<any[]>((resolve,reject)=>{const request=indexedDB.open('aac-local-v1');request.onsuccess=()=>{const db=request.result,tx=db.transaction('profiles','readonly'),all=tx.objectStore('profiles').getAll();tx.oncomplete=()=>{db.close();resolve(all.result);};tx.onabort=()=>reject(tx.error);};request.onerror=()=>reject(request.error);}));}

test('recovery preview cancellation and restore-as-copy preserve source, media, frozen cards and the current profile across reload',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await prepare(page);
  const recovery=page.getByRole('region',{name:'Local recovery revisions'});await expect(recovery).toContainText('Revision 2 · Recovery changed');await expect(recovery).toContainText('Revision 1 · Recovery source');
  const before=await storedProfiles(page),original=before.find(board=>board.name==='Recovery current');
  await recovery.getByRole('button',{name:'Preview revision 1',exact:true}).click();await expect(recovery).toContainText('1 required local media files verified');
  await recovery.getByRole('button',{name:'Cancel recovery preview',exact:true}).click();expect((await storedProfiles(page)).length).toBe(before.length);
  await recovery.getByRole('button',{name:'Preview revision 1',exact:true}).click();await recovery.getByRole('button',{name:'Restore revision 1 as new profile',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Opened a separate recovered copy'})).toBeVisible();
  const after=await storedProfiles(page),copy=after.find(board=>board.name==='Recovery source · recovered revision 1');
  expect(after.find(board=>board.id===original.id)).toEqual(original);expect(after).toHaveLength(before.length+1);expect(copy.revision).toBe(1);
  expect(copy.raw).toEqual(original.raw);expect(copy.frozenPanels).toEqual(original.frozenPanels);expect(Object.keys(copy.settings).some(key=>key.startsWith('web_cloud_'))).toBe(false);
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.reload();await expect(page.locator('.profile-switch')).toContainText('Recovery source · recovered revision 1');
  await expect(page.getByRole('region',{name:'Frozen communication cards'}).getByRole('button',{name:'I',exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

test('a revision pruned after preview cannot create a new profile or switch the active vocabulary',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await prepare(page);
  const recovery=page.getByRole('region',{name:'Local recovery revisions'});await recovery.getByRole('button',{name:'Preview revision 1',exact:true}).click();await expect(recovery.getByRole('button',{name:'Restore revision 1 as new profile',exact:true})).toBeEnabled();
  const before=await storedProfiles(page),source=before.find(board=>board.name==='Recovery current');
  // Simulate another browser context pruning a retained entry, without changing the active page state.
  await page.evaluate(async({id,revision})=>new Promise<void>((resolve,reject)=>{const request=indexedDB.open('aac-local-v1');request.onsuccess=()=>{const db=request.result,tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').delete([id,revision]);tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};}),{id:source.id,revision:1});
  await recovery.getByRole('button',{name:'Restore revision 1 as new profile',exact:true}).click();await expect(page.getByRole('alert')).toContainText('no longer retained');
  expect(await storedProfiles(page)).toEqual(before);await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.reload();await expect(page.locator('.profile-switch')).toContainText('Recovery current');expect(errors).toEqual([]);
});
