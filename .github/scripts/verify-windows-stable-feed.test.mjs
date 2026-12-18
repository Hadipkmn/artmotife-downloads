import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkWindowsStableFeed} from './verify-windows-stable-feed.mjs';

const file='ArtMotife-Connector-1.1.239-windows-x64.exe';
const sha=Buffer.alloc(64,1).toString('base64');
const body=`version: 1.1.239\nfiles:\n  - url: ${file}\n    sha512: ${sha}\n    size: 120\npath: ${file}\nsha512: ${sha}\n`;
const metadata={size:Buffer.byteLength(body),digest:'sha256:'+createHash('sha256').update(body).digest('hex'),state:'uploaded'};
const installer={size:120,digest:'sha256:'+'1'.repeat(64),state:'uploaded'};
const release={tag_name:'connector-v1.1.239-windows-x64',assets:[{name:file,...installer},{name:'ArtMotife-Connector-latest-windows-x64.exe',...installer},{name:file+'.blockmap',...installer},{name:'latest.yml',...metadata},{name:'stable.yml',...metadata}]};
const ok=()=>new Response(body,{headers:{'content-type':'text/yaml'}});
test('checks both exact branded metadata bytes, versioned installer identity and matching alias',async()=>{
 const urls=[];const result=await checkWindowsStableFeed(release,{fetchImpl:async(url,options)=>{urls.push(url.pathname);assert.equal(options.headers.Accept,'application/yaml, text/yaml, text/plain');assert.equal(options.headers['User-Agent'],'ArtMotife-Connector/1.1.239');assert.equal(options.redirect,'error');assert.ok(url.searchParams.has('noCache'));return ok();}});
 assert.equal(result.status,'verified');assert.equal(result.version,'1.1.239');assert.equal(urls.length,2);
});
test('a transient 403 retries with bounded attempts; a persistent 403 is explicit, never a pass',async()=>{
 let n=0;const result=await checkWindowsStableFeed(release,{fetchImpl:async()=>++n===1?new Response('',{status:403}):ok(),wait:async()=>{}});assert.equal(n,3);assert.equal(result.status,'verified');
 n=0;await assert.rejects(checkWindowsStableFeed(release,{fetchImpl:async()=>{n++;return new Response('',{status:403,headers:{'cf-mitigated':'challenge'}})},wait:async()=>{}}),/HTTP 403.*end-user feed remains unverified/);assert.equal(n,3);
});
test('mismatched bytes and aliases fail closed and HTML is not an update feed',async()=>{
 await assert.rejects(checkWindowsStableFeed(release,{fetchImpl:async()=>new Response(body.replace('1.1.239','1.1.238'))}),/digest differs/);
 await assert.rejects(checkWindowsStableFeed(release,{fetchImpl:async()=>new Response(body,{headers:{'content-type':'text/html'}})}),/HTML/);
 const altered=structuredClone(release);altered.assets[1].digest='sha256:'+'2'.repeat(64);await assert.rejects(checkWindowsStableFeed(altered,{fetchImpl:async()=>{throw Error('should not fetch')}}),/alias differs/);
});
