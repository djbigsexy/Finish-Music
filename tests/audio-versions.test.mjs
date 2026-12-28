import { test } from 'node:test';
import assert from 'node:assert/strict';
import {newAudioVersion,parseVersions,migrateLegacyAudio,mergeVersions,matchingTitle} from '../src/audio-versions.ts';
test('parses four independent version fields from real filename convention',()=>{
 assert.deepEqual(parseVersions('Got It So Good_v19_ARG_v10.5_MIXED_v5.5_MSTRD_v5.0_noCLA.mp3'),{trackVersion:'19',arrangementVersion:'10.5',mixVersion:'5.5',masteredVersion:'5.0'});
});
test('legacy child preserves media, version fields and notes without modifying parent',()=>{
 const p={id:'track',audioPath:'owner/track/audio.mp3',audioName:'Song_v19.mp3',arrangementVersion:'3',mixVersion:'2',masteredVersion:'1',timestampNotes:[{id:'note',time:12,text:'Kick',createdAt:1}],createdAt:'2026-01-01'};
 const [v]=migrateLegacyAudio(p);
 assert.equal(v.id,'legacy:track');assert.equal(v.storagePath,p.audioPath);assert.equal(v.trackVersion,'19');assert.equal(v.arrangementVersion,'3');assert.deepEqual(v.timestampNotes,p.timestampNotes);assert.equal(p.audioVersions,undefined);
 p.audioVersions=[];assert.deepEqual(migrateLegacyAudio(p),[]);
});
test('two versions are isolated and a cloud refresh does not lose a pending local child',()=>{
 const a=newAudioVersion('Song_v1_ARG_v2.mp3','icloud',{relativePath:'Song_v1_ARG_v2.mp3'}),b=newAudioVersion('Song_v2_ARG_v3.mp3','icloud',{relativePath:'Song_v2_ARG_v3.mp3'});
 a.timestampNotes.push({id:'n',time:15,text:'Less bass',createdAt:1});
 assert.notEqual(a.id,b.id);assert.equal(b.timestampNotes.length,0);assert.equal(a.storagePath,undefined);
 assert.equal(mergeVersions([a,b],[{...a,pending:false}]).length,2);
 assert.equal(mergeVersions([{...a,pending:false}],[{...a,archived:true}])[0].archived,true);
});
test('suggests files based on a title, not unrelated songs',()=>{
 assert.equal(matchingTitle('Got It So Good_v19_ARG_v10.5.mp3','Got It So Good'),true);
 assert.equal(matchingTitle('With That Beat_v15.mp3','Got It So Good'),false);
});
