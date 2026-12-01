import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/now-playing.js';
import { approvedLastFmArtwork } from '../functions/_shared/approved-lastfm-artwork.js';
const request = new Request('https://portfolio.test/api/now-playing');
const context = { env: { LASTFM_API_KEY:'test-key', LASTFM_USERNAME:'aryamaz' }, request, waitUntil: () => {} };
const realFetch = globalThis.fetch;
const sample = { name:'Test track', artist:{'#text':'Test artist'}, album:{'#text':'Test album'}, url:'https://www.last.fm/music/test', image:[{size:'small','#text':'https://example.com/small.jpg'},{size:'large','#text':'https://example.com/large.jpg'}] };
let calls=0;
globalThis.fetch=async () => { calls++; return Response.json({recenttracks:{track:[{...sample,'@attr':{nowplaying:'true'}}]}}); };
assert.equal((await onRequestGet({...context,env:{}})).status,503);
assert.equal(calls,0);
let data=await (await onRequestGet(context)).json();
assert.equal(data.status, 'playing');
assert.equal(data.artwork, null);
assert.ok(!JSON.stringify(data).includes('test-key'));

const reviewedCover = 'https://example.com/small.jpg';
approvedLastFmArtwork.add(reviewedCover);
data = await (await onRequestGet(context)).json();
assert.equal(data.artwork, reviewedCover, 'Use only the reviewed URL even if a larger image is available');
approvedLastFmArtwork.delete(reviewedCover);

for (const album of ['P4', 'PARTYNEXTDOOR 4 (P4)']) {
  const reportedArtwork = 'https://example.com/unreviewed-cover.jpg';
  const track = { ...sample, name: 'Resentment', artist: { '#text': 'PARTYNEXTDOOR' },
    album: { '#text': album }, image: [{ '#text': reportedArtwork }] };
  globalThis.fetch = async () => Response.json({ recenttracks: { track: [track] } });
  data = await (await onRequestGet(context)).json();
  assert.equal(data.artwork, null);
  assert.equal(data.title, 'Resentment');
  assert.equal(data.album, album);
  assert.ok(!JSON.stringify(data).includes(reportedArtwork));
}
globalThis.fetch=async()=>Response.json({recenttracks:{track:[sample]}});
assert.equal((await (await onRequestGet(context)).json()).status,'recent');
globalThis.fetch=async()=>Response.json({recenttracks:{track:[]}});
assert.equal((await (await onRequestGet(context)).json()).status,'empty');
globalThis.fetch=async()=>Response.json({error:6,message:'upstream message contains test-key'});
let failure=await onRequestGet(context);assert.equal(failure.status,503);assert.ok(!(await failure.text()).includes('test-key'));
globalThis.fetch=async()=>{throw new Error('network failure test-key');};
assert.deepEqual(await (await onRequestGet(context)).json(),{status:'unavailable'});
globalThis.fetch=async()=>Response.json({recenttracks:{track:[{...sample,url:'javascript:alert(1)',image:[{'#text':'http://insecure.test/image'}]}]}});
data=await (await onRequestGet(context)).json();assert.equal(data.artwork,null);assert.equal(data.url,'https://www.last.fm/user/aryamaz');
const entries=new Map();const pending=[];
entries.set(request.url, Response.json({ artwork: 'https://example.com/pre-filter.jpg' }));
globalThis.caches={default:{match:async key=>entries.get(key.url)?.clone(),put:async(key,value)=>entries.set(key.url,value)}};
calls=0;globalThis.fetch=async()=>{calls++;return Response.json({recenttracks:{track:[sample]}});};
const filtered = await onRequestGet({...context,waitUntil:p=>pending.push(p)});
assert.equal((await filtered.json()).artwork, null, 'Do not reuse artwork cached before the filter');
await Promise.all(pending);
await onRequestGet(context);assert.equal(calls,1);
delete globalThis.caches;globalThis.fetch=realFetch;
console.log('Passed: playing, recent, empty, missing config, API/network failures, safe URLs, reviewed artwork, P4 filtering, secret redaction, edge-cache reuse.');
