// Owner-only end-to-end smoke test. Never expose its readback capability on the website.
// Usage: node scripts/smoke-live.cjs private/drive.env.json private/private-link.txt https://hoonah.ai
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const [envPath,linkPath,base]=process.argv.slice(2);
if(!envPath||!linkPath||!base?.startsWith('https://'))throw Error('Provide private settings, private link and HTTPS site origin.');
Object.assign(process.env,JSON.parse(fs.readFileSync(envPath,'utf8')));
const invite=new URLSearchParams(new URL(fs.readFileSync(linkPath,'utf8').trim()).hash.slice(1)).get('key');
const u=require('../lib/upload.cjs');
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function chunk(name,data){const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);let c=0xffffffff;for(const n of Buffer.concat([type,data]))c=crcTable[(c^n)&255]^(c>>>8);crc.writeUInt32BE((c^0xffffffff)>>>0);return Buffer.concat([length,type,data,crc]);}
function samplePNG(){const w=800,h=600,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;const pixels=Buffer.alloc(h*(1+w*3));let seed=20261208;for(let y=0;y<h;y++)for(let x=1;x<=w*3;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels[y*(w*3+1)+x]=seed>>>24;}return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);}
async function api(action,data={}){const response=await fetch(new URL('/api/photo-upload',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invite,action,...data}),signal:AbortSignal.timeout(60000)});const body=await response.json();if(!response.ok)throw Error(action+': '+response.status+' '+body.error);return body;}
(async()=>{
  u.authorize(invite);
  const bytes=samplePNG(),prefix='Hoonah harmless sample '+new Date().toISOString().replace(/[:.]/g,'-');
  const paths=[prefix+'/sample.png',prefix+'/Nested/sample.png'];
  const local=path.join(path.dirname(envPath),'harmless-sample');fs.mkdirSync(path.join(local,prefix,'Nested'),{recursive:true,mode:0o700});for(const p of paths)fs.writeFileSync(path.join(local,p),bytes,{mode:0o600});fs.writeFileSync(path.join(local,prefix,'skip-me.txt'),'Harmless non-photo, must be skipped.\n',{mode:0o600});
  await api('check');const plan=await api('plan',{files:paths.map(p=>({path:p,size:bytes.length}))});
  const results=[];
  for(let i=0;i<paths.length;i++){
    const file=u.unseal(plan.tickets[i],'file');
    const {session}=await api('start',{ticket:plan.tickets[i],header:bytes.subarray(0,64).toString('base64')});
    let state=await api('status',{session});
    while(!state.done){const offset=state.offset;state=await api('chunk',{session,offset,data:bytes.subarray(offset,offset+u.LIMITS.chunkBytes).toString('base64')});}
    const metadata=await (await u.drive(`drive/v3/files/${file.id}?fields=id,name,size,md5Checksum,parents,description`)).json();
    const downloaded=Buffer.from(await (await u.drive(`drive/v3/files/${file.id}?alt=media`)).arrayBuffer());
    if(!downloaded.equals(bytes)||metadata.md5Checksum!==crypto.createHash('md5').update(bytes).digest('hex')||Number(metadata.size)!==bytes.length)throw Error('Original byte verification failed.');
    const status=await api('status',{session});if(!status.done)throw Error('Completed-session retry did not confirm completion.');
    results.push({path:paths[i],id:metadata.id,bytes:bytes.length,md5:metadata.md5Checksum,verified:true});
  }
  fs.writeFileSync(path.join(path.dirname(envPath),'smoke-result.json'),JSON.stringify({testedAt:new Date().toISOString(),origin:base,folderId:process.env.DRIVE_FOLDER_ID,results},null,2),{mode:0o600});
  console.log(JSON.stringify({passed:true,photos:results.length,bytesEach:bytes.length,originalsMatch:true,nestedPaths:true,localSampleDirectory:local}));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
