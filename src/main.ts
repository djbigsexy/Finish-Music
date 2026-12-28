import './styles.css';
import { template } from './template';
import { cloud, isCloudConfigured, uploadAsset, downloadAsset, removeAsset, type TrackRecord, type CloudUser } from './supabase';
import type { Json, AudioVersionRow } from './database.types';
import { newAudioVersion, migrateLegacyAudio, mergeVersions, matchingTitle, type AudioVersion } from './audio-versions';

interface StageTask { title: string; hint: string; done: boolean; custom: boolean }
interface Todo { title: string; done: boolean }
interface TimestampNote { id: string; time: number; text: string; createdAt: number }
interface Project {
  id: string; title: string; meta?: string; releaseDate: string; stage: number; createdAt?: string;
  stageTasks: StageTask[][]; todos: Todo[]; notes: string; timestampNotes: TimestampNote[];
  arrangementVersion: string; mixVersion: string; masteredVersion: string; audioVersions?: AudioVersion[];
  trackType: 'Original' | 'Remix' | ''; releaseType: 'Album' | 'EP' | 'LP' | 'Single' | '';
  bpm: number | ''; key: string; genre: string; audioPath?: string; audioName?: string; artPath?: string; artName?: string;
}
interface AppData { activeId: string; projects: Project[] }

const root=document.getElementById('root');
if(!root) throw new Error('Missing app root');
root.innerHTML=template;


(()=>{
  const KEY='finish-room-v1';
  const AUDIO_DB='finish-room-audio-v1',AUDIO_STORE='trackAudio',ART_STORE='trackArt',FOLDER_STORE='audioFolder';
  const stages=[
    {name:'Idea',desc:'Find the spark and give the track a reason to exist.',tasks:[['Capture the core idea','Write one sentence about the feeling or image.'],['Record a rough voice memo','Hum the hook, rhythm, or main texture before it disappears.'],['Collect 2–3 references','Save tracks that point toward the mood, energy, or sound.']]},
    {name:'Direction',desc:'Set the musical boundaries so decisions get easier.',tasks:[['Choose a working tempo and key','Keep it flexible; this is a starting point, not a contract.'],['Pick the core sound palette','Name the main drums, bass, harmony, and signature sound.'],['Sketch the energy arc','Where does the track lift, breathe, and hit its peak?']]},
    {name:'Writing & arrangement',desc:'Turn the main idea into a complete musical journey.',tasks:[['Build the main groove or hook','Make the central idea feel strong before adding layers.'],['Map intro, sections, and outro','Lay out a rough timeline from first bar to last.'],['Add contrast and transitions','Use space, fills, automation, and changes in density.']]},
    {name:'Production',desc:'Develop the sound and make each section feel intentional.',tasks:[['Choose and shape the key sounds','Edit, layer, and tune the sounds that define the track.'],['Create movement and variation','Add automation, fills, ear candy, and subtle changes.'],['Check the arrangement at low volume','Make sure the important parts still tell the story.']]},
    {name:'Mix prep',desc:'Get the session organized and ready for a clear mix.',tasks:[['Name, color, and group tracks','Make the session easy to navigate when ears get tired.'],['Clean edits and remove unused audio','Tighten starts, tails, clicks, and distracting noise.'],['Set rough levels and panning','Create headroom before detailed mix decisions.']]},
    {name:'Mix',desc:'Create balance, depth, and translation across listening systems.',tasks:[['Balance the core elements','Start with kick, bass, lead, and vocal or main hook.'],['Shape space and depth','Use EQ, dynamics, effects, and panning with intention.'],['Check on multiple systems','Listen on headphones, speakers, and a familiar reference.'],['Print a mix revision','Save a dated bounce and note what changed.']]},
    {name:'Master & quality check',desc:'Prepare a confident final master and verify the files.',tasks:[['Compare against references','Match loudness for a fair tonal and dynamic comparison.'],['Export a high-quality master','Use the format and settings required by your distributor.'],['Listen to the full file end to end','Check the opening, ending, transitions, and file integrity.']]},
    {name:'Release prep',desc:'Get the artwork, credits, metadata, and rollout ready.',tasks:[['Finalize title, credits, and metadata','Confirm spelling, artist names, writers, and identifiers.'],['Prepare cover art and promo assets','Export artwork and a few shareable formats.'],['Choose a release date and upload','Submit the release and verify the preview details.'],['Draft the announcement','Prepare a short story, link, and post for release day.']]},
    {name:'Released',desc:'Celebrate the release, share it, and close the loop.',tasks:[['Check the live links','Make sure the track appears correctly on each platform.'],['Share the release','Send it to the people who helped shape the journey.'],['Archive the final session and masters','Save the project, stems, artwork, and notes in one place.']]}
  ];
  const starter=():AppData=>({activeId:'starter',projects:[{id:'starter',title:'Untitled 01',meta:'House · 124 BPM · F minor',releaseDate:'',stage:0,stageTasks:stages.map(s=>s.tasks.map(([title,hint])=>({title,hint,done:false,custom:false}))),todos:[{title:'Book a focused 45-minute session',done:false},{title:'Choose the main reference track',done:false}],notes:'Core feeling: warm, hypnotic, late-night energy.\n\nIdeas to explore:\n• Let the groove open slowly\n• Keep the main hook simple and memorable\n• Leave room for the mix to breathe',timestampNotes:[],arrangementVersion:'',mixVersion:'',masteredVersion:'',trackType:'',releaseType:'',bpm:'',key:'',genre:''}]});
  let data:AppData;try{const cached=JSON.parse(localStorage.getItem(KEY)||'null') as AppData|null;data=cached&&Array.isArray(cached.projects)?cached:starter()}catch(e){data=starter()}
  if(data.projects.some(p=>!Array.isArray(p.audioVersions))&&!localStorage.getItem(KEY+'-audio-migration-backup')){try{localStorage.setItem(KEY+'-audio-migration-backup',JSON.stringify(data))}catch(error){console.warn('Could not store extra migration snapshot',error)}}
  let cloudUser:CloudUser|null=null;let cloudSyncTimer:number|undefined;let cloudBusy=false;let hydratedUserId:string|null=null;
  const setCloudStatus=(message:string)=>{const el=$('cloudState');if(el)el.textContent=message};
  const toTrackRecord=(p:Project):TrackRecord=>({id:p.id,user_id:cloudUser!.id,title:p.title,meta:p.meta||null,release_date:p.releaseDate||null,stage:p.stage,stage_tasks:p.stageTasks as unknown as Json,todos:p.todos as unknown as Json,notes:p.notes,timestamp_notes:p.timestampNotes as unknown as Json,arrangement_version:p.arrangementVersion||'',mix_version:p.mixVersion||'',mastered_version:p.masteredVersion||'',track_type:p.trackType||null,release_type:p.releaseType||null,bpm:p.bpm===''?null:Number(p.bpm),musical_key:p.key||'',genre:p.genre||'',audio_path:p.audioPath||null,audio_name:p.audioName||null,art_path:p.artPath||null,art_name:p.artName||null,created_at:p.createdAt||new Date().toISOString(),updated_at:new Date().toISOString()});
  const fromTrackRecord=(r:TrackRecord):Project=>({id:r.id,title:r.title,meta:r.meta||'',releaseDate:r.release_date||'',stage:r.stage,createdAt:r.created_at,stageTasks:(r.stage_tasks||[]) as unknown as StageTask[][],todos:(r.todos||[]) as unknown as Todo[],notes:r.notes||'',timestampNotes:(r.timestamp_notes||[]) as unknown as TimestampNote[],arrangementVersion:r.arrangement_version||'',mixVersion:r.mix_version||'',masteredVersion:r.mastered_version||'',trackType:(r.track_type||'') as Project['trackType'],releaseType:(r.release_type||'') as Project['releaseType'],bpm:r.bpm??'',key:r.musical_key||'',genre:r.genre||'',audioPath:r.audio_path||undefined,audioName:r.audio_name||undefined,artPath:r.art_path||undefined,artName:r.art_name||undefined});
  const toVersionRow=(p:Project,v:AudioVersion):AudioVersionRow=>({id:v.id,track_id:p.id,user_id:cloudUser!.id,name:v.name,source:v.source,relative_path:v.relativePath||null,storage_path:v.storagePath||null,track_version:v.trackVersion,arrangement_version:v.arrangementVersion,mix_version:v.mixVersion,mastered_version:v.masteredVersion,timestamp_notes:v.timestampNotes as unknown as Json,archived:!!v.archived,created_at:v.createdAt,updated_at:v.updatedAt});
  const fromVersionRow=(r:AudioVersionRow):AudioVersion=>({id:r.id,name:r.name,source:r.source as AudioVersion['source'],relativePath:r.relative_path||undefined,storagePath:r.storage_path||undefined,trackVersion:r.track_version,arrangementVersion:r.arrangement_version,mixVersion:r.mix_version,masteredVersion:r.mastered_version,timestampNotes:(r.timestamp_notes||[]) as unknown as TimestampNote[],archived:r.archived,createdAt:r.created_at,updatedAt:r.updated_at});
  let syncInFlight:Promise<boolean>|null=null;
  function syncCloudNow():Promise<boolean>{
    if(syncInFlight)return syncInFlight;
    syncInFlight=runCloudSync().finally(()=>{syncInFlight=null});
    return syncInFlight;
  }
  async function runCloudSync(){
    if(!cloud||!cloudUser)return false;
    window.clearTimeout(cloudSyncTimer);
    setCloudStatus('Syncing…');
    try{
      if(data.projects.length){const {error}=await cloud.from('tracks').upsert(data.projects.map(p=>toTrackRecord(p)),{onConflict:'id'});if(error)throw error}
      const pending=data.projects.flatMap(p=>(p.audioVersions||[]).filter(v=>v.pending).map(v=>({p,v,stamp:v.updatedAt})));
      if(pending.length){const {error}=await cloud.from('track_audio_versions').upsert(pending.map(({p,v})=>toVersionRow(p,v)),{onConflict:'id'});if(error)throw error;for(const {v,stamp} of pending)if(v.updatedAt===stamp)v.pending=false;localStorage.setItem(KEY,JSON.stringify(data));}
      localStorage.setItem(KEY+'-owner',cloudUser.id);
      setCloudStatus(`Cloud · ${cloudUser.email||'connected'}`);
      $('saveState').textContent='Saved to Supabase';return true;
    }catch(error){
      console.error('Supabase sync failed',error);setCloudStatus('Cloud sync error · retry Sync now');
      $('saveState').textContent='Saved on this device · cloud sync failed';
      toast('Could not sync to Supabase. Your tracks are saved on this device.');return false;
    }
  }
  function scheduleCloudSync(){if(!cloud||!cloudUser||cloudBusy||hydratedUserId!==cloudUser.id)return;window.clearTimeout(cloudSyncTimer);cloudSyncTimer=window.setTimeout(()=>void syncCloudNow(),450)}
  async function uploadProjectAsset(trackId:string,kind:'audio'|'art',file:File|Blob,name:string){if(!cloud||!cloudUser)return;const project=data.projects.find(p=>p.id===trackId);if(!project)return;const bucket=kind==='audio'?'track-audio':'track-art';const ext=(name.match(/\.([a-z0-9]{2,5})$/i)?.[1]|| (kind==='audio'?'mp3':'jpg')).toLowerCase();const path=`${cloudUser.id}/${trackId}/${kind}.${ext}`;await uploadAsset(cloud,bucket,path,file,kind==='audio'?'audio/mpeg':(file instanceof File?file.type:undefined));if(kind==='audio'){project.audioPath=path;project.audioName=name}else{project.artPath=path;project.artName=name}save()}
  async function removeProjectAsset(project:Project,kind:'audio'|'art'){if(!cloud||!cloudUser)return;const bucket=kind==='audio'?'track-audio':'track-art',path=kind==='audio'?project.audioPath:project.artPath;await removeAsset(cloud,bucket,path);if(kind==='audio'){project.audioPath=undefined;project.audioName=undefined}else{project.artPath=undefined;project.artName=undefined}save()}
  async function migrateLocalAssets(){
    if(!cloudUser)return;
    for(const p of data.projects){ensure(p);try{
      const a=await audioGet(p.id);
      if(a?.blob&&!p.audioVersions!.some(v=>v.id==='legacy:'+p.id)){
        p.audioVersions!.push(newAudioVersion(a.name||'Existing MP3','legacy',{id:'legacy:'+p.id,timestampNotes:p.timestampNotes||[]}));
      }
      for(const v of p.audioVersions!){if(v.archived||v.source==='icloud'||v.storagePath)continue;const rec=await audioGet(v.source==='legacy'?p.id:v.id);if(!rec?.blob)continue;
        const path=`${cloudUser.id}/${p.id}/versions/${v.id.replace(/[^a-zA-Z0-9_-]/g,'_')}.mp3`;await uploadAsset(cloud!,'track-audio',path,rec.blob,'audio/mpeg');v.storagePath=path;markVersion(v);
      }
      const art=await artGet(p.id);if(art?.blob&&!p.artPath)await uploadProjectAsset(p.id,'art',art.blob,art.name||'Artwork.jpg');
    }catch(error){console.warn('An existing local media file could not be copied to Supabase',error)}}
    localStorage.setItem(KEY,JSON.stringify(data));
  }
  async function hydrateCloudUser(){
    if(!cloud||!cloudUser||cloudBusy)return;
    cloudBusy=true;setCloudStatus('Loading cloud tracks…');
    try{
      const userId=cloudUser.id,previousOwner=localStorage.getItem(KEY+'-owner');
      if(previousOwner&&previousOwner!==userId){localStorage.setItem(KEY+'-backup-'+previousOwner,JSON.stringify(data));data={activeId:'',projects:[]}}
      const {data:rows,error}=await cloud.from('tracks').select('*').eq('user_id',userId).order('updated_at',{ascending:false});if(error)throw error;
      const {data:children,error:childError}=await cloud.from('track_audio_versions').select('*').eq('user_id',userId).order('updated_at',{ascending:false});if(childError)throw childError;
      const local=new Map(data.projects.map(p=>[p.id,p]));
      if(rows?.length){const localOnly=data.projects.filter(p=>!rows.some(r=>r.id===p.id));
        data.projects=[...localOnly,...rows.map((r:TrackRecord)=>{const p=fromTrackRecord(r),old=local.get(p.id);const linked=(children||[]).filter(v=>v.track_id===p.id).map(fromVersionRow);
          p.audioVersions=mergeVersions(old?.audioVersions|| (old?migrateLegacyAudio(old):[]),linked.length?linked:migrateLegacyAudio(p));return p;})];
      }
      data.activeId=data.projects.some(p=>p.id===data.activeId)?data.activeId:(data.projects[0]?.id||'');
      localStorage.setItem(KEY,JSON.stringify(data));localStorage.setItem(KEY+'-owner',userId);render();
      await migrateLocalAssets();if(await syncCloudNow())hydratedUserId=userId;
    }catch(error){console.error('Could not load Supabase tracks',error);setCloudStatus('Cloud connection error · retry Sync now');$('saveState').textContent='Saved on this device · cloud connection failed';toast('Could not load your cloud tracks.')}
    finally{cloudBusy=false;try{await scanAudioFolder()}catch{/* folder is optional */}}
  }
  function initCloud(){if(!isCloudConfigured||!cloud){setCloudStatus('Local only · Supabase setup needed');$('authBtn').textContent='Cloud setup';return}setCloudStatus('Cloud ready · sign in to sync');cloud.auth.onAuthStateChange((event,session)=>{cloudUser=session?.user||null;if(cloudUser){closeAuth();$('authBtn').textContent='Sign out';if(hydratedUserId!==cloudUser.id)window.setTimeout(()=>void hydrateCloudUser(),0)}else{hydratedUserId=null;$('authBtn').textContent='Sign in';setCloudStatus('Cloud ready · sign in to sync');if(event==='SIGNED_OUT'){folderHandle=null;folderFiles=[];folderOwner='';const owner=localStorage.getItem(KEY+'-owner');if(owner)localStorage.setItem(KEY+'-backup-'+owner,JSON.stringify(data));data={activeId:'',projects:[]};localStorage.removeItem(KEY);render()}}})}
  const $=(id:string):any=>document.getElementById(id);let toastTimer:number;let noteTimer:number|undefined;
  const active=()=>data.projects.find(p=>p.id===data.activeId)||data.projects[0];
  const save=()=>{localStorage.setItem(KEY,JSON.stringify(data));$('saveState').textContent=cloudUser?'Saving to Supabase…':'Saved on this device';scheduleCloudSync()};
  const toast=(msg:string)=>{const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>el.classList.remove('show'),1900)};
  const escapeHtml=(s:unknown)=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function ensure(p){p.createdAt=p.createdAt||new Date().toISOString();p.stage=Math.max(0,Math.min(stages.length-1,p.stage||0));if(!Array.isArray(p.stageTasks))p.stageTasks=stages.map(s=>s.tasks.map(([title,hint])=>({title,hint,done:false,custom:false})));while(p.stageTasks.length<stages.length)p.stageTasks.push(stages[p.stageTasks.length].tasks.map(([title,hint])=>({title,hint,done:false,custom:false})));p.todos=p.todos||[];p.notes=p.notes||'';p.timestampNotes=Array.isArray(p.timestampNotes)?p.timestampNotes:[];const legacy=String(p.meta||'').split('·').map(s=>s.trim()).filter(Boolean);if(p.genre==null)p.genre=legacy.find(s=>!/^\d+(?:\.\d+)?\s*BPM$/i.test(s)&&!/^[A-G](?:#|b)?(?:\s+(?:major|minor))?$/i.test(s))||'';if(p.bpm==null){const match=String(p.meta||'').match(/(\d+(?:\.\d+)?)\s*BPM/i);p.bpm=match?match[1]:''}if(p.key==null)p.key=legacy.find(s=>/^[A-G](?:#|b)?(?:\s+(?:major|minor))?$/i.test(s))||'';p.audioVersions=migrateLegacyAudio(p);p.arrangementVersion=p.arrangementVersion||'';p.mixVersion=p.mixVersion||'';p.masteredVersion=p.masteredVersion||'';p.trackType=p.trackType||'';p.releaseType=p.releaseType||'';}
  function trackStatus(p){const tasks=p.stageTasks.flat();return p.stage===stages.length-1&&tasks.length>0&&tasks.every(t=>t.done)?'Released':stages[p.stage].name;}
  function trackProgress(p){const tasks=p.stageTasks.flat(),done=tasks.filter(t=>t.done).length;return tasks.length?Math.round(done/tasks.length*100):0;}
  let trackRenderId=0;
  function renderTracks(){data.projects.forEach(ensure);$('trackTotal').textContent=`${data.projects.length} ${data.projects.length===1?'track':'tracks'}`;const groups=new Map();data.projects.forEach(p=>{const status=trackStatus(p);if(!groups.has(status))groups.set(status,[]);groups.get(status).push(p)});const ordered=[...stages.map(s=>s.name),'Released'].filter(status=>groups.has(status));$('trackGroups').innerHTML=ordered.length?ordered.map(status=>`<section class="track-group"><div class="track-group-head"><span class="group-dot ${status==='Released'?'released':''}"></span><h2>${escapeHtml(status)}</h2><span class="group-count">${groups.get(status).length}</span></div><div class="tracks-table-wrap"><table class="tracks-table"><thead><tr><th scope="col">Track name</th><th scope="col">Status</th><th scope="col">Progress</th><th scope="col"><span class="hidden">Actions</span></th></tr></thead><tbody>${groups.get(status).map(p=>{const progress=trackProgress(p);return `<tr class="track-row" data-open-track="${escapeHtml(p.id)}"><td><div class="track-name-wrap"><button class="track-open" type="button">${escapeHtml(p.title)}</button><span class="audio-indicator hidden" data-audio-indicator="${escapeHtml(p.id)}" title="MP3 attached" aria-label="MP3 attached">♫</span></div></td><td><span class="track-status ${status==='Released'?'released':''}">${escapeHtml(status)}</span></td><td><div class="table-progress"><div class="track-progress" aria-label="${progress}% complete"><span style="--progress:${progress}%"></span></div><span class="table-progress-value">${progress}%</span></div></td><td><button class="track-delete" type="button" data-delete-track="${escapeHtml(p.id)}" aria-label="Delete ${escapeHtml(p.title)}">Delete</button></td></tr>`}).join('')}</tbody></table></div></section>`).join(''):'<div class="track-group tracks-empty">No tracks yet. Start one with “New track.”</div>';const renderId=++trackRenderId;Promise.all(data.projects.map(async p=>{try{return[p.id,Boolean(p.audioVersions?.some(v=>!v.archived))||Boolean(await audioGet(p.id))] as const}catch{return[p.id,false] as const}})).then(results=>{if(renderId!==trackRenderId)return;results.forEach(([id,hasAudio])=>{const indicator=$('trackGroups').querySelector(`[data-audio-indicator="${CSS.escape(id)}"]`);if(indicator)indicator.classList.toggle('hidden',!hasAudio)})});}
  let audioDbPromise;function openAudioDb(){if(!audioDbPromise)audioDbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open(AUDIO_DB,3);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(AUDIO_STORE))req.result.createObjectStore(AUDIO_STORE,{keyPath:'trackId'});if(!req.result.objectStoreNames.contains(ART_STORE))req.result.createObjectStore(ART_STORE,{keyPath:'trackId'});if(!req.result.objectStoreNames.contains(FOLDER_STORE))req.result.createObjectStore(FOLDER_STORE,{keyPath:'trackId'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});return audioDbPromise}function dbRequest(storeName,mode,action){return openAudioDb().then(db=>new Promise((resolve,reject)=>{const tx=db.transaction(storeName,mode),store=tx.objectStore(storeName),req=action(store);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}))}function audioGet(trackId){return dbRequest(AUDIO_STORE,'readonly',s=>s.get(trackId))}function audioPut(record){return dbRequest(AUDIO_STORE,'readwrite',s=>s.put(record))}function audioDelete(trackId){return dbRequest(AUDIO_STORE,'readwrite',s=>s.delete(trackId))}function artGet(trackId){return dbRequest(ART_STORE,'readonly',s=>s.get(trackId))}function artPut(record){return dbRequest(ART_STORE,'readwrite',s=>s.put(record))}function artDelete(trackId){return dbRequest(ART_STORE,'readwrite',s=>s.delete(trackId))}
  let currentArtUrl=null,currentArtTrackId=null;async function loadTrackArt(trackId:string,force=false){if(currentArtTrackId===trackId&&!force)return;currentArtTrackId=trackId;if(currentArtUrl){URL.revokeObjectURL(currentArtUrl);currentArtUrl=null}$('artImage').removeAttribute('src');$('artImage').classList.add('hidden');$('artPlaceholder').classList.remove('hidden');$('removeArt').classList.add('hidden');try{let record=await artGet(trackId);const p=data.projects.find(q=>q.id===trackId);if(!record?.blob&&cloud&&cloudUser&&p?.artPath){const blob=await downloadAsset(cloud,'track-art',p.artPath);record={trackId,name:p.artName||'Track artwork',blob,updatedAt:Date.now()};await artPut(record)}if(active()?.id!==trackId)return;if(record?.blob){currentArtUrl=URL.createObjectURL(record.blob);$('artImage').src=currentArtUrl;$('artImage').classList.remove('hidden');$('artPlaceholder').classList.add('hidden');$('removeArt').classList.remove('hidden')}}catch(err){console.error(err);$('artPlaceholder').textContent='Artwork could not be loaded.'}}function renderTrackDetails(p){['trackType','releaseType','bpm','key','genre'].forEach(field=>{const input=document.querySelector(`[data-track-field="${field}"]`) as HTMLInputElement|null;if(input)input.value=p[field]??''});updateHeroMeta(p)}function updateHeroMeta(p){const details=[p.trackType,p.releaseType,[p.genre,p.bpm?`${p.bpm} BPM`:'',p.key].filter(Boolean).join(' · ')].filter(Boolean);$('heroMeta').textContent=details.join(' · ')||'Track details'}function formatTime(value){if(!Number.isFinite(value)||value<0)return'00:00';const sec=Math.floor(value),h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`}
  function renderTimestampNotes(p){$('timestampCount').textContent=`${p.timestampNotes.length}`;$('timestampNotes').innerHTML=p.timestampNotes.length?p.timestampNotes.slice().sort((a,b)=>a.time-b.time).map(n=>`<div class="timestamp-note"><button class="timestamp-jump" type="button" data-jump="${Number(n.time)||0}" aria-label="Play from ${formatTime(n.time)}">${formatTime(n.time)}</button><div class="timestamp-copy">${escapeHtml(n.text)}</div><button class="timestamp-delete" type="button" data-note-delete="${escapeHtml(n.id)}" aria-label="Delete timestamp note">×</button></div>`).join(''):'<div class="timestamp-empty">Your timestamped ideas will show up here.</div>'}
  let currentAudioUrl:string|null=null,currentAudioTrackId:string|null=null,currentAudioVersionId:string|null=null,noteTimestamp:number|null=null,loadSequence=0;
  const selectedVersions=new Map<string,string>();
  const visibleVersions=(p:Project)=>(p.audioVersions||[]).filter(v=>!v.archived).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  function selectedVersion(p:Project){return visibleVersions(p).find(v=>v.id===selectedVersions.get(p.id))||visibleVersions(p)[0]}
  function markVersion(v:AudioVersion){v.updatedAt=new Date().toISOString();v.pending=true}
  function renderAudioVersions(p:Project){
    const versions=visibleVersions(p),selected=selectedVersion(p);
    if(selected)selectedVersions.set(p.id,selected.id);
    $('versionCount').textContent=String(versions.length);
    $('audioVersionList').innerHTML=versions.length?versions.map(v=>`<button type="button" class="audio-version-row ${v.id===selected?.id?'active':''}" data-version-id="${escapeHtml(v.id)}"><span class="av-title">${escapeHtml(v.name)}</span><span class="av-versions">${escapeHtml([v.trackVersion&&'Track v'+v.trackVersion,v.arrangementVersion&&'ARG '+v.arrangementVersion,v.mixVersion&&'MIX '+v.mixVersion,v.masteredVersion&&'MSTRD '+v.masteredVersion].filter(Boolean).join(' · ')||'No versions entered')}</span><span class="av-source">${v.source==='icloud'?'iCloud folder':v.storagePath?'Supabase':'Local / previous'}</span></button>`).join(''):'<div class="audio-empty">No audio versions linked. Connect your export folder or upload an MP3.</div>';
    $('versionDetail').classList.toggle('hidden',!selected);
    if(selected){for(const field of ['trackVersion','arrangementVersion','mixVersion','masteredVersion']){const input=document.querySelector(`[data-version-field="${field}"]`) as HTMLInputElement|null;if(input)input.value=selected[field]||'';}renderTimestampNotes(selected);}
    $('audioFilename').textContent=selected?.name||'';
    $('removeAudio').classList.toggle('hidden',!selected);
    void loadTrackAudio(p.id);
  }
  const folderKey=()=>cloudUser?.id||'local';
  let folderHandle:any=null,folderOwner='',folderFiles:{path:string,name:string}[]=[];
  async function restoreFolder(){const owner=folderKey();if(folderOwner!==owner){folderHandle=null;folderFiles=[];folderOwner=owner;}
    if(!folderHandle){const record=await dbRequest(FOLDER_STORE,'readonly',s=>s.get(owner));folderHandle=record?.handle||null;}
    return folderHandle;
  }
  async function folderFile(path:string):Promise<File>{const handle=await restoreFolder();if(!handle||await handle.queryPermission({mode:'read'})!=='granted')throw new Error('Reconnect your audio folder to play this version.');
    const segments=path.split('/');let dir=handle;for(const segment of segments.slice(0,-1))dir=await dir.getDirectoryHandle(segment);return (await dir.getFileHandle(segments.at(-1))).getFile();
  }
  async function scanAudioFolder(){
    const p=active(),handle=await restoreFolder();if(!p||!handle||await handle.queryPermission({mode:'read'})!=='granted'){$('folderStatus').textContent='Connect your iCloud export folder first.';return;}
    const list:{path:string,name:string}[]=[];
    async function walk(dir:any,prefix=''){for await(const [name,h] of dir.entries()){if(h.kind==='directory')await walk(h,prefix+name+'/');else if(/\.(mp3|wav|m4a|aiff|aif|flac)$/i.test(name))list.push({path:prefix+name,name});}}
    await walk(handle);folderFiles=list.sort((a,b)=>a.path.localeCompare(b.path));
    if(active()?.id!==p.id)return;renderFolderMatches(p);
  }
  function renderFolderMatches(p:Project){
    if(!folderHandle||folderOwner!==folderKey()){$('folderStatus').textContent='No export folder connected in this browser.';$('folderMatches').innerHTML='';return;}
    const linked=new Set(visibleVersions(p).filter(v=>v.source==='icloud').map(v=>v.relativePath));
    const candidates=folderFiles.filter(f=>!linked.has(f.path));const matches=candidates.filter(f=>matchingTitle(f.name,p.title));
    $('folderStatus').textContent=`${matches.length} suggested · ${candidates.length} unlinked audio files`;
    $('folderMatches').innerHTML=[...matches,...candidates.filter(f=>!matches.includes(f))].map(f=>`<button type="button" class="folder-match" data-folder-path="${escapeHtml(f.path)}"><span>${escapeHtml(f.path)}</span><span>${matches.includes(f)?'Suggested +':'Link +'}</span></button>`).join('')||'<div class="audio-empty">No new audio files to link.</div>';
  }
  $('connectAudioFolder').addEventListener('click',async()=>{
    try{if(!(window as any).showDirectoryPicker){toast('Folder linking requires Chrome or Edge on your Mac.');return;}
      const handle=await (window as any).showDirectoryPicker({mode:'read',id:'finish-room-audio'});
      folderOwner=folderKey();folderHandle=handle;await dbRequest(FOLDER_STORE,'readwrite',s=>s.put({trackId:folderOwner,handle}));
      await scanAudioFolder();if(active())await loadTrackAudio(active().id,true);
    }catch(err){if((err as Error).name!=='AbortError')toast('Could not connect this folder.');}
  });
  $('scanAudioFolder').addEventListener('click',async()=>{try{
    const h=await restoreFolder();if(!h){$('connectAudioFolder').click();return;}if(await h.queryPermission({mode:'read'})!=='granted'&&await h.requestPermission({mode:'read'})!=='granted')return;await scanAudioFolder();if(active())await loadTrackAudio(active().id,true);
  }catch{toast('Reconnect your audio folder to scan.')}});
  $('folderMatches').addEventListener('click',(e:any)=>{const el=e.target.closest('[data-folder-path]');if(!el)return;const p=active(),f=folderFiles.find(x=>x.path===el.dataset.folderPath);if(!p||!f)return;if(visibleVersions(p).some(v=>v.relativePath===f.path&&v.source==='icloud'))return;
    const v=newAudioVersion(f.name,'icloud',{relativePath:f.path});p.audioVersions!.push(v);selectedVersions.set(p.id,v.id);save();renderAudioVersions(p);renderFolderMatches(p);toast('Audio version linked without uploading.');
  });
  $('audioVersionList').addEventListener('click',(e:any)=>{const el=e.target.closest('[data-version-id]');if(!el)return;const p=active();selectedVersions.set(p.id,el.dataset.versionId);renderAudioVersions(p)});
  $('audioVersionFields').addEventListener('input',(e:any)=>{const field=e.target.dataset.versionField;if(!['trackVersion','arrangementVersion','mixVersion','masteredVersion'].includes(field))return;const p=active(),v=selectedVersion(p);if(!v)return;v[field]=e.target.value.trim();markVersion(v);save()});$('audioVersionFields').addEventListener('change',()=>{if(active())renderAudioVersions(active())});
  async function loadTrackAudio(trackId:string,force=false){
    const p=data.projects.find(q=>q.id===trackId),v=p?selectedVersion(p):undefined;
    if(currentAudioTrackId===trackId&&currentAudioVersionId===(v?.id||null)&&!force)return;
    const seq=++loadSequence;currentAudioTrackId=trackId;currentAudioVersionId=v?.id||null;noteTimestamp=null;$('timestampText').value='';$('captureTimestamp').textContent='Use current time';
    const player=$('audioPlayer');player.pause();player.removeAttribute('src');player.load();if(currentAudioUrl){URL.revokeObjectURL(currentAudioUrl);currentAudioUrl=null;}
    $('audioDuration').textContent='Duration unavailable';$('audioEmpty').classList.remove('hidden');$('audioEmpty').textContent=v?'Loading selected audio…':'No audio version selected.';$('audioWorkspace').classList.toggle('hidden',!v);
    if(!v)return;
    try{let blob:Blob|undefined; 
      if(v.source==='icloud'){blob=await folderFile(v.relativePath!);}
      else {const rec=await audioGet(v.source==='legacy'?trackId:v.id);blob=rec?.blob;if(!blob&&cloud&&cloudUser&&v.storagePath)blob=await downloadAsset(cloud,'track-audio',v.storagePath);}
      if(seq!==loadSequence||active()?.id!==trackId)return;
      if(blob){currentAudioUrl=URL.createObjectURL(blob);player.src=currentAudioUrl;$('audioEmpty').classList.add('hidden');$('audioWorkspace').classList.remove('hidden');}
      else{$('audioEmpty').textContent='This record has version information but no playable audio.';}
    }catch(err){if(seq===loadSequence)$('audioEmpty').textContent=v.source==='icloud'?'Reconnect the original audio folder (or make the file available on your Mac).':'Audio could not be loaded.';}
  }
  function render(){if(!data.projects.length){save();renderTracks();showTracks();$('dashboardBtn').classList.add('hidden');$('tracksBtn').classList.add('hidden');return}data.projects.forEach(ensure);let p=active();if(!p){p=data.projects[0];data.activeId=p.id}const si=p.stage;
    $('projectSelect').innerHTML=data.projects.map(q=>`<option value="${escapeHtml(q.id)}" ${q.id===p.id?'selected':''}>${escapeHtml(q.title)}</option>`).join('');
    $('heroTitle').textContent=p.title;updateHeroMeta(p);$('heroEyebrow').textContent=`IN PROGRESS · STAGE ${String(si+1).padStart(2,'0')}`;$('stageStat').textContent=String(si+1).padStart(2,'0');$('dateStat').textContent=p.releaseDate?new Date(p.releaseDate+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'}):'—';
    const all=p.stageTasks.flat(),done=all.filter(t=>t.done).length,percent=all.length?Math.round(done/all.length*100):0,open=p.todos.filter(t=>!t.done).length;$('progressFill').style.width=percent+'%';$('progressPercent').textContent=percent+'%';$('progressText').textContent=`${done} of ${all.length} tasks`;$('todoStat').textContent=open;$('statusPill').textContent=si===stages.length-1&&p.stageTasks[si].every(t=>t.done)?'Released':'In progress';
    $('stageList').innerHTML=stages.map((s,i)=>{const list=p.stageTasks[i],complete=list.length>0&&list.every(t=>t.done);return `<button class="stage ${i===si?'active':''} ${complete?'done':''}" data-stage="${i}" aria-current="${i===si?'step':'false'}"><span class="stage-number">${complete?'✓':String(i+1).padStart(2,'0')}</span><span class="stage-name">${escapeHtml(s.name)}</span>${complete?'':'<span class="stage-check"></span>'}</button>`}).join('');
    $('stageEyebrow').textContent=`STAGE ${String(si+1).padStart(2,'0')} / ${String(stages.length).padStart(2,'0')}`;$('stageTitle').textContent=stages[si].name;$('stageDesc').textContent=stages[si].desc;
    const list=p.stageTasks[si];$('taskList').innerHTML=list.length?list.map((t,i)=>`<div class="task-row ${t.done?'completed':''}"><input class="check stage-task-check" type="checkbox" data-task="${i}" ${t.done?'checked':''} aria-label="Mark ${escapeHtml(t.title)} complete"><div class="task-copy"><div class="task-title">${escapeHtml(t.title)}</div>${t.hint?`<div class="task-hint">${escapeHtml(t.hint)}</div>`:''}</div>${t.custom?'<button class="delete" data-delete-task="'+i+'" aria-label="Delete task">×</button>':`<span class="tag">GUIDE</span>`}</div>`).join(''):'<div class="empty">No tasks yet. Add the next action for this stage.</div>';
    $('completeStageBtn').textContent=list.length&&list.every(t=>t.done)?(si<stages.length-1?'Stage complete · Next →':'Released ✓'):'Complete stage ✓';$('completeStageBtn').classList.toggle('hidden',si===stages.length-1&&list.length&&list.every(t=>t.done));
    $('todoCount').textContent=`${open} open`;$('todoList').innerHTML=p.todos.length?p.todos.map((t,i)=>`<div class="todo-item ${t.done?'completed':''}"><input class="check todo-check" type="checkbox" data-todo="${i}" ${t.done?'checked':''} aria-label="Mark to-do ${escapeHtml(t.title)} complete"><span class="todo-text">${escapeHtml(t.title)}</span><button class="delete" data-delete-todo="${i}" aria-label="Delete to-do">×</button></div>`).join(''):'<div class="empty" style="padding:12px 0">Nothing on the list. Nice.</div>';
    $('notes').value=p.notes;renderAudioVersions(p);renderFolderMatches(p);renderTrackDetails(p);$('saveState').textContent='Saved on this device';save();renderTracks();loadTrackArt(p.id);
  }
  function showTracks(){renderTracks();$('dashboardPage').classList.add('hidden');$('tracksPage').classList.remove('hidden');$('tracksBtn').classList.add('hidden');$('dashboardBtn').classList.remove('hidden');}
  function showDashboard(){ $('tracksPage').classList.add('hidden');$('dashboardPage').classList.remove('hidden');$('dashboardBtn').classList.add('hidden');$('tracksBtn').classList.remove('hidden');}
  $('tracksBtn').addEventListener('click',showTracks);$('dashboardBtn').addEventListener('click',showDashboard);let pendingDeleteId=null;const deleteConfirm=$('deleteConfirmBack');function closeDeleteConfirm(){pendingDeleteId=null;deleteConfirm.classList.remove('open')}$('cancelDelete').addEventListener('click',closeDeleteConfirm);deleteConfirm.addEventListener('click',(e:any)=>{if(e.target===deleteConfirm)closeDeleteConfirm()});$('trackGroups').addEventListener('click',(e:any)=>{const del=e.target.closest('[data-delete-track]');if(del){const p=data.projects.find(q=>q.id===del.dataset.deleteTrack);if(!p)return;pendingDeleteId=p.id;$('deleteConfirmText').textContent=`Are you sure you want to delete “${p.title}”? This removes the track and its version records, not the original iCloud audio files.`;deleteConfirm.classList.add('open');$('cancelDelete').focus();return}const b=e.target.closest('[data-open-track]');if(b){data.activeId=b.dataset.openTrack;render();showDashboard();window.scrollTo({top:0,behavior:'smooth'})}});$('confirmDelete').addEventListener('click',async()=>{const id=pendingDeleteId,p=data.projects.find(q=>q.id===id);if(!p){closeDeleteConfirm();return}$('confirmDelete').disabled=true;try{await audioDelete(id);await artDelete(id);if(cloud&&cloudUser){await removeAsset(cloud,'track-audio',p.audioPath);await removeAsset(cloud,'track-art',p.artPath);const {error}=await cloud.from('tracks').delete().eq('id',id).eq('user_id',cloudUser.id);if(error)throw error}if(currentAudioTrackId===id){currentAudioVersionId=null;loadSequence++;$('audioPlayer').pause();$('audioPlayer').removeAttribute('src');$('audioPlayer').load();if(currentAudioUrl)URL.revokeObjectURL(currentAudioUrl);currentAudioUrl=null;currentAudioTrackId=null}if(currentArtTrackId===id){if(currentArtUrl)URL.revokeObjectURL(currentArtUrl);currentArtUrl=null;currentArtTrackId=null}data.projects=data.projects.filter(q=>q.id!==id);data.activeId=data.projects.some(q=>q.id===data.activeId)?data.activeId:(data.projects[0]?.id||null);save();closeDeleteConfirm();if(data.projects.length)render();else{renderTracks();showTracks();$('dashboardBtn').classList.add('hidden');$('tracksBtn').classList.add('hidden')}toast('Track deleted.')}catch(err){console.error(err);toast('Could not delete this track.')}finally{$('confirmDelete').disabled=false}});
  $('projectSelect').addEventListener('change',(e:any)=>{data.activeId=e.target.value;render()});$('detailsFields').addEventListener('input',(e:any)=>{const field=e.target.dataset.trackField;if(!field)return;const p=active();p[field]=field==='bpm'?(e.target.value===''?'':Number(e.target.value)):e.target.value;save();updateHeroMeta(p)});$('detailsFields').addEventListener('change',(e:any)=>{const field=e.target.dataset.trackField;if(field){const p=active();p[field]=field==='bpm'?(e.target.value===''?'':Number(e.target.value)):e.target.value;save();updateHeroMeta(p)}});$('stageList').addEventListener('click',(e:any)=>{const b=e.target.closest('[data-stage]');if(b){active().stage=Number(b.dataset.stage);render()}});
  $('taskList').addEventListener('change',(e:any)=>{if(e.target.matches('.stage-task-check')){active().stageTasks[active().stage][Number(e.target.dataset.task)].done=e.target.checked;render()}});
  $('taskList').addEventListener('click',(e:any)=>{const b=e.target.closest('[data-delete-task]');if(b){active().stageTasks[active().stage].splice(Number(b.dataset.deleteTask),1);render()}});
  $('taskForm').addEventListener('submit',(e:any)=>{e.preventDefault();const input=$('taskInput'),title=input.value.trim();if(!title)return;active().stageTasks[active().stage].push({title,hint:'',done:false,custom:true});input.value='';render()});
  $('todoForm').addEventListener('submit',(e:any)=>{e.preventDefault();const input=$('todoInput'),title=input.value.trim();if(!title)return;active().todos.push({title,done:false});input.value='';render()});
  $('todoList').addEventListener('change',(e:any)=>{if(e.target.matches('.todo-check')){active().todos[Number(e.target.dataset.todo)].done=e.target.checked;render()}});$('todoList').addEventListener('click',(e:any)=>{const b=e.target.closest('[data-delete-todo]');if(b){active().todos.splice(Number(b.dataset.deleteTodo),1);render()}});
  $('notes').addEventListener('input',()=>{$('saveState').textContent='Saving…';active().notes=$('notes').value;window.clearTimeout(noteTimer);noteTimer=window.setTimeout(save,250)});
  $('audioUpload').addEventListener('change',async(e:any)=>{
    const files=Array.from(e.target.files||[]) as File[];e.target.value='';const p=active();if(!p)return;
    for(const file of files){if(!(file.type==='audio/mpeg'||file.name.toLowerCase().endsWith('.mp3'))||file.size>50*1024*1024){toast('Choose MP3 files under 50 MB for cloud storage.');continue;}
      const v=newAudioVersion(file.name,'upload');try{await audioPut({trackId:v.id,name:file.name,blob:file,updatedAt:Date.now()});p.audioVersions!.push(v);selectedVersions.set(p.id,v.id);save();
        if(cloud&&cloudUser){const path=`${cloudUser.id}/${p.id}/versions/${v.id}.mp3`;await uploadAsset(cloud,'track-audio',path,file,'audio/mpeg');v.storagePath=path;markVersion(v);save();}
      }catch(err){console.error(err);toast('Audio saved locally if available; cloud upload may need retry.');}
    }
    if(active()?.id===p.id){renderAudioVersions(p);renderFolderMatches(p);}
  });$('artUpload').addEventListener('change',async (e:any)=>{const file=e.target.files&&e.target.files[0];e.target.value='';if(!file)return;if(!file.type.startsWith('image/')){toast('Choose an image file for track art.');return}if(file.size>15*1024*1024){toast('Choose artwork under 15 MB.');return}const trackId=active().id;try{await artPut({trackId,name:file.name,blob:file,updatedAt:Date.now()});if(cloudUser)await uploadProjectAsset(trackId,'art',file,file.name);else{const project=data.projects.find(p=>p.id===trackId);if(project)project.artName=file.name}save();if(active().id===trackId){currentArtTrackId=null;await loadTrackArt(trackId,true);toast('Artwork added to this track.')}}catch(err){console.error(err);toast('Could not save this artwork.')}});$('removeArt').addEventListener('click',async()=>{const trackId=active().id;try{await artDelete(trackId);const project=data.projects.find(p=>p.id===trackId);if(project&&cloudUser)await removeProjectAsset(project,'art');else if(project){project.artPath=undefined;project.artName=undefined;save()}currentArtTrackId=null;await loadTrackArt(trackId,true);toast('Artwork removed.')}catch(err){console.error(err);toast('Could not remove this artwork.')}});
  $('audioPlayer').addEventListener('loadedmetadata',()=>{$('audioDuration').textContent=`Duration · ${formatTime($('audioPlayer').duration)}`});$('captureTimestamp').addEventListener('click',()=>{noteTimestamp=$('audioPlayer').currentTime;$('captureTimestamp').textContent=`At ${formatTime(noteTimestamp)}`;$('timestampText').focus();toast(`Note will be saved at ${formatTime(noteTimestamp)}.`)});
  $('timestampForm').addEventListener('submit',(e:any)=>{e.preventDefault();const text=$('timestampText').value.trim(),player=$('audioPlayer');if(!text){$('timestampText').focus();return}if(!player.src){toast('Upload an MP3 first.');return}const p=active(),v=selectedVersion(p),time=noteTimestamp===null?player.currentTime:noteTimestamp;if(!v)return;v.timestampNotes.push({id:crypto.randomUUID(),time,text,createdAt:Date.now()});noteTimestamp=null;$('captureTimestamp').textContent='Use current time';$('timestampText').value='';markVersion(v);renderTimestampNotes(v);save();toast(`Note saved at ${formatTime(time)}.`)});
  $('timestampNotes').addEventListener('click',(e:any)=>{const jump=e.target.closest('[data-jump]');if(jump){$('audioPlayer').currentTime=Number(jump.dataset.jump);$('audioPlayer').play().catch(()=>{});return}const del=e.target.closest('[data-note-delete]');if(del){const p=active(),v=selectedVersion(p);if(!v)return;v.timestampNotes=v.timestampNotes.filter(n=>n.id!==del.dataset.noteDelete);markVersion(v);renderTimestampNotes(v);save()}});
  $('removeAudio').addEventListener('click',()=>{const p=active(),v=selectedVersion(p);if(!v||!confirm('Unlink this audio version? The original file will not be deleted.'))return;v.archived=true;markVersion(v);selectedVersions.delete(p.id);save();renderAudioVersions(p);renderFolderMatches(p);toast('Version unlinked; original file retained.');});
  $('completeStageBtn').addEventListener('click',()=>{const p=active(),tasks=p.stageTasks[p.stage];if(!tasks.every(t=>t.done)){tasks.forEach(t=>t.done=true);toast('Stage checked off. Keep the momentum.')}if(p.stage<stages.length-1)p.stage++;render()});
  const modal=$('modalBack');$('newProjectBtn').addEventListener('click',()=>{modal.classList.add('open');$('newTitle').focus()});$('cancelModal').addEventListener('click',()=>modal.classList.remove('open'));modal.addEventListener('click',(e:any)=>{if(e.target===modal)modal.classList.remove('open')});
  $('projectForm').addEventListener('submit',async (e:any)=>{e.preventDefault();const title=$('newTitle').value.trim();if(!title)return;const artwork=$('newArtFile').files&&$('newArtFile').files[0];if(artwork&&(!artwork.type.startsWith('image/')||artwork.size>15*1024*1024)){toast('Choose an image under 15 MB for track art.');return}const p={id:crypto.randomUUID(),title,meta:'',arrangementVersion:'',mixVersion:'',masteredVersion:'',audioVersions:[],trackType:$('newTrackType').value,releaseType:$('newReleaseType').value,bpm:$('newBpm').value===''?'' as const:Number($('newBpm').value),key:$('newKey').value.trim(),genre:$('newGenre').value.trim(),releaseDate:$('newDate').value,stage:0,stageTasks:stages.map(s=>s.tasks.map(([title,hint])=>({title,hint,done:false,custom:false}))),todos:[],notes:'',timestampNotes:[]};data.projects.unshift(p);data.activeId=p.id;try{if(artwork){await artPut({trackId:p.id,name:artwork.name,blob:artwork,updatedAt:Date.now()});if(cloudUser)await uploadProjectAsset(p.id,'art',artwork,artwork.name)}}catch(err){console.error(err);toast('Track created, but artwork could not be saved.')}$('projectForm').reset();modal.classList.remove('open');render();if(artwork)toast('New track started with artwork.');else toast('New track started.')});
  const authModal=$('authModalBack');
  const submitAuth=$('submitAuth');
  const authError=$('authError');
  function closeAuth(){
    $('authPassword').value='';
    authError.textContent='';
    authModal.classList.remove('open');
  }
  $('authBtn').addEventListener('click',async()=>{
    if(!isCloudConfigured||!cloud){toast('Cloud sync is unavailable.');return}
    if(cloudUser){
      if(!await syncCloudNow())return;
      const {error}=await cloud.auth.signOut();
      if(error)toast('Could not sign out.');
      return;
    }
    authModal.classList.add('open');
    $('authEmail').focus();
  });
  $('cancelAuth').addEventListener('click',closeAuth);
  authModal.addEventListener('click',(e:Event)=>{if(e.target===authModal)closeAuth()});
  $('authForm').addEventListener('submit',async(e:Event)=>{
    e.preventDefault();
    if(!cloud||submitAuth.disabled)return;
    authError.textContent='';
    submitAuth.disabled=true;
    submitAuth.textContent='Signing in…';
    const unavailable='Could not connect. Check your connection and try again.';
    try{
      const {error}=await cloud.auth.signInWithPassword({
        email:$('authEmail').value.trim(),
        password:$('authPassword').value
      });
      if(!error){closeAuth();return}
      if(!authModal.classList.contains('open'))return;
      authError.textContent=error.status===429 ? 'Too many attempts. Wait a few minutes and try again.'
        : error.code==='invalid_credentials' ? 'Check your email address and password and try again.'
        : error.status===0||error.status>=500 ? unavailable : 'Sign-in failed. Check your account settings.';
      $('authPassword').focus();
    }catch{
      if(authModal.classList.contains('open'))authError.textContent=unavailable;
    }finally{
      submitAuth.disabled=false;
      submitAuth.textContent='Sign in';
    }
  });
  $('syncCloudBtn').addEventListener('click',async()=>{if(!cloudUser){$('authBtn').click();return}if(cloudBusy)return;if(hydratedUserId!==cloudUser.id)await hydrateCloudUser();else{await migrateLocalAssets();await syncCloudNow()}});
  $('exportBtn').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='finish-room-backup.json';a.click();URL.revokeObjectURL(a.href);toast('Backup downloaded.')});
  $('resetBtn').addEventListener('click',()=>{if(confirm('Restore the starter project? This replaces the projects currently saved in this browser.')){data=starter();render();toast('Starter project restored.')}});
  document.addEventListener('keydown',(e:any)=>{if(e.key==='Escape'){modal.classList.remove('open');closeAuth();closeDeleteConfirm()}});render();initCloud();
})();

