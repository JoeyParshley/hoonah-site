const u = require('../lib/upload.cjs');
const { randomUUID } = require('node:crypto');
module.exports = async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if (req.method !== 'POST') return res.status(405).json({error:'Only uploads are available.'});
  try {
    if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}` && !(process.env.NODE_ENV !== 'production' && req.headers.origin === `http://${req.headers.host}`)) u.fail(403,'Please use the private upload page.');
    const body=req.body;
    if (!body || typeof body !== 'object') u.fail(400,'Invalid upload request.');
    u.authorize(body.invite);
    const root=process.env.DRIVE_FOLDER_ID;
    if (body.action === 'check') return res.json({ready:true,limits:u.LIMITS});
    if (body.action === 'plan') {
      const files=u.manifest(body.files);
      const folders=new Map();
      for(const file of files) {
        const parts=file.path.split('/'); parts.pop();
        for(let i=1;i<=parts.length;i++) folders.set(parts.slice(0,i).join('/'),null);
      }
      const ids=await (await u.drive(`drive/v3/files/generateIds?count=${files.length+folders.size}&space=drive&type=files`)).json();
      if(ids.ids?.length !== files.length+folders.size) u.fail(502,'Drive could not prepare the upload.');
      const batch=await u.createFolder('Photo upload '+new Date().toISOString().replace(/[:.]/g,'-')+' '+randomUUID().slice(0,8),root);
      let n=0; for(const path of folders.keys()) folders.set(path,ids.ids[n++]);
      const tickets=files.map(file=>{
        const parts=file.path.split('/'); parts.pop();
        const parents=parts.map((name,i)=>({name,id:folders.get(parts.slice(0,i+1).join('/'))}));
        return u.seal({kind:'file',root,batch,parents,...file,id:ids.ids[n++]});
      });
      return res.json({tickets});
    }
    if(body.action === 'start') {
      const file=u.unseal(body.ticket,'file');
      // Verify the first bytes before creating a resumable session or accepting content.
      const header=Buffer.from(typeof body.header==='string'?body.header:'','base64');
      if(header.length>64 || !u.signature(header,file.mime)) u.fail(415,'This file does not match its photo type.');
      let parent=file.batch;
      for(const folder of file.parents) {
        // Pre-generated IDs make retries and shared subfolder creation safe.
        try { await u.createFolder(folder.name,parent,folder.id); }
        catch(e) {
          // Only these encrypted, pre-generated folder IDs can be reused.
          if(e.status !== 409) throw e;
        }
        parent=folder.id;
      }
      const response=await u.drive('upload/drive/v3/files?uploadType=resumable&fields=id,size,md5Checksum',{method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':file.mime,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify({id:file.id,name:file.path.split('/').pop(),parents:[parent],description:'Original photo for father’s birthday montage. Relative path: '+file.path})});
      const location=response.headers.get('location');
      if(!location || !location.startsWith('https://www.googleapis.com/upload/drive/')) u.fail(502,'Drive did not provide an upload session.');
      return res.json({session:u.seal({kind:'session',root,id:file.id,size:file.size,mime:file.mime,location})});
    }
    if(body.action === 'chunk' || body.action === 'status') {
      const session=u.unseal(body.session,'session');
      let bytes=Buffer.alloc(0),range=`bytes */${session.size}`;
      if(body.action==='chunk') {
        if(typeof body.data!=='string' || body.data.length>Math.ceil(u.LIMITS.chunkBytes/3)*4) u.fail(413,'Upload chunk is too large.');
        bytes=Buffer.from(body.data,'base64'); const offset=body.offset;
        if(!Number.isSafeInteger(offset) || offset<0 || offset%262144 || !bytes.length || bytes.length>u.LIMITS.chunkBytes || offset+bytes.length>session.size || (offset+bytes.length<session.size && bytes.length%262144)) u.fail(400,'Invalid upload chunk.');
        if(offset===0 && !u.signature(bytes,session.mime)) u.fail(415,'This file does not match its photo type.');
        range=`bytes ${offset}-${offset+bytes.length-1}/${session.size}`;
      }
      // The encrypted ticket is the only source of this URL. Never accept a client URL or Drive ID.
      const response=await fetch(session.location,{method:'PUT',redirect:'manual',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+await u.accessToken(),'Content-Type':session.mime,'Content-Length':String(bytes.length),'Content-Range':range},body:bytes});
      if(response.status===308) {
        const match=/^bytes=0-(\d+)$/.exec(response.headers.get('range')||'');
        const offset=match?Number(match[1])+1:0;
        if(offset>session.size) u.fail(502,'Drive returned an invalid upload position.');
        return res.json({done:false,offset});
      }
      if(response.ok) {
        const result=await response.json();
        if(result.id!==session.id || Number(result.size)!==session.size) u.fail(502,'Drive could not confirm the saved photo.');
        return res.json({done:true,offset:session.size});
      }
      u.fail(response.status===404||response.status===410?410:503,response.status===404||response.status===410?'This photo’s upload session expired. Please reselect your folder.':'Drive is temporarily unavailable. Please retry.');
    }
    u.fail(400,'Unknown upload action.');
  } catch(error) {
    return res.status(error.status || 503).json({error:error.status?error.message:'The connection was interrupted. Please retry shortly.'});
  }
};
