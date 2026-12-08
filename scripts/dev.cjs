// Local development server. Never deploy this server or its test fixtures.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const handler=require('../api/photo-upload.js');
const root=path.resolve(__dirname,'..');
http.createServer(async(req,res)=>{
  res.status=code=>{res.statusCode=code;return res;};res.json=data=>res.end(JSON.stringify(data));
  if(req.url.split('?')[0]==='/api/photo-upload') {
    let bytes=0,parts=[];
    for await(const part of req){bytes+=part.length;if(bytes>2*1024**2){res.statusCode=413;res.end();return;}parts.push(part);}
    try{req.body=JSON.parse(Buffer.concat(parts).toString());}catch{req.body=null;}
    return handler(req,res);
  }
  const url=new URL(req.url,'http://localhost');
  let file=path.join(root,url.pathname);
  if(url.pathname==='/upload'||url.pathname.endsWith('/'))file=path.join(file,'index.html');
  if(!file.startsWith(root+'/')||!['.html','.js','.css'].includes(path.extname(file))||file.includes('/api/')||file.includes('/lib/')||file.includes('/test/')||file.includes('/scripts/')){res.statusCode=404;return res.end();}
  try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[path.extname(file)]);res.end(fs.readFileSync(file));}catch{res.statusCode=404;res.end();}
}).listen(Number(process.env.PORT)||4173,'127.0.0.1',()=>console.log('Photo upload preview: http://127.0.0.1:4173/upload'));
