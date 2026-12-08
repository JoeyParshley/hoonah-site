// Run locally with a Google OAuth Desktop client JSON. Never deploy credentials.
// Usage: node scripts/connect-drive.cjs /absolute/path/client.json /absolute/private/output-directory
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const [clientPath,destination]=process.argv.slice(2);
if(!clientPath||!destination||!path.isAbsolute(destination))throw Error('Provide a Desktop OAuth client JSON and absolute private output directory.');
const client=JSON.parse(fs.readFileSync(clientPath,'utf8')).installed;
if(!client?.client_id||!client?.client_secret)throw Error('Use an OAuth client of type Desktop app.');
fs.mkdirSync(destination,{recursive:true,mode:0o700});
const envPath=path.join(destination,'drive.env.json');
if(fs.existsSync(envPath))throw Error('Connection already exists here. Reuse it or choose a new directory.');
const verifier=randomBytes(32).toString('base64url'),state=randomBytes(32).toString('base64url');
const scope='https://www.googleapis.com/auth/drive.file';
let redirect,busy=false;
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,redirect);
  if(url.pathname!=='/oauth/callback'){res.writeHead(404).end();return;}
  const incoming=url.searchParams.get('state')||'';
  if(incoming.length!==state.length||!timingSafeEqual(Buffer.from(incoming),Buffer.from(state))){res.writeHead(403).end('Invalid authorization state.');return;}
  if(busy){res.writeHead(409).end('Authorization is already being handled.');return;}
  if(url.searchParams.has('error')){res.writeHead(400).end('Google authorization was not granted. Return to Codex.');return;}
  busy=true;
  try{
    const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(30000),body:new URLSearchParams({client_id:client.client_id,client_secret:client.client_secret,code:url.searchParams.get('code'),code_verifier:verifier,redirect_uri:redirect,grant_type:'authorization_code'})});
    if(!response.ok)throw Error('Google could not complete authorization.');
    const tokens=await response.json();
    if(!tokens.refresh_token || !tokens.scope?.split(' ').includes(scope))throw Error('Offline Drive file authorization was not granted.');
    const folderResponse=await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',{method:'POST',headers:{Authorization:'Bearer '+tokens.access_token,'Content-Type':'application/json'},body:JSON.stringify({name:"Dad’s Birthday Montage — Photo Intake",mimeType:'application/vnd.google-apps.folder',description:'Dedicated Hoonah photo upload intake for father’s birthday montage. Separate from sister’s birthday project.'})});
    if(!folderResponse.ok)throw Error('Could not create the dedicated intake. Check that Google Drive API is enabled.');
    const folder=await folderResponse.json();
    const invite=randomBytes(32).toString('base64url');
    const env={GOOGLE_CLIENT_ID:client.client_id,GOOGLE_CLIENT_SECRET:client.client_secret,GOOGLE_REFRESH_TOKEN:tokens.refresh_token,DRIVE_FOLDER_ID:folder.id,UPLOAD_KEY:randomBytes(32).toString('base64'),UPLOAD_INVITE_HASH:createHash('sha256').update(invite).digest('hex'),UPLOAD_EXPIRES:new Date(Date.now()+6*24*3600*1000).toISOString()};
    fs.writeFileSync(envPath,JSON.stringify(env,null,2),{mode:0o600,flag:'wx'});
    fs.writeFileSync(path.join(destination,'private-link.txt'),'https://hoonah.ai/upload#key='+invite+'\n',{mode:0o600,flag:'wx'});
    fs.writeFileSync(path.join(destination,'intake.json'),JSON.stringify(folder,null,2),{mode:0o600,flag:'wx'});
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end('Google Drive is connected. The dedicated birthday intake was created. Return to Codex to finish the deployment and sample upload test.');
    console.log('Connection saved privately. Dedicated intake:',folder.name,'ID:',folder.id);
    server.close();
  }catch(e){busy=false;res.writeHead(500).end(e.message+' Return to Codex.');console.error(e.message);}
});
server.listen(0,'127.0.0.1',()=>{
  redirect=`http://127.0.0.1:${server.address().port}/oauth/callback`;
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:client.client_id,redirect_uri:redirect,response_type:'code',scope,access_type:'offline',prompt:'consent',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
  console.log('Open this URL and approve only the app-specific Drive permission:\n'+url);
});
setTimeout(()=>{console.log('Authorization setup timed out. Restart it when ready.');server.close();},15*60*1000).unref();
