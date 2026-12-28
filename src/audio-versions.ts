export interface TimestampNote { id: string; time: number; text: string; createdAt: number }
export interface AudioVersion {
  id: string; name: string; trackVersion: string; arrangementVersion: string; mixVersion: string; masteredVersion: string;
  timestampNotes: TimestampNote[]; source: 'legacy'|'icloud'|'upload'; relativePath?: string; storagePath?: string;
  createdAt: string; updatedAt: string; archived?: boolean; pending?: boolean;
}
export function parseVersions(name: string) {
  const base=name.replace(/\.[^.]+$/,'');
  const ver=(re:RegExp)=>base.match(re)?.[1]||'';
  return {
    trackVersion:ver(/(?:^|[\s_-])v(\d+(?:\.\d+)*)(?=$|[\s_-])/i),
    arrangementVersion:ver(/(?:^|[\s_-])ARG(?:[\s_-]*VER)?[\s_-]*v?(\d+(?:\.\d+)*)/i),
    mixVersion:ver(/(?:^|[\s_-])MIX(?:ED)?(?:[\s_-]*VER)?[\s_-]*v?(\d+(?:\.\d+)*)/i),
    masteredVersion:ver(/(?:^|[\s_-])M(?:STRD|ASTER(?:ED)?)(?:[\s_-]*VER)?[\s_-]*v?(\d+(?:\.\d+)*)/i),
  };
}
export function newAudioVersion(name:string, source:AudioVersion['source'], extra:Partial<AudioVersion>={}):AudioVersion{
  const now=new Date().toISOString();
  return {id:crypto.randomUUID(),name,source,...parseVersions(name),timestampNotes:[],createdAt:now,updatedAt:now,pending:true,...extra};
}
export function migrateLegacyAudio(track:any):AudioVersion[]{
  if(Array.isArray(track.audioVersions))return track.audioVersions;
  if(!track.audioPath&&!track.audioName&&!track.arrangementVersion&&!track.mixVersion&&!track.masteredVersion&&!track.trackVersion&&!track.timestampNotes?.length)return [];
  const parsed=parseVersions(track.audioName||'');
  const when=track.createdAt||new Date().toISOString();
  return [{id:'legacy:'+track.id,name:track.audioName||'Previous audio details',source:'legacy',storagePath:track.audioPath,trackVersion:track.trackVersion||parsed.trackVersion,arrangementVersion:track.arrangementVersion||parsed.arrangementVersion,mixVersion:track.mixVersion||parsed.mixVersion,masteredVersion:track.masteredVersion||parsed.masteredVersion,timestampNotes:track.timestampNotes||[],createdAt:when,updatedAt:when,pending:true}];
}
export function mergeVersions(local:AudioVersion[],remote:AudioVersion[]):AudioVersion[]{
  const result=new Map(remote.map(v=>[v.id,v]));
  for(const v of local){
    const existing=result.get(v.id);
    if(!existing||v.pending && (v.source!=='legacy'||v.updatedAt>=existing.updatedAt))result.set(v.id,v);
  }
  return [...result.values()];
}
export function matchingTitle(name:string,title:string){
  const normalized=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const t=normalized(title), n=normalized(name.replace(/\.[^.]+$/,''));
  return Boolean(t && (n===t||n.startsWith(t+' ')||n.includes(' '+t+' ')));
}
