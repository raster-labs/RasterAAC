import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile, freezeCards, parseBackup } from '@avaz/domain';
import { createRepository, RevisionConflictError } from './repository';

const png = () => { const bytes=new Uint8Array(24);bytes.set([137,80,78,71,13,10,26,10]);bytes.set([73,72,68,82],12);const view=new DataView(bytes.buffer);view.setUint32(16,1);view.setUint32(20,1);return new Blob([bytes],{type:'image/png'}); };
const wav = () => { const bytes=new Uint8Array(44);bytes.set(new TextEncoder().encode('RIFF'));bytes.set(new TextEncoder().encode('WAVE'),8);return new Blob([bytes],{type:'audio/wav'}); };
async function fixture() {
  const name=`recovery-${crypto.randomUUID()}`,repo=createRepository({databaseName:name});
  let board=await repo.saveProfile(createStarterProfile('Recoverable'));
  await repo.putMedia(board.id,png(),'used-picture');await repo.putMedia(board.id,wav(),'announcement');await repo.putMedia(board.id,png(),'unrelated-draft');
  const card=board.placements['starter:40:core:0'];
  board=await repo.saveProfile(freezeCards({...board,placements:{...board.placements,[card.id]:{...card,image:'media:used-picture'}},settings:{...board.settings,mistake_button_audio_type:'customAudio',mistake_button_audio_data:'media:announcement',web_cloud_profile:'old-cloud',web_cloud_account:'old-account',web_cloud_revision:7,web_cloud_media:{used:'old'},future_setting:{kept:true}},raw:{tables:{FUTURE:[{opaque:'keep'}]},settings:{cloud_source:'archival'}}},[card.id]));
  const snapshot=board;board=await repo.saveProfile({...board,name:'Current profile'});
  return {name,repo,board,snapshot};
}
async function mutate(name:string,store:string,key:IDBValidKey,change:(value:any)=>unknown) {
  await new Promise<void>((resolve,reject)=>{const request=indexedDB.open(name);request.onsuccess=()=>{const db=request.result,tx=db.transaction(store,'readwrite'),table=tx.objectStore(store),row=table.get(key);row.onsuccess=()=>{const next=change(row.result);if(next===undefined)table.delete(key);else table.put(next);};tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};};request.onerror=()=>reject(request.error);});
}

test('retained revision recovery copies only verified referenced media and preserves source/frozen/settings while clearing cloud tracking',async()=>{
  const {repo,board,snapshot}=await fixture();
  try {
    const preview=await repo.previewSnapshot(board.id,snapshot.revision);assert.equal(preview.mediaCount,2);assert.equal(preview.mediaBytes,png().size+wav().size);assert.equal(preview.currentRevision,board.revision);
    const restored=await repo.restoreSnapshotCopy(preview);assert.notEqual(restored.id,board.id);assert.equal(restored.revision,1);assert.match(restored.name,/recovered revision 2/);
    assert.deepEqual(restored.raw,snapshot.raw);assert.deepEqual(restored.frozenPanels,snapshot.frozenPanels);assert.deepEqual(restored.placements,snapshot.placements);assert.deepEqual(restored.phrases,snapshot.phrases);assert.deepEqual(restored.settings.future_setting,{kept:true});
    assert.equal(Object.keys(restored.settings).some(key=>key.startsWith('web_cloud_')),false);
    assert.deepEqual((await repo.listMedia(restored.id)).map(item=>item.id).sort(),['announcement','used-picture']);assert.deepEqual(await repo.loadProfile(board.id),board);
    assert.deepEqual((await parseBackup(await repo.exportProfile(restored.id))).profile.frozenPanels,snapshot.frozenPanels);
    assert.equal((await repo.listSnapshots(board.id)).length,2);assert.equal((await repo.listSnapshots(restored.id)).length,0);
  } finally {await repo.close();}
});

test('stale, tampered, pruned and deleted recovery selections do not create partial profiles or modify the source',async()=>{
  const {repo,board,snapshot}=await fixture();
  try {
    const preview=await repo.previewSnapshot(board.id,snapshot.revision);
    await assert.rejects(repo.restoreSnapshotCopy({...preview,snapshotHash:'0'.repeat(64)}),/changed after preview/);
    let current=await repo.saveProfile({...board,name:'Concurrent change'});
    await assert.rejects(repo.restoreSnapshotCopy(preview),RevisionConflictError);assert.equal((await repo.listProfiles()).length,1);assert.deepEqual(await repo.loadProfile(board.id),current);
    current=await repo.saveProfile({...current,name:'Prune older revision'});
    await assert.rejects(repo.previewSnapshot(board.id,snapshot.revision),/no longer retained/);
    await repo.deleteProfile(current.id,current.revision);await assert.rejects(repo.restoreSnapshotCopy(preview),/no longer retained/);assert.equal((await repo.listProfiles()).length,0);
  } finally {await repo.close();}
});

test('missing, corrupt, wrongly typed and invalid-header recovery media reject before any new copy commits',async()=>{
  const cases=[
    {label:'missing',change:()=>undefined},
    {label:'hash',change:(item:any)=>({...item,sha256:'0'.repeat(64)})},
    {label:'mime',change:(item:any)=>({...item,mime:'audio/wav'})},
    {label:'size',change:(item:any)=>({...item,size:item.size+1})},
    {label:'header',change:(item:any)=>({...item,blob:new Blob(['not an image'],{type:'image/png'}),size:12})},
  ];
  for(const example of cases){const {name,repo,board,snapshot}=await fixture();try{const preview=await repo.previewSnapshot(board.id,snapshot.revision);await mutate(name,'media',[board.id,'used-picture'],example.change);await assert.rejects(repo.restoreSnapshotCopy(preview),Error,example.label);assert.equal((await repo.listProfiles()).length,1);assert.deepEqual(await repo.loadProfile(board.id),board);}finally{await repo.close();}}
});

test('source changes during asynchronous verification are checked again before recovery commit',async()=>{
  const {repo,board,snapshot}=await fixture();
  try {
    const preview=await repo.previewSnapshot(board.id,snapshot.revision);
    const restoration=repo.restoreSnapshotCopy(preview);const rejection=assert.rejects(restoration,RevisionConflictError);
    const changed=await repo.saveProfile({...board,name:'Changed during verification'});await rejection;
    assert.equal((await repo.listProfiles()).length,1);assert.deepEqual(await repo.loadProfile(board.id),changed);
  } finally {await repo.close();}
});

test('snapshot identity or consumed metadata corruption is rejected while archival content is untouched',async()=>{
  const {name,repo,board,snapshot}=await fixture();
  try {
    const preview=await repo.previewSnapshot(board.id,snapshot.revision);
    await mutate(name,'snapshots',[board.id,snapshot.revision],row=>({...row,board:{...row.board,frozenPanels:[{id:'broken',cardId:'missing',grid:40}]}}));
    await assert.rejects(repo.listSnapshots(board.id),/frozen/i);await assert.rejects(repo.restoreSnapshotCopy(preview),/frozen/i);assert.deepEqual(await repo.loadProfile(board.id),board);assert.equal((await repo.listProfiles()).length,1);
  } finally {await repo.close();}
});
