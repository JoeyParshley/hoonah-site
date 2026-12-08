const test=require('node:test'),assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const vm=require('node:vm'),fs=require('node:fs');
const u=require('../lib/upload.cjs'),handler=require('../api/photo-upload.js');
const PhotoFiles=require('../upload/app.js');
const invite=randomBytes(32).toString('base64url');
Object.assign(process.env,{UPLOAD_KEY:randomBytes(32).toString('base64'),UPLOAD_INVITE_HASH:createHash('sha256').update(invite).digest('hex'),UPLOAD_EXPIRES:'2099-01-01',DRIVE_FOLDER_ID:'father-intake',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GOOGLE_REFRESH_TOKEN:'test'});
const originalFetch=global.fetch;
async function call(body,method='POST',headers={}) {
  let status=200,result;const res={setHeader(){},status(s){status=s;return this;},json(data){result=data;return this;}};
  await handler({method,headers:{host:'hoonah.ai',...headers},body},res);return{status,...result};
}
const image=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(1024*1024+511,37)]);
// Stateful Drive emulator: validates parent IDs, immutable creates, byte ranges and final bytes.
function fakeDrive() {
  const nodes=new Map([['father-intake',{id:'father-intake',mimeType:'application/vnd.google-apps.folder'}]]),sessions=new Map();let next=0,loseResponse=true,chunkCalls=0;
  global.fetch=async(url,opts={})=>{
    url=String(url);
    if(url==='https://oauth2.googleapis.com/token') return Response.json({access_token:'test-access',expires_in:3600});
    if(url.includes('generateIds')) {const count=Number(new URL(url).searchParams.get('count'));return Response.json({ids:Array.from({length:count},()=>`id-${++next}`)});}
    if(url.includes('/drive/v3/files?fields=id')) {
      const data=JSON.parse(opts.body),id=data.id||`folder-${++next}`;
      if(nodes.has(id))return new Response('',{status:409});
      assert(nodes.has(data.parents[0]));nodes.set(id,{...data,id});return Response.json({id});
    }
    if(url.includes('/upload/drive/v3/files?uploadType=resumable')) {
      const data=JSON.parse(opts.body);assert(nodes.has(data.parents[0]));
      const location=`https://www.googleapis.com/upload/drive/v3/files?upload_id=session-${++next}`;
      sessions.set(location,{data,bytes:Buffer.alloc(0),size:Number(opts.headers['X-Upload-Content-Length'])});
      return new Response(null,{status:200,headers:{location}});
    }
    if(url.includes('/drive/v3/files/')) {
      const id=new URL(url).pathname.split('/').pop();return Response.json(nodes.get(id));
    }
    const session=sessions.get(url);
    if(session) {
      assert.equal(opts.redirect,'manual', 'Drive 308 Resume Incomplete must be handled without redirect following');
      const range=opts.headers['Content-Range'];
      if(!range.startsWith('bytes */')) {
        const [,start,end,total]=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
        assert.equal(Number(start),session.bytes.length);assert.equal(Number(total),session.size);
        assert.equal(Number(end)+1-Number(start),opts.body.length);
        session.bytes=Buffer.concat([session.bytes,Buffer.from(opts.body)]);chunkCalls++;
        if(session.bytes.length===session.size)nodes.set(session.data.id,{...session.data,size:String(session.size),bytes:session.bytes});
        if(loseResponse){loseResponse=false;throw Error('Simulated network loss after Drive saved bytes');}
      }
      if(session.bytes.length===session.size)return Response.json({id:session.data.id,size:String(session.size)});
      return new Response(null,{status:308,headers:session.bytes.length?{range:`bytes=0-${session.bytes.length-1}`}:{}});
    }
    throw Error('Unexpected external URL: '+url);
  };
  return{nodes,sessions,get chunkCalls(){return chunkCalls;}};
}
test('validation rejects unsafe paths, duplicates, unsupported types and quota overflows',()=>{
  for(const path of ['../x.png','/x.png','a//x.png','a/./x.png','a\\x.png','.hidden/x.png','x.svg','x.png\u0000'])assert.throws(()=>u.manifest([{path,size:10}]));
  assert.throws(()=>u.manifest([{path:'x.png',size:0}]));
  assert.throws(()=>u.manifest([{path:'x.png',size:u.LIMITS.fileBytes+1}]));
  assert.throws(()=>u.manifest(Array.from({length:501},(_,i)=>({path:`${i}.png`,size:1}))));
  assert.throws(()=>u.manifest([{path:'x.png',size:1},{path:'x.png',size:1}]));
  assert.throws(()=>u.manifest(Array.from({length:50},(_,i)=>({path:`${i}.png`,size:u.LIMITS.fileBytes}))));
  assert.equal(u.manifest([{path:'Family/幼年/photo.JPG',size:10}])[0].mime,'image/jpeg');
});
test('file signatures, encrypted capabilities, expiry and scope checks',()=>{
  assert(u.signature(image,'image/png'));assert(!u.signature(Buffer.from('<script>'), 'image/png'));
  assert(u.signature(Buffer.from('ffd8ff','hex'),'image/jpeg'));
  assert(!u.signature(Buffer.from('<svg/>'),'image/jpeg'));
  const token=u.seal({kind:'file',root:'father-intake',location:'SECRET'});
  assert(!Buffer.from(token,'base64url').includes(Buffer.from('SECRET')));
  assert.equal(u.unseal(token,'file').root,'father-intake');
  assert.throws(()=>u.unseal(token,'session'));
  assert.throws(()=>u.unseal(token.slice(0,-4)+'AAAA','file'));
  process.env.DRIVE_FOLDER_ID='different';assert.throws(()=>u.unseal(token,'file'));process.env.DRIVE_FOLDER_ID='father-intake';
  assert.throws(()=>u.authorize('wrong'));
  process.env.UPLOAD_EXPIRES='2000-01-01';assert.throws(()=>u.authorize(invite));process.env.UPLOAD_EXPIRES='2099-01-01';
});
test('API refuses unconfigured, unauthenticated, cross-origin and non-upload requests',async()=>{
  assert.equal((await call({invite:'bad',action:'check'})).status,403);
  assert.equal((await call({invite,action:'check'},'POST',{origin:'https://evil.test'})).status,403);
  assert.equal((await call({invite},'GET')).status,405);
  for(const action of ['list','read','delete'])assert.equal((await call({invite,action})).status,400);
  const secret=process.env.GOOGLE_REFRESH_TOKEN;delete process.env.GOOGLE_REFRESH_TOKEN;
  assert.equal((await call({invite,action:'check'})).status,503);process.env.GOOGLE_REFRESH_TOKEN=secret;
});
function entry(name,children) {
  if(!Array.isArray(children))return{name,isFile:true,file(resolve){resolve(children);}};
  return{name,isDirectory:true,createReader(){let i=0;return{readEntries(resolve){resolve(i<children.length?[children[i++]]:[]);}};}};
}
test('recursive drop walker reads every browser directory page and preserves relative paths',async()=>{
  const files=await PhotoFiles.walk(entry('Family',[entry('one.JPG',{}),entry('Childhood',[entry('two.png',{})]),entry('.DS_Store',{})]));
  assert.deepEqual(files.map(f=>f.path),['Family/one.JPG','Family/Childhood/two.png']);
});
class Element {
  constructor(){this.hidden=false;this.disabled=false;this.value=0;this.children=[];this.textContent='';this.classList={toggle(){},add(){},remove(){}};}
  replaceChildren(){this.children=[];}append(el){this.children.push(el);}click(){return this.onclick?.();}
}
async function browserApp(hash='#key='+invite) {
  const elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  let hashRemoved=false,copied='';
  const browserFetch=async(url,opts)=>{assert.equal(url,'/api/photo-upload');const result=await call(JSON.parse(opts.body));return Response.json(result,{status:result.status});};
  class Reader {readAsDataURL(blob){blob.arrayBuffer().then(bytes=>{this.result='data:application/octet-stream;base64,'+Buffer.from(bytes).toString('base64');this.onload();});}}
  const context=vm.createContext({document:{getElementById:get,createElement:()=>new Element()},location:{hash,pathname:'/upload',origin:'https://hoonah.ai'},navigator:{clipboard:{async writeText(text){copied=text;}}},history:{replaceState(){hashRemoved=true;}},window:{addEventListener(){}},URLSearchParams,AbortSignal,FileReader:Reader,fetch:browserFetch,setTimeout:fn=>setTimeout(fn,0),console});
  vm.runInContext(fs.readFileSync(require.resolve('../upload/app.js'),'utf8'),context);
  for(let i=0;i<20&&!get('choose').disabled===false;i++)await new Promise(r=>setTimeout(r,1));
  await new Promise(r=>setTimeout(r,10));
  return{get,hashRemoved,get copied(){return copied;}};
}
test('real frontend + backend + Drive emulator: nested folder, skipped file, interrupted chunk, exact originals, confirmation, no overwrite',async()=>{
  const drive=fakeDrive();
  try{
    const app=await browserApp();assert.equal(app.hashRemoved,false);assert.equal(app.get('choose').disabled,false);
    const files=[new File([image],'same.png'),new File([image],'same.png'),new File(['notes'],'readme.txt')];
    Object.defineProperty(files[0],'webkitRelativePath',{value:'Family/same.png'});
    Object.defineProperty(files[1],'webkitRelativePath',{value:'Family/Childhood/same.png'});
    await app.get('folderInput').onchange({target:{files,value:'selected'}});
    assert.match(app.get('skipped').textContent,/1 file skipped/);
    await app.get('send').click();
    assert.match(app.get('notice').textContent,/All 2 photos are saved/);
    const saved=[...drive.nodes.values()].filter(n=>n.bytes);
    assert.equal(saved.length,2);for(const node of saved)assert(node.bytes.equals(image));
    assert.notEqual(saved[0].parents[0],saved[1].parents[0]);
    assert.deepEqual(saved.map(n=>n.description.split('Relative path: ')[1]),['Family/same.png','Family/Childhood/same.png']);
    assert.equal(drive.chunkCalls,4); // no duplicate first chunk after the lost response
    await app.get('send').click();assert.equal([...drive.nodes.values()].filter(n=>n.bytes).length,2);
    // A second selection produces separate originals even with the same filename.
    await app.get('fileInput').onchange({target:{files:[files[0]],value:''}});await app.get('send').click();
    assert.equal([...drive.nodes.values()].filter(n=>n.bytes).length,3);
    assert([...drive.nodes.values()].filter(n=>n.parents?.[0]==='father-intake').length===2);
  }finally{global.fetch=originalFetch;}
});
test('API rejects spoofed first bytes and oversized/tampered chunks before Drive writes',async()=>{
  const drive=fakeDrive();
  try{
    const plan=await call({invite,action:'plan',files:[{path:'Folder/a.png',size:image.length}]});
    assert.equal(plan.status,200);
    assert.equal((await call({invite,action:'start',ticket:plan.tickets[0],header:Buffer.from('<svg/>').toString('base64')})).status,415);
    const start=await call({invite,action:'start',ticket:plan.tickets[0],header:image.subarray(0,64).toString('base64')});
    assert.equal(start.status,200);
    assert.equal((await call({invite,action:'chunk',session:start.session,offset:0,data:Buffer.alloc(10).toString('base64')})).status,400);
    assert.equal((await call({invite,action:'chunk',session:start.session,offset:0,data:Buffer.alloc(u.LIMITS.chunkBytes).toString('base64')})).status,415);
    assert.equal((await call({invite,action:'chunk',session:start.session,offset:0,data:'A'.repeat(1500000)})).status,413);
    assert.equal((await call({invite,action:'chunk',session:start.session+'bad',offset:0,data:'AAAA'})).status,403);
    assert.equal(drive.chunkCalls,0);
  }finally{global.fetch=originalFetch;}
});

test('shared private links survive opening/reopening and Copy includes the capability',async()=>{
  fakeDrive();
  try {
    const first=await browserApp();
    assert.equal(first.hashRemoved,false);
    await first.get('copyLink').click();
    assert.equal(first.copied,'https://hoonah.ai/upload#key='+invite);
    const reopened=await browserApp(new URL(first.copied).hash);
    assert.equal(reopened.get('choose').disabled,false);
    const plain=await browserApp('');
    assert.match(plain.get('notice').textContent,/missing the private upload link/);
  } finally {global.fetch=originalFetch;}
});
