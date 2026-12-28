import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { newAudioVersion,migrateLegacyAudio,mergeVersions,matchingTitle } from '../src/audio-versions.ts';

const source = stripTypeScriptTypes(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8').replace(/^import .*;\n/gm, ''));
async function boot({ signedIn = true, fail = false, remote = [] } = {}) {
  const elements = new Map(), timers = new Map(), writes = [], childWrites = [];
  let nextTimer = 0, inAuthCallback = false;
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      textContent: '', value: '', style: {}, dataset: {}, innerHTML: '', listeners: {}, currentTime:0, src:'',
      classList: { add(){}, remove(){}, toggle(){}, contains(){return true} },
      addEventListener(name, fn){ this.listeners[name] = fn; },
      querySelector(){ return element('query-child'); }, querySelectorAll(){return []},
      removeAttribute(name){if(name==='src')this.src=''}, setAttribute(){}, focus(){}, pause(){}, load(){},
      click(){ return this.listeners.click?.({ target: this }); }
    });
    return elements.get(id);
  };
  const cached = { activeId: 'local-track', projects: [{ id:'local-track', title:'My saved track', stage:0, releaseDate:'', stageTasks:[], todos:[], notes:'Keep my notes', timestampNotes:[], arrangementVersion:'3', mixVersion:'2', masteredVersion:'1', trackType:'Original', releaseType:'Single', bpm:124, key:'Fm', genre:'House' }] };
  const storage = new Map([['finish-room-v1', JSON.stringify(cached)]]);
  const request = result => { const req = { result }; queueMicrotask(() => req.onsuccess?.()); return req; };
  const dbStores=new Map(); const db = { transaction: () => ({ objectStore: name => {if(!dbStores.has(name))dbStores.set(name,new Map());const records=dbStores.get(name);return { get: key => request(records.get(key)),put: record=>{records.set(record.trackId,record);return request(record.trackId)},delete:key=>request(records.delete(key))};} }) };
  const cloud = {
    auth: { onAuthStateChange(callback){ inAuthCallback=true;callback('INITIAL_SESSION', signedIn ? {user:{id:'user-1',email:'owner@example.com'}} : null);inAuthCallback=false; } },
    from(table){
      assert.equal(inAuthCallback, false, 'Database operations must run outside the auth callback');
      assert.ok(['tracks','track_audio_versions'].includes(table));
      return {
        select: () => ({ eq: () => ({ order: async () => ({data:table==='tracks'?remote:[],error:null}) }) }),
        upsert: async rows => {(table==='tracks'?writes:childWrites).push(structuredClone(rows));return {error:fail ? new Error('Network unavailable') : null};}
      };
    }
  };
  const context = { cloud, isCloudConfigured:true, template:'',newAudioVersion,migrateLegacyAudio,mergeVersions,matchingTitle,
    document:{getElementById:element,querySelector:element,querySelectorAll:()=>[],addEventListener(){}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    indexedDB:{open:()=>request(db)},
    window:{setTimeout:(fn,delay)=>{const id=++nextTimer;timers.set(id,{fn,delay});return id},clearTimeout:id=>timers.delete(id)},
    clearTimeout:id=>timers.delete(id),console:{error(){},warn(){}},CSS:{escape:x=>x},URL,Blob,File,crypto,
  };
  vm.runInNewContext(source,context);
  async function flush(){
    for(let round=0;round<30;round++){
      for(const [id,timer] of [...timers]) if(timer.delay<1000){timers.delete(id);timer.fn();}
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  await flush();
  return {cloud,element,elements,writes,childWrites,storage,flush,setFailure:value=>{fail=value}};
}

test('signed-in app startup copies cached tracks into Supabase', async()=>{
  const app=await boot();
  assert.ok(app.writes.length>0,'startup must initialize cloud sync');
  const track=app.writes.at(-1)[0];
  assert.equal(track.id,'local-track');assert.equal(track.user_id,'user-1');
  assert.equal(track.notes,'Keep my notes');assert.equal(track.arrangement_version,'3');assert.equal(app.childWrites.at(-1)[0].arrangement_version,'3');assert.equal(app.childWrites.at(-1)[0].track_id,'local-track');assert.equal(track.bpm,124);
  assert.equal(app.elements.get('saveState').textContent,'Saved to Supabase');
});
test('signed-out startup preserves local tracks without cloud writes',async()=>{
  const app=await boot({signedIn:false});assert.equal(app.writes.length,0);
  assert.equal(JSON.parse(app.storage.get('finish-room-v1')).projects[0].title,'My saved track');
});
test('failed sync stays visible, preserves local data, and manual retry succeeds',async()=>{
  const app=await boot({fail:true});
  assert.match(app.elements.get('saveState').textContent,/cloud sync failed/);
  assert.equal(JSON.parse(app.storage.get('finish-room-v1')).projects[0].notes,'Keep my notes');
  app.setFailure(false);await app.elements.get('syncCloudBtn').click();await app.flush();
  assert.equal(app.elements.get('saveState').textContent,'Saved to Supabase');
});
test('existing cloud tracks do not discard a newly created local track',async()=>{
  const app=await boot({remote:[{id:'remote-track',title:'Cloud track',user_id:'user-1',stage:0,stage_tasks:[],todos:[],timestamp_notes:[]}]});
  assert.deepEqual(app.writes.at(-1).map(row=>row.id).sort(),['local-track','remote-track']);
});

test('existing account login uses password only, allows retry and clears the password',async()=>{
  const {cloud,element:field,writes}=await boot({signedIn:false});
  await field('authBtn').click();
  const calls=[];
  cloud.auth.signInWithPassword=async credentials=>{
    calls.push({...credentials});
    return {error:calls.length===1 ? {code:'invalid_credentials',status:400} : null};
  };
  const submit=()=>field('authForm').listeners.submit({preventDefault(){}});
  field('authEmail').value=' owner@example.com ';
  field('authPassword').value='wrong';
  await submit();
  assert.match(field('authError').textContent,/Check your email address/);
  assert.equal(field('submitAuth').disabled,false);
  assert.equal(writes.length,0);
  field('authPassword').value=' test password ';
  await submit();
  assert.deepEqual(calls[1],{email:'owner@example.com',password:' test password '});
  assert.equal(field('authPassword').value,'');
  assert.equal(field('authError').textContent,'');
});

test('audio file links are independent, parse version numbers and retain individual timestamp notes', async()=>{
 const app=await boot({signedIn:false});
 const upload=app.element('audioUpload');
 await upload.listeners.change({target:{value:'',files:[new File(['data'],'My saved track_v20_ARG_v1.5_MIXED_v2_MSTRD_v3.mp3',{type:'audio/mpeg'}),new File(['data'],'My saved track_v21_ARG_v1.6_MIXED_v3_MSTRD_v4.mp3',{type:'audio/mpeg'})]}});
 await app.flush();
 let project=JSON.parse(app.storage.get('finish-room-v1')).projects[0];
 const one=project.audioVersions.find(v=>v.trackVersion==='20'),two=project.audioVersions.find(v=>v.trackVersion==='21');
 assert.ok(one&&two);assert.equal(one.arrangementVersion,'1.5');assert.equal(two.masteredVersion,'4');
 const pick=id=>app.element('audioVersionList').listeners.click({target:{closest:()=>({dataset:{versionId:id}})}});
 pick(one.id);await app.flush();
 app.element('audioPlayer').currentTime=11;
 app.element('timestampText').value='Version 20 only';
 app.element('timestampForm').listeners.submit({preventDefault(){}});
 pick(two.id);await app.flush();
 assert.doesNotMatch(app.element('timestampNotes').innerHTML,/Version 20 only/);
 project=JSON.parse(app.storage.get('finish-room-v1')).projects[0];
 assert.equal(project.audioVersions.find(v=>v.id===one.id).timestampNotes[0].text,'Version 20 only');
 assert.equal(project.audioVersions.find(v=>v.id===two.id).timestampNotes.length,0);
 assert.equal(project.notes,'Keep my notes');
});
