// Pipe secrets through stdin, never command arguments or logs.
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const [file,target]=process.argv.slice(2);
if(!file||!['preview','production'].includes(target))throw Error('Usage: node scripts/set-vercel-env.cjs /private/drive.env.json preview|production');
const vars=JSON.parse(fs.readFileSync(file,'utf8'));
for(const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','DRIVE_FOLDER_ID','UPLOAD_KEY','UPLOAD_INVITE_HASH','UPLOAD_EXPIRES']){
  if(!vars[key])throw Error('Missing '+key);
  const result=spawnSync('vercel',['env','add',key,target,'--sensitive','--force'],{input:String(vars[key]),encoding:'utf8',stdio:['pipe','pipe','pipe']});
  if(result.status!==0)throw Error('Could not configure '+key+'; inspect Vercel settings without displaying secret values.');
  console.log('Configured '+key+' in '+target);
}
