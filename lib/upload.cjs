const { createHash, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } = require('node:crypto');
const LIMITS = { fileBytes: 50 * 1024 * 1024, files: 500, batchBytes: 2 * 1024 ** 3, chunkBytes: 1024 * 1024 };
class UploadError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new UploadError(status, message); };
function configured() { return ['UPLOAD_KEY','UPLOAD_INVITE_HASH','UPLOAD_EXPIRES','DRIVE_FOLDER_ID','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN'].every(k => process.env[k]); }
function authorize(invite) {
  if (!configured()) fail(503, 'Photo uploads are not connected yet. Please ask Joey for an updated link.');
  const expected = process.env.UPLOAD_INVITE_HASH;
  const actual = createHash('sha256').update(typeof invite === 'string' ? invite : '').digest('hex');
  if (!/^[a-f0-9]{64}$/.test(expected) || !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) fail(403, 'This private upload link is not valid.');
  if (!Number.isFinite(Date.parse(process.env.UPLOAD_EXPIRES)) || Date.now() > Date.parse(process.env.UPLOAD_EXPIRES)) fail(403, 'This upload link has expired. Please ask Joey for a new one.');
}
function seal(data) {
  const iv = randomBytes(12), key = Buffer.from(process.env.UPLOAD_KEY, 'base64');
  if (key.length !== 32) fail(503, 'Upload configuration needs attention.');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ ...data, expires: Date.now() + 12*3600*1000 })), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
function unseal(token, kind) {
  try {
    if (typeof token !== 'string' || token.length > 400000) throw Error();
    const bytes = Buffer.from(token, 'base64url');
    const cipher = createDecipheriv('aes-256-gcm', Buffer.from(process.env.UPLOAD_KEY, 'base64'), bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(12,28));
    const result = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]));
    if (result.kind !== kind || Date.now() > result.expires || result.root !== process.env.DRIVE_FOLDER_ID) throw Error();
    return result;
  } catch { fail(403, 'This upload session has expired. Please select the folder again.'); }
}
function mimeFor(path) {
  const ext = path.split('.').pop().toLowerCase();
  return ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',tif:'image/tiff',tiff:'image/tiff',heic:'image/heic',heif:'image/heif'})[ext];
}
function validPath(path) {
  return typeof path === 'string' && path.length <= 700 && !/[\\\x00-\x1f\x7f]/.test(path) && path.split('/').length <= 16 && path.split('/').every(p=>p && p !== '.' && p !== '..' && p.length <= 200 && !p.startsWith('.'));
}
function manifest(files) {
  if (!Array.isArray(files) || !files.length || files.length > LIMITS.files) fail(400, 'Choose between 1 and 500 photos.');
  const seen = new Set(); let total = 0;
  const result = files.map(f => {
    if (!validPath(f.path) || !mimeFor(f.path) || !Number.isSafeInteger(f.size) || f.size <= 0 || f.size > LIMITS.fileBytes) fail(400, 'A photo has an unsupported name, type or size (maximum 50 MB).');
    if (seen.has(f.path)) fail(400, 'Two photos have the same relative path. Choose one folder at a time.');
    seen.add(f.path); total += f.size;
    return {path:f.path, size:f.size, mime:mimeFor(f.path)};
  });
  if (total > LIMITS.batchBytes) fail(400, 'Choose up to 2 GB of photos at a time.');
  const folders = new Set();
  for (const f of result) { const parts=f.path.split('/'); parts.pop(); while(parts.length) { folders.add(parts.join('/')); parts.pop(); } }
  if (folders.size > 200) fail(400, 'Choose a folder with no more than 200 subfolders.');
  for (const f of result) if (folders.has(f.path)) fail(400, 'A photo name conflicts with a folder name.');
  return result;
}
function signature(bytes, mime) {
  if (mime === 'image/jpeg') return bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if (mime === 'image/png') return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  if (mime === 'image/gif') return /GIF8[79]a/.test(bytes.subarray(0,6).toString('ascii'));
  if (mime === 'image/webp') return bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP';
  if (mime === 'image/tiff') return ['49492a00','4d4d002a'].includes(bytes.subarray(0,4).toString('hex'));
  if (mime === 'image/heic' || mime === 'image/heif') return bytes.subarray(4,8).toString()==='ftyp' && /heic|heix|hevc|hevx|mif1|msf1/.test(bytes.subarray(8,40).toString('ascii'));
  return false;
}
let cached;
async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const response = await fetch('https://oauth2.googleapis.com/token', {method:'POST',signal:AbortSignal.timeout(20000),body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:process.env.GOOGLE_REFRESH_TOKEN,grant_type:'refresh_token'})});
  if (!response.ok) fail(503, 'The Drive connection needs attention. Please contact Joey.');
  const data=await response.json(); cached={token:data.access_token,until:Date.now()+(data.expires_in-120)*1000}; return cached.token;
}
async function drive(path, options={}) {
  const token=await accessToken();
  const response=await fetch('https://www.googleapis.com/'+path,{...options,signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+token,...options.headers}});
  if (!response.ok) fail(response.status===409 ? 409 : response.status===429 || response.status>=500 ? 503 : 502, 'Drive could not accept this upload. Please retry shortly.');
  return response;
}
async function createFolder(name,parent,id) {
  const response=await drive('drive/v3/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(id?{id}:{}),name,mimeType:'application/vnd.google-apps.folder',parents:[parent]})});
  return (await response.json()).id;
}
module.exports={LIMITS,UploadError,fail,configured,authorize,seal,unseal,mimeFor,validPath,manifest,signature,drive,createFolder,accessToken};
