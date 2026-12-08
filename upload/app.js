'use strict';
const PhotoFiles = {
  supported(path) { return /\.(jpe?g|png|gif|webp|heic|heif|tiff?)$/i.test(path); },
  async walk(entry, prefix = '') {
    const path = prefix + entry.name;
    if (entry.isFile) return [{file:await new Promise((resolve,reject)=>entry.file(resolve,reject)),path}];
    if (!entry.isDirectory) return [];
    const reader=entry.createReader(); let result=[];
    while(true) {
      const entries=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
      if(!entries.length) break;
      for(const child of entries) {
        if(child.name.startsWith('.')) continue;
        result.push(...await PhotoFiles.walk(child,path+'/'));
        if(result.length>2000) throw Error('This folder has too many files. Please choose a smaller folder.');
      }
    }
    return result;
  }
};
if(typeof module !== 'undefined') module.exports=PhotoFiles;
if(typeof document !== 'undefined') (()=>{
  const $=id=>document.getElementById(id);
  let invite=new URLSearchParams(location.hash.slice(1)).get('key') || '';
  // Keep the fragment so reloading and sharing the address retain the upload capability.
  // Fragments never enter HTTP requests; no-referrer and CSP protect outbound navigation.
  let rows=[], busy=false, ready=false, planned=false;
  const limits={fileBytes:50*1024**2,files:500,batchBytes:2*1024**3,chunkBytes:1024**2};
  function notice(message,error=false) { $('notice').textContent=message; $('notice').classList.toggle('error',error); }
  function lock(value) { busy=value; $('choose').disabled=value||!ready; $('photos').disabled=value||!ready; $('send').disabled=value; $('retry').disabled=value; }
  async function api(action,data={}) {
    const response=await fetch('/api/photo-upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,invite,...data}),signal:AbortSignal.timeout(55000)});
    const result=await response.json().catch(()=>({error:'The connection was interrupted. Please try again.'}));
    if(!response.ok) { const e=Error(result.error); e.status=response.status; throw e; }
    return result;
  }
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function retryCall(fn) {
    for(let attempt=0;;attempt++) {
      try { return await fn(); } catch(e) {
        if(attempt>=3 || (e.status && e.status<500 && e.status!==429)) throw e;
        await wait(1000*2**attempt);
      }
    }
  }
  function base64(blob) { return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Could not read this photo.'));reader.readAsDataURL(blob);}); }
  function render() {
    const sent=rows.reduce((n,row)=>n+row.offset,0), total=rows.reduce((n,row)=>n+row.file.size,0), done=rows.filter(r=>r.done).length;
    $('progress').value=total?100*sent/total:0;
    $('counts').textContent=`${done} of ${rows.length} photos saved · ${Math.round(sent/1024**2)} of ${Math.ceil(total/1024**2)} MB`;
    for(const row of rows) row.el.textContent=`${row.path} — ${row.done?'Saved':row.error?'Needs retry: '+row.error:row.offset?Math.floor(row.offset/row.file.size*100)+'%':'Waiting'}`;
  }
  async function select(files) {
    if(busy||!ready) return;
    const accepted=[], skipped=[];
    for(const row of files) {
      if(row.path.split('/').some(p=>p.startsWith('.')) || !PhotoFiles.supported(row.path)) skipped.push(row.path+' (not a supported photo)');
      else if(row.file.size===0 || row.file.size>limits.fileBytes) skipped.push(row.path+' (empty or larger than 50 MB)');
      else accepted.push(row);
    }
    if(!accepted.length) return notice('No supported photos were found. Please choose another folder.',true);
    if(accepted.length>limits.files || accepted.reduce((n,r)=>n+r.file.size,0)>limits.batchBytes) return notice('Please select up to 500 photos / 2 GB at a time.',true);
    if(new Set(accepted.map(r=>r.path)).size!==accepted.length) return notice('Some photos have the same path. Please choose one folder at a time.',true);
    rows=accepted.map(r=>({...r,offset:0,done:false,session:null,error:null}));planned=false;
    $('files').replaceChildren();
    for(const row of rows) { row.el=document.createElement('li');$('files').append(row.el); }
    $('selection').textContent=`${rows.length} photos ready to send`;
    $('skipped').textContent=skipped.length?`${skipped.length} ${skipped.length===1?'file':'files'} skipped:\n${skipped.slice(0,15).join('\n')}${skipped.length>15?'\n… and '+(skipped.length-15)+' more':''}`:'';
    $('review').hidden=false;$('send').hidden=false;$('retry').hidden=true;
    notice('Your photos are ready. Select “Send photos” to upload them.');render();
  }
  async function send() {
    if(busy||!rows.length) return; lock(true);$('retry').hidden=true;
    try {
      if(!planned) {
        notice('Preparing your private photo collection…');
        const result=await api('plan',{files:rows.map(r=>({path:r.path,size:r.file.size}))});
        rows.forEach((r,i)=>r.ticket=result.tickets[i]);planned=true;
      }
      for(const row of rows) {
        if(row.done) continue;
        row.error=null;notice('Sending photos. You can leave this window open while we work.');
        try {
          if(!row.session) row.session=(await retryCall(async()=>api('start',{ticket:row.ticket,header:await base64(row.file.slice(0,64))}))).session;
          let status=await retryCall(()=>api('status',{session:row.session}));
          row.offset=status.offset;row.done=status.done;
          while(!row.done) {
            const offset=row.offset, data=await base64(row.file.slice(offset,offset+limits.chunkBytes));
            try { status=await api('chunk',{session:row.session,offset,data}); }
            catch(e) {
              if(e.status && e.status<500 && e.status!==429) throw e;
              // A lost response may have saved the chunk. Ask Drive before resending bytes.
              status=await retryCall(()=>api('status',{session:row.session}));
              if(status.offset===offset && !status.done) status=await retryCall(()=>api('chunk',{session:row.session,offset,data}));
            }
            if(!Number.isSafeInteger(status.offset)||status.offset<row.offset||status.offset>row.file.size||(!status.done&&status.offset===row.offset)) throw Error('The upload did not advance. Please retry.');
            row.offset=status.offset;row.done=status.done;render();
          }
        } catch(e) {row.error=e.message;}
        render();
      }
      const done=rows.filter(r=>r.done).length;
      if(done===rows.length) { $('selection').textContent=`${done} photos saved`; notice(`Thank you! All ${done} photos are saved for Dad’s birthday montage. You can close this page.`);$('send').hidden=true; }
      else {notice(`${done} of ${rows.length} photos saved. Retry the unfinished photos below. Saved photos will not be sent again.`,true);$('send').hidden=true;$('retry').hidden=false;}
    } catch(e) {notice(e.message,true);$('retry').hidden=false;}
    finally {lock(false);}
  }
  $('choose').onclick=()=>$('folderInput').click();$('photos').onclick=()=>$('fileInput').click();
  for(const id of ['folderInput','fileInput']) $(id).onchange=async event=>{
    await select(Array.from(event.target.files).map(file=>({file,path:file.webkitRelativePath||file.name})));event.target.value='';
  };
  $('send').onclick=send;$('retry').onclick=send;
  $('copyLink').onclick=async()=>{
    const link=location.origin+location.pathname+'#key='+encodeURIComponent(invite);
    try {
      await navigator.clipboard.writeText(link);
      $('shareStatus').textContent='Private upload link copied. You can send it to your family.';
    } catch {
      $('shareFallback').value=link;$('shareFallback').hidden=false;
      $('shareFallback').focus();$('shareFallback').select();
      $('shareStatus').textContent='Copy the complete private link from this box.';
    }
  };
  const drop=$('drop');
  drop.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!busy&&ready){e.preventDefault();$('folderInput').click();}};
  drop.ondragover=e=>{e.preventDefault();if(!busy&&ready)drop.classList.add('over');};drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=async event=>{
    event.preventDefault();drop.classList.remove('over');if(busy||!ready)return;
    // Capture entries synchronously: browsers clear DataTransfer when this handler yields.
    const entries=Array.from(event.dataTransfer.items||[]).filter(i=>i.kind==='file').map(i=>i.webkitGetAsEntry?.());
    const fallback=Array.from(event.dataTransfer.files||[]);
    lock(true);notice('Finding photos in your folder…');
    try {
      let files=[];
      if(entries.length&&entries.every(Boolean)) for(const entry of entries) files.push(...await PhotoFiles.walk(entry));
      else files=fallback.map(file=>({file,path:file.name}));
      lock(false);await select(files);
    }catch(e){lock(false);notice('Could not read the folder. '+e.message+' You can also use “Choose a folder”.',true);}
  };
  window.addEventListener('beforeunload',event=>{if(busy){event.preventDefault();event.returnValue='';}});
  (async()=>{
    if(!invite)return notice('This address is missing the private upload link. Please reopen the original link Joey sent you.',true);
    try {const result=await api('check');Object.assign(limits,result.limits);ready=true;lock(false);$('share').hidden=false;notice('Your private birthday collection is ready. Choose a photo folder to begin.');}
    catch(e){notice(e.message,true);}
  })();
})();
