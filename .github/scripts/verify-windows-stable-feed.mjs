import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appendFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const repository='Hadipkmn/artmotife-downloads';
const feedBase='https://artmotife.ai/api/private/connector/releases/feed/';
const maxBytes=64*1024;
const digest=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
const safeStatus=value=>String(value||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,32);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function checkWindowsStableFeed(release,{fetchImpl=fetch,wait=pause,now=Date.now}={}) {
  const version=/^connector-v(\d+\.\d+\.\d+)(?:-|$)/.exec(release.tag_name)?.[1];
  assert.ok(version,'Latest release does not name a valid Connector Core');
  const file=`ArtMotife-Connector-${version}-windows-x64.exe`,assets=release.assets||[];
  const asset=name=>{const matches=assets.filter(item=>item.name===name);assert.equal(matches.length,1,`Expected exactly one release asset: ${name}`);const value=matches[0];assert.match(value.digest||'',/^sha256:[a-f0-9]{64}$/);assert.ok(value.state==='uploaded'&&Number.isSafeInteger(value.size)&&value.size>0);return value;};
  const installer=asset(file),alias=asset('ArtMotife-Connector-latest-windows-x64.exe');
  assert.equal(alias.digest,installer.digest,'Latest Windows alias differs from versioned installer');
  assert.equal(alias.size,installer.size);asset(file+'.blockmap');
  const results=[];
  for(const name of ['latest.yml','stable.yml']) {
    const expected=asset(name);assert.ok(expected.size<=maxBytes,`${name} exceeds metadata limit`);
    let response;
    for(let attempt=1;attempt<=3;attempt++){
      try {
        const url=new URL(name,feedBase);url.searchParams.set('noCache',String(now()));
        response=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),headers:{Accept:'application/yaml, text/yaml, text/plain','User-Agent':`ArtMotife-Connector/${version}`}});
        if(response.ok||![403,429,500,502,503,504].includes(response.status)||attempt===3) break;
        await response.body?.cancel();
      } catch(error){if(attempt===3)throw Object.assign(new Error(`Branded Connector feed ${name} is unreachable from this runner`),{code:'SERVING_UNAVAILABLE',version,cause:error});}
      await wait(1000*attempt);
    }
    if(!response?.ok)throw Object.assign(new Error(`Branded Connector feed ${name}: HTTP ${response?.status??'unknown'}${response?.headers.get('cf-mitigated')?' ('+safeStatus(response.headers.get('cf-mitigated'))+')':''}; published GitHub release identity is ${version}, end-user feed remains unverified`),{code:'SERVING_UNAVAILABLE',version});
    assert.ok(!String(response.headers.get('content-type')||'').includes('text/html'),`${name} returned HTML instead of metadata`);
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length,expected.size,`${name} served metadata size differs`);
    assert.equal(digest(bytes),expected.digest,`${name} served metadata digest differs`);
    const body=bytes.toString('utf8');
    assert.equal(/^version: (.+)$/m.exec(body)?.[1].trim(),version);
    assert.equal(/^path: (.+)$/m.exec(body)?.[1].trim(),file);
    assert.equal(Number(/^\s+size: (\d+)\s*$/m.exec(body)?.[1]),installer.size);
    assert.match(/^sha512: (.+)$/m.exec(body)?.[1].trim()||'',/^[A-Za-z0-9+/]{86}==$/);
    results.push({name,sha256:expected.digest,status:'verified'});
  }
  return {version,installer:file,status:'verified',metadata:results};
}

async function run(){
  const headers={Accept:'application/vnd.github+json','User-Agent':'ArtMotife-Release-Health'};
  if(process.env.GH_TOKEN)headers.Authorization=`Bearer ${process.env.GH_TOKEN}`;
  const response=await fetch(`https://api.github.com/repos/${repository}/releases/latest`,{headers,signal:AbortSignal.timeout(30000)});
  assert.ok(response.ok,`GitHub release lookup HTTP ${response.status}`);
  const result=await checkWindowsStableFeed(await response.json());
  const message=`Windows Stable ${result.version}: canonical updater assets and both branded metadata feeds verified.`;
  console.log(message);if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,message+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)run().catch(async error=>{
  const message=`Windows Stable feed verification FAILED: ${String(error.message).slice(0,500)}`;
  console.error(message);if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,`**${message}**\n`);
  process.exitCode=1;
});
