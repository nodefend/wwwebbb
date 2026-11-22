'use strict';
(() => {
  const app = document.getElementById('notesApp');
  if (!app) return;
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const lockSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
  const pinSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 7 4 4v2H6v-2l4-4-1-7ZM12 16v6"/></svg>'; 
  const uid = app.dataset.userId;
  const view = app.dataset.view;
  sessionStorage.setItem('nep_user', uid);
  localStorage.setItem('nep_last_user', uid);
  const state = {notes:[],labels:[],selectedLabels:[],note:null,dirty:false,savePromise:null,timer:null,changes:0, socket:null, listing:0, currentDialog:null, reconnect:null, socketAttempt:0};
  let toastTimer;
  let cacheRevision=0;
  let editorOpener=null;
  let dialogOpener=null;
  const showToast = (message) => {
    const node=$('toast'); node.textContent=message; node.classList.add('show');
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>node.classList.remove('show'),3600);
  };
  const request = async (action, payload={}, method='POST') => {
    let url='/api/notes.php'; const options={method,credentials:'same-origin'};
    if (method==='GET') {url += '?' + new URLSearchParams({...payload,action});}
    else {
      const fd = payload instanceof FormData ? payload : new FormData();
      if (!(payload instanceof FormData)) Object.entries(payload).forEach(([key,val])=>fd.append(key,String(val)));
      fd.append('action',action); fd.append('csrf',csrf); options.body=fd;
    }
    let response;
    try {response=await fetch(url,options);} catch (err) {throw new Error('You seem to be offline. Check your connection.');}
    let json; try{json=await response.json();}catch(_){throw new Error('Something went wrong. Please reload the page.');}
    if(!response.ok){const error=new Error(json.error || 'Request failed.');error.status=response.status;error.details=json;throw error;}
    return json;
  };
  const formatDate = (date) => date ? new Date(date.replace(' ','T')+'Z').toLocaleDateString(undefined,{month:'short',day:'numeric'}) : '';
  const sharedDate = (date) => date ? new Date(date.replace(' ','T')+'Z').toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : '';
  const setSave = (text,mode='') => { $('saveIndicator').textContent=text; $('saveIndicator').dataset.status=mode; };
  function mergeText(base,local,remote){
    if(local===remote)return local;
    if(local===base)return remote;
    if(remote===base)return local;
    const change=(from,to)=>{
      let start=0,end=0;
      while(start<from.length&&start<to.length&&from[start]===to[start])start++;
      while(end<from.length-start&&end<to.length-start&&from[from.length-1-end]===to[to.length-1-end])end++;
      return {start,end:from.length-end,value:to.slice(start,to.length-end)};
    };
    const a=change(base,local),b=change(base,remote);
    const distinct=a.end<=b.start||b.end<=a.start;
    if(!distinct || (a.start===b.start && a.end===b.end))return null;
    const segments=[a,b].sort((x,y)=>y.start-x.start);
    return segments.reduce((text,edit)=>text.slice(0,edit.start)+edit.value+text.slice(edit.end),base);
  }


  async function loadLabels(){
    if(view==='shared')return;
    try{
      const result=await request('labels',{},'GET'); state.labels=result.labels;
      state.selectedLabels=state.selectedLabels.filter(id=>state.labels.some(label=>String(label.id)===id));
      updateLabelFilter();
    }catch(e){showToast(e.message);}
  }
  function updateLabelFilter(){
    $('labelFilter').textContent=state.selectedLabels.length
      ? `Labels (${state.selectedLabels.length})` : 'All labels';
  }
  $('labelFilter')?.addEventListener('click',()=>{
    const options=state.labels.map(label=>
      `<label class="checkline"><input type="checkbox" name="label" value="${label.id}" ${state.selectedLabels.includes(String(label.id))?'checked':''}><span>${esc(label.name)}</span></label>`
    ).join('');
    openDialog('Filter by labels',dialogForm(
      '<p>Show notes with all selected labels. Clear the selection to show all notes.</p>'+
      (options||'<p>No labels yet.</p>'), 'Apply filters'
    ),form=>{
      state.selectedLabels=new FormData(form).getAll('label');
      updateLabelFilter();
      closeDialog();
      loadNotes();
    });
  });
  let loadTimer=0;
  async function loadNotes(){
    const seq=++state.listing;
    const revision=cacheRevision;
    const q=$('searchNotes').value.trim();
    const labels=state.selectedLabels.join(',');
    try{
      const data=await request('list',{view,q,labels},'GET');
      if(seq!==state.listing)return;
      state.notes=data.notes;
      renderNotes();
      $('offlineMessage').hidden=true;
      if(!q&&!labels&&window.OfflineNotes&&revision===cacheRevision){
        OfflineNotes.put(uid+':'+view,data.notes).catch(()=>{});
      }
    }catch(e){
      if(seq!==state.listing)return;
      if(e.status===401){
        if(localStorage.getItem('nep_last_user')===uid)localStorage.removeItem('nep_last_user');
        location.assign('/login.php');
        return;
      }
      $('offlineMessage').hidden=navigator.onLine;
      if(window.OfflineNotes){
        try{
          const cached=await OfflineNotes.withDrafts(uid,view);
          if(seq!==state.listing)return;
          const query=q.toLowerCase();
          state.notes=cached.filter(note=>
            state.selectedLabels.every(id=>note.labels.some(label=>String(label.id)===id)) &&
            [note.title,note.content].some(text=>String(text??'').toLowerCase().includes(query))
          );
          renderNotes();
        }
        catch(_){showToast(e.message);}
      } else showToast(e.message);
    }
  }
  function renderNotes(){
    const node=$('notesSection'); const empty=$('emptyNotes');
    node.className='notes-grid' + (sessionStorage.getItem('nep_mode')==='list' ? ' list-mode' : '');
    node.replaceChildren();
    empty.hidden=state.notes.length>0;
    state.notes.forEach(note=>{
      const article=document.createElement('article');
      article.className='note-card note-'+note.color+(note.locked&&!note.unlocked?' locked-card':'');
      article.dataset.noteId=note.id;
      article.setAttribute('tabindex','0'); article.setAttribute('role','button');
      article.setAttribute('aria-label','Open '+note.title);
      const labelHtml=note.labels.map(l=>`<span class="note-label">${esc(l.name)}</span>`).join('');
      const date=view==='shared'?`Shared ${sharedDate(note.shared_at)}`:formatDate(note.updated_at);
      article.innerHTML=`<div class="card-top"><span class="card-date">${esc(date)}</span><div class="card-indicators">${note.pinned?'<span title="Pinned">'+pinSvg+'</span>':''}${note.locked?'<span title="Locked">'+lockSvg+'</span>':''}${note.share_count>0||view==='shared'?'<span title="Shared">↗</span>':''}</div></div>
        <h3>${esc(note.title || 'Untitled')}</h3><p class="card-preview">${esc(note.locked&&!note.unlocked?'This note is protected.':note.content)}</p>
        ${note.image_count?`<div class="image-badge">▧ ${note.image_count} image${note.image_count>1?'s':''}</div>`:''}
        ${labelHtml?`<div class="card-labels">${labelHtml}</div>`:''}
        <div class="card-bottom">${view==='shared'?`<span>From ${esc(note.owner_name)}</span><span>${note.permission==='edit'?'Can edit':'View only'}</span>`:`<span>${note.labels.length?esc(note.labels.map(l=>l.name).join(' · ')):'Note'}</span>`}<span>Open →</span></div>`;
      article.addEventListener('click',()=>openNote(note.id,article));
      article.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openNote(note.id,article);}});
      node.append(article);
    });
  }
  function setMode(mode){
    sessionStorage.setItem('nep_mode',mode);
    $('gridBtn').classList.toggle('active',mode==='grid');
    $('listBtn').classList.toggle('active',mode==='list');
    $('gridBtn').setAttribute('aria-pressed',String(mode==='grid'));
    $('listBtn').setAttribute('aria-pressed',String(mode==='list'));
    renderNotes();
  }
  $('gridBtn').addEventListener('click',()=>setMode('grid'));
  $('listBtn').addEventListener('click',()=>setMode('list'));
  setMode(sessionStorage.getItem('nep_mode')==='list'?'list':'grid');
  $('searchNotes').addEventListener('input',()=>{clearTimeout(loadTimer);loadTimer=setTimeout(loadNotes,280);});

  function displayEditor(note, opener){
    editorOpener=opener;
    state.note=note; state.dirty=false; state.changes=0;
    $('editorTitle').value=note.title||''; $('editorContent').value=note.content||'';
    $('editorTitle').readOnly=note.permission==='view'; $('editorContent').readOnly=note.permission==='view';
    $('editorTitle').classList.toggle('read-only',note.permission==='view');
    $('editorContent').classList.toggle('read-only',note.permission==='view');
    $('editorImages').replaceChildren();
    (note.images||[]).forEach(addImage);
    $('noteUpdated').textContent=note.id?'Updated '+formatDate(note.updated_at):'New note';
    $('editorHeading').textContent=note.permission==='view'?'VIEW ONLY':'YOUR NOTE';
    $('imageInput').parentElement.hidden=note.permission==='view';
    ['pinEditor','labelEditor','lockEditor','shareEditor','deleteEditor'].forEach(id=>{
      $(id).hidden=note.permission!=='owner';
    });
    if(note.id) setSave('All changes saved','saved'); else setSave('Write to save','');
    $('editorModal').hidden=false;
    document.body.classList.add('modal-open');
    (note.permission==='view'?$('closeEditor'):$('editorTitle')).focus();
    if(note.id) connectRealtime(note.id);
  }
  const blankNote = () => ({id:null,title:'',content:'',color:'paper-ivory',permission:'owner',version:0,images:[],locked:false,pinned:false,labels:[],shares:[]});
  function createNote(event){if(!navigator.onLine){showToast('Connect to the internet to write a new note.');return;}displayEditor(blankNote(),event.currentTarget);}
  $('newNoteBtn')?.addEventListener('click',createNote);
  $('emptyNewBtn')?.addEventListener('click',createNote);
  async function openNote(id, opener){
    if(!navigator.onLine){
      const cached=state.notes.find(n=>Number(n.id)===Number(id));
      if(!cached||cached.locked){showToast('This note is not available offline.');return;}
      displayEditor({...cached,images:[],shares:[]},opener);
      setSave(cached.pendingSync?'Saved on this device · waiting for connection':cached.permission==='view'?'Offline · view only':'Offline · changes stay on this device','saving');
      return;
    }
    try{
      const data=await request('read',{id},'GET'); displayEditor(data.note,opener);
    }catch(error){
      if(error.status===423) unlockNote(id,opener); else showToast(error.message);
    }
  }
  function editChanged(){
    if(!state.note||state.note.permission==='view')return;
    state.changes++;state.dirty=true;setSave('Writing...','saving');
    clearTimeout(state.timer);state.timer=setTimeout(saveNow,550);
  }
  $('editorTitle').addEventListener('input',editChanged);
  $('editorContent').addEventListener('input',editChanged);
  window.addEventListener('beforeunload',event=>{
    if(!state.note||!state.dirty)return;
    event.preventDefault();
    event.returnValue='';
  });
  function saveNow(){
    if(state.savePromise)return state.savePromise;
    if(!state.note||!state.dirty)return;
    const note=state.note;
    const currentChanges=state.changes;
    state.savePromise=saveChanges(note,currentChanges).finally(()=>{
      state.savePromise=null;
      if(state.note===note&&state.dirty&&currentChanges!==state.changes){
        clearTimeout(state.timer);
        state.timer=setTimeout(saveNow,650);
      }
    });
    return state.savePromise;
  }
  async function saveChanges(note,currentChanges){
    const payload={title:$('editorTitle').value,content:$('editorContent').value};
    try{
      if(!navigator.onLine){
        if(!note.id||note.locked||!window.OfflineNotes){
          setSave('Connect to save this note','error');
          return;
        }
        const draft={id:note.id,version:note.version,baseTitle:note.title,baseContent:note.content,...payload};
        await OfflineNotes.saveDraft(uid,draft);
        note.title=draft.title;note.content=draft.content;note.pendingSync=true;
        if(state.note===note&&currentChanges===state.changes){
          state.dirty=false;
          setSave('Saved on this device · waiting for connection','saving');
        }
        state.notes=state.notes.map(n=>n.id===draft.id?{...n,title:draft.title,content:draft.content,pendingSync:true}:n);
        renderNotes();
        showToast('Changes saved locally. They will sync when you reconnect.');
        return;
      }
      if(draftSync)await draftSync;
      if(state.note!==note)return;
      if(note.pendingSync){
        setSave('Offline draft needs attention','error');
        showToast('Your offline draft could not sync. Keep a copy before refreshing.');
        return;
      }
      if(!note.id){
        if(!payload.title.trim()&&!payload.content.trim()){state.dirty=false;setSave('Ready');return;}
        const data=await request('create',payload);
        note.id=data.id;note.version=data.version;
        $('noteUpdated').textContent='New note';
        connectRealtime(data.id);
      }else{
        try{
          const data=await request('save',{...payload,id:note.id,version:note.version});
          note.version=data.version;
        }catch(error){
          if(error.status!==409)throw error;
          const latest=(await request('read',{id:note.id},'GET')).note;
          const mergedTitle=mergeText(note.title,payload.title,latest.title);
          const mergedContent=mergeText(note.content,payload.content,latest.content);
          if(mergedTitle===null||mergedContent===null)throw error;
          const merged=await request('save',{id:note.id,version:latest.version,title:mergedTitle,content:mergedContent});
          note.version=merged.version;
          payload.title=mergedTitle;payload.content=mergedContent;
          if(currentChanges===state.changes){
            $('editorTitle').value=mergedTitle;
            $('editorContent').value=mergedContent;
          }
          showToast('Changes from both editors were merged.');
        }
      }
      note.title=payload.title;note.content=payload.content;
      if(state.note===note&&currentChanges===state.changes){state.dirty=false;setSave('All changes saved','saved');}
      await loadNotes();
    }catch(e){
      if(e.status===409)setSave('Conflict — copy your changes','error');
      else setSave('Not saved. Please retry','error');
      showToast(e.message);
    }
  }
  async function finishSaving(note){
    clearTimeout(state.timer);
    await state.savePromise;
    if(state.note!==note)return false;
    if(state.dirty)await saveNow();
    if(state.note!==note)return false;
    if(state.dirty){showToast('Changes were not saved. Copy your text or try again.');return false;}
    return true;
  }
  async function closeEditor(){
    if(!state.note||!await finishSaving(state.note))return;
    disconnectRealtime();
    $('editorModal').hidden=true;
    document.body.classList.remove('modal-open');
    restoreEditorFocus(state.note.id);
    state.note=null;
  }
  $('closeEditor').addEventListener('click',closeEditor);
  $('editorModal').addEventListener('click',e=>{if(e.target===$('editorModal'))closeEditor();});

  const modal=$('dialogModal');
  const editor=$('editorModal');
  const focusable='button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';
  function restoreEditorFocus(id){
    const opener=editorOpener?.isConnected?editorOpener:document.querySelector(`[data-note-id="${id}"]`);
    (opener||$('newNoteBtn')||$('searchNotes')).focus();
    editorOpener=null;
  }
  function openDialog(title,html,callback){
    if(modal.hidden)dialogOpener=document.activeElement;
    state.currentDialog=callback;
    $('dialogTitle').textContent=title; $('dialogBody').innerHTML=html;
    modal.hidden=false;
    editor.inert=true;
    document.body.classList.add('modal-open');
    (modal.querySelector('[autofocus]')||$('closeDialog')).focus();
  }
  function closeDialog(){
    if(modal.hidden)return;
    modal.hidden=true;
    state.currentDialog=null;
    editor.inert=false;
    if(editor.hidden)document.body.classList.remove('modal-open');
    if(dialogOpener?.isConnected&&dialogOpener.getClientRects().length)dialogOpener.focus();
    else if(!editor.hidden)$('closeEditor').focus();
    else $('searchNotes').focus();
    dialogOpener=null;
  }
  $('closeDialog').addEventListener('click',closeDialog);
  modal.addEventListener('click',e=>{if(e.target===modal)closeDialog();});
  $('dialogBody').addEventListener('submit',async e=>{
    e.preventDefault(); if(state.currentDialog)await state.currentDialog(e.target);
  });
  document.addEventListener('keydown',e=>{
    const active=!modal.hidden?modal:!editor.hidden?editor:null;
    if(!active)return;
    if(e.key==='Escape'){
      e.preventDefault();
      if(active===modal)closeDialog(); else closeEditor();
    }
    if(e.key!=='Tab')return;
    const items=[...active.querySelectorAll(focusable)].filter(el=>el.getClientRects().length);
    const index=items.indexOf(document.activeElement);
    if(index===-1||(e.shiftKey?index===0:index===items.length-1)){
      e.preventDefault();
      (e.shiftKey?items.at(-1):items[0])?.focus();
    }
  });
  function dialogForm(inner,label='Confirm'){
    return `<form class="form-stack dialog-form">${inner}<div class="dialog-buttons"><button type="button" class="btn btn-soft" id="cancelDialog">Cancel</button><button class="btn btn-primary" type="submit">${label}</button></div></form>`;
  }
  $('dialogBody').addEventListener('click',e=>{if(e.target.id==='cancelDialog')closeDialog();});
  function field(form,name){return form.elements.namedItem(name)?.value||'';}
  function ensureNote(){if(!state.note?.id){showToast('Write a title or some content first.');return false;}return true;}

  function unlockNote(id,opener){
    openDialog('Unlock note',dialogForm('<p>This note is password protected. Enter its password to continue.</p><label>Note password<input name="password" type="password" required autofocus></label>','Unlock'), async form=>{
      try{await request('unlock',{id,password:field(form,'password')});closeDialog();await loadNotes();await openNote(id,opener);}
      catch(e){showToast(e.message);}
    });
  }
  $('pinEditor').addEventListener('click',async event=>{
    if(!ensureNote())return;
    const note=state.note;
    const button=event.currentTarget;
    button.disabled=true;
    try{
      const result=await request('pin',{id:note.id,pinned:note.pinned?'0':'1'});
      note.pinned=result.pinned;
      showToast(note.pinned?'Note pinned.':'Note unpinned.');
      await loadNotes();
    }catch(e){showToast(e.message);}
    finally{button.disabled=false;}
  });
  $('deleteEditor').addEventListener('click',()=>{
    if(!ensureNote())return;
    const id=state.note.id;
    openDialog('Delete this note?',dialogForm('<p>This action cannot be undone. Are you sure you want to delete this note?</p>','Delete note'),async()=>{
      try{
        await request('delete',{id});
        closeDialog();
        const removed=await invalidateNote(id);
        showToast(removed?'Note deleted.':'Note deleted. The offline copy could not be removed.');
      }catch(e){showToast(e.message);}
    });
  });
  $('imageInput').addEventListener('change',async e=>{
    const files=[...e.target.files];
    e.target.value='';
    if(!files.length||!ensureNote())return;
    const maxImages=Number(app.dataset.maxImages);
    const maxFileBytes=Number(app.dataset.maxImageBytes);
    const maxBatchBytes=Number(app.dataset.maxImageBatchBytes);
    const formatMB=bytes=>Math.floor(bytes/1024**2*10)/10+' MB';
    if(files.length>maxImages){showToast(`Select up to ${maxImages} images at a time.`);return;}
    const oversized=files.find(file=>file.size>maxFileBytes);
    if(oversized){showToast(`${oversized.name} exceeds the ${formatMB(maxFileBytes)} per-image limit.`);return;}
    if(files.reduce((total,file)=>total+file.size,0)>maxBatchBytes){
      showToast(`The selected images exceed ${formatMB(maxBatchBytes)} together. Split them into smaller batches.`);
      return;
    }
    const note=state.note;
    const form=new FormData();
    form.append('id',note.id);
    files.forEach(file=>form.append('images[]',file));
    try{
      const result=await request('images_upload',form);
      const data=await request('read',{id:note.id},'GET');
      if(state.note===note){
        note.images=data.note.images;
        $('editorImages').replaceChildren();
        note.images.forEach(addImage);
      }
      await loadNotes();
      const count=`Attached ${result.ids.length} of ${files.length} images.`;
      showToast([count,...result.rejected.map(file=>`${file.name}: ${file.reason}`)].join(' '));
    }catch(error){
      const rejected=error.details?.rejected||[];
      showToast([error.message,...rejected.map(file=>`${file.name}: ${file.reason}`)].join(' '));
    }
  });
  function addImage(img){
    const wrap=document.createElement('div');wrap.className='image-thumb';
    const picture=document.createElement('img');picture.src=img.url;picture.alt='Attached photo';picture.loading='lazy';wrap.append(picture);
    if(state.note?.permission!=='view'){
      const del=document.createElement('button');del.className='image-remove';del.title='Remove image';del.textContent='×';
      del.addEventListener('click',async()=>{if(!confirm('Remove this image?'))return;try{await request('image_delete',{image_id:img.id});wrap.remove();showToast('Image removed.');loadNotes();}catch(e){showToast(e.message);}});
      wrap.append(del);
    }
    $('editorImages').append(wrap);
  }

  async function showLabels(){
    const labels=state.labels;
    const html=`<div class="label-manager">${labels.length?labels.map(l=>`<div class="manage-label-row"><span># ${esc(l.name)}</span><div><button type="button" data-rename="${l.id}" title="Rename">Rename</button><button type="button" data-del="${l.id}" title="Delete">×</button></div></div>`).join(''):'<p>No labels yet.</p>'}</div>`;
    openDialog('Manage labels',dialogForm(html+'<label>New label<input name="name" maxlength="70" required placeholder="e.g. School, Work, Ideas"></label>','Add label'),async form=>{
      try{await request('label_create',{name:field(form,'name')});closeDialog();await loadLabels();loadNotes();showLabels();}catch(e){showToast(e.message);}
    });
  }
  $('manageLabels')?.addEventListener('click',showLabels);
  $('dialogBody').addEventListener('click',async e=>{
    const rename=e.target.dataset.rename;const del=e.target.dataset.del;
    if(rename){
      const label=state.labels.find(l=>String(l.id)===rename);
      const newName=prompt('New label name:',label?.name||'');
      if(newName===null)return;
      try{await request('label_rename',{label_id:rename,name:newName});await loadLabels();loadNotes();showLabels();}catch(err){showToast(err.message);}
    }
    if(del){
      if(!confirm('Delete this label? Your notes will remain.'))return;
      try{await request('label_delete',{label_id:del});await loadLabels();loadNotes();showLabels();}catch(err){showToast(err.message);}
    }
  });
  $('labelEditor').addEventListener('click',async()=>{
    if(!ensureNote())return;
    try{
      const data=await request('read',{id:state.note.id},'GET');
      const attached=new Set(data.note.labels.map(l=>String(l.id)));
      openDialog('Labels for this note',`<div class="form-stack">${state.labels.length?state.labels.map(l=>`<label class="checkline"><input type="checkbox" data-tag="${l.id}" ${attached.has(String(l.id))?'checked':''}><span>${esc(l.name)}</span></label>`).join(''):'<p>No labels yet. Use “Manage labels” to create one.</p>'}<button type="button" class="btn btn-soft" id="closeTagDialog">Done</button></div>`);
    }catch(e){showToast(e.message);}
  });
  $('dialogBody').addEventListener('change',async e=>{
    if(!e.target.dataset.tag||!state.note)return;
    try{await request('label_attach',{id:state.note.id,label_id:e.target.dataset.tag,attach:e.target.checked?'1':'0'});loadNotes();}
    catch(err){showToast(err.message);e.target.checked=!e.target.checked;}
  });
  $('dialogBody').addEventListener('click',e=>{if(e.target.id==='closeTagDialog')closeDialog();});

  $('lockEditor').addEventListener('click',()=>{
    if(!ensureNote())return;
    const locked=state.note.locked;
    const optionHtml=locked?'<label>Action<select name="mode"><option value="change">Change password</option><option value="disable">Turn off lock</option></select></label><label>Current password<input name="old_password" type="password" required></label>':'<input type="hidden" name="mode" value="enable">';
    const fields='<div id="newLockFields"><label>New password<input type="password" name="password" minlength="8" maxlength="72" aria-describedby="lockPasswordError"></label><label>Confirm password<input type="password" name="confirm" minlength="8" maxlength="72" aria-describedby="lockPasswordError"></label></div>';
    const errorBox='<div id="lockPasswordError" class="form-alert lock-password-error" role="alert" hidden></div>';
    function setLockError(message=''){
      feedback.hidden=!message;
      feedback.textContent=message;
    }
    openDialog(locked?'Note password settings':'Lock this note',dialogForm('<p>Each note has its own password. A locked note needs a password before it can be opened, edited, or deleted.</p>'+optionHtml+fields+errorBox,'Apply'),async form=>{
      const note=state.note;
      const submit=form.querySelector('[type="submit"]');
      if(!note||submit.disabled)return;
      setLockError();
      if(!navigator.onLine){setLockError('Connect to change note password settings.');return;}
      const payload={id:note.id,mode:field(form,'mode'),old_password:field(form,'old_password'),password:field(form,'password'),confirm:field(form,'confirm')};
      submit.disabled=true;
      try{
        if(!await finishSaving(note)||modal.hidden||!form.isConnected)return;
        await request('lock',payload);
        closeDialog();
        const removed=await invalidateNote(note.id);
        showToast(removed?'Password settings updated.':'Password settings updated. The offline copy could not be removed.');
      }catch(e){
        if(!modal.hidden&&form.isConnected)setLockError(e.message);
      }
      finally{submit.disabled=false;}
    });
    const form=$('dialogBody').querySelector('form');
    const feedback=form.querySelector('#lockPasswordError');
    form.addEventListener('input',()=>setLockError());
    form.elements.mode.addEventListener('change',event=>{
      form.querySelector('#newLockFields').hidden=event.target.value==='disable';
      setLockError();
    });
  });

  async function showShares(){
    if(!ensureNote())return;
    const note=state.note;
    try{
      const data=await request('share_list',{id:note.id},'GET');
      if(state.note!==note)return;
      const rows=data.shares.map(s=>`<div class="manage-share-row"><div><strong>${esc(s.display_name)}</strong><small>${esc(s.email)} · ${esc(formatDate(s.created_at))}</small></div><div><select data-share-permission="${s.id}"><option value="view" ${s.permission==='view'?'selected':''}>Can view</option><option value="edit" ${s.permission==='edit'?'selected':''}>Can edit</option></select><button type="button" data-share-revoke="${s.id}" title="Remove access">×</button></div></div>`).join('');
      openDialog('Share this note',dialogForm(`<p>Only registered users can open shared notes. You can change or remove access anytime.</p><div class="share-rows">${rows||'<p>Not shared with anyone yet.</p>'}</div><label>Email addresses<input type="email" name="emails" multiple required><small>Separate multiple addresses with commas.</small></label><label>Permission<select name="permission"><option value="view">Can view</option><option value="edit">Can edit</option></select></label>`,'Share note'),async form=>{
        const submit=form.querySelector('[type="submit"]');
        if(state.note!==note||submit.disabled)return;
        submit.disabled=true;
        try{
          const result=await request('share_add',{id:note.id,emails:field(form,'emails'),permission:field(form,'permission')});
          await loadNotes();
          if(!modal.hidden&&form.isConnected)await showShares();
          showToast(`Shared with ${result.count} ${result.count===1?'person':'people'}.`);
        }catch(e){showToast(e.message);}
        finally{submit.disabled=false;}
      });
    }catch(e){showToast(e.message);}
  }
  $('shareEditor').addEventListener('click',showShares);
  $('dialogBody').addEventListener('change',async e=>{
    const id=e.target.dataset.sharePermission;
    if(!id||!state.note)return;
    try{await request('share_update',{id:state.note.id,share_id:id,permission:e.target.value});showToast('Permission updated.');}
    catch(err){showToast(err.message);showShares();}
  });
  $('dialogBody').addEventListener('click',async e=>{
    const id=e.target.dataset.shareRevoke;
    if(!id||!state.note)return;
    if(!confirm('Remove access for this user?'))return;
    try{await request('share_revoke',{id:state.note.id,share_id:id});await loadNotes();showShares();showToast('Access removed.');}
    catch(err){showToast(err.message);}
  });

  async function notificationCheck(){
    try{
      const data=await request('notifications',{},'GET');
      if(!data.notifications.length)return;
      const holder=$('notifications');
      const sharedLink=view==='shared'?'':'<a class="text-button" href="/?view=shared">Open shared notes</a>';
      holder.hidden=false;holder.innerHTML=`<span aria-hidden="true">●</span><span>${esc(data.notifications[0].message)} ${data.notifications.length>1?'('+data.notifications.length+' notifications)':''}</span>${sharedLink}<button type="button" id="markNotifications">Got it</button>`;
      $('markNotifications').addEventListener('click',async()=>{await request('notifications_read');holder.hidden=true;});
    }catch(_){}
  }
  function disconnectRealtime(){
    clearTimeout(state.reconnect);
    ++state.socketAttempt;
    const socket=state.socket;
    state.socket=null;
    socket?.close();
  }
  async function invalidateNote(id,reload=true){
    ++state.listing;
    ++cacheRevision;
    if(state.note?.id===id){
      clearTimeout(state.timer);
      disconnectRealtime();
      state.note=null;
      state.dirty=false;
      $('editorModal').hidden=true;
      $('editorTitle').value='';
      $('editorContent').value='';
      $('editorImages').replaceChildren();
      closeDialog();
      document.body.classList.remove('modal-open');
      restoreEditorFocus(id);
    }
    let removed=true;
    try{await window.OfflineNotes?.removeNote(uid,id);}
    catch(_){removed=false;}
    if(reload)await loadNotes();
    return removed;
  }
  const accessChanged=error=>[401,403,404,423].includes(error.status);
  async function connectRealtime(noteId,refresh=false){
    disconnectRealtime();
    if(!navigator.onLine||state.note?.id!==noteId)return;
    const attempt=state.socketAttempt;
    const current=()=>state.socketAttempt===attempt&&state.note?.id===noteId;
    const retry=()=>{
      if(current()&&navigator.onLine)state.reconnect=setTimeout(()=>connectRealtime(noteId,true),3000);
    };
    try{
      if(refresh){
        const {note}=await request('read',{id:noteId},'GET');
        if(!current())return;
        if(note.permission!==state.note.permission){
          await invalidateNote(noteId);
          showToast('Access to this note has changed. Please reopen it.');
          return;
        }
        if(!state.dirty&&!state.note.pendingSync)displayRefreshed(note);
      }
      const data=await request('ws_token',{id:noteId},'GET');
      if(!data.enabled||!current())return;
      const ws=new WebSocket(data.url+'?token='+encodeURIComponent(data.token));state.socket=ws;
      ws.onclose=()=>{if(state.socket!==ws)return;state.socket=null;retry();};
      ws.onmessage=async e=>{
        if(state.socket!==ws||!current())return;
        let event;try{event=JSON.parse(e.data);}catch(_){return;}
        if(event.note_id!==noteId)return;
        if(event.type==='note_updated'&&event.by!==Number(uid)){
          if(state.dirty||state.note.pendingSync){setSave('Someone else edited this note','error');showToast('A collaborator changed this note. Keep your draft safe before reloading.');}
          else if(state.note?.id===noteId){
            try{
              const res=await request('read',{id:noteId},'GET');
              if(current()&&!state.dirty&&!state.note.pendingSync&&res.note.version>=state.note.version)displayRefreshed(res.note);
            }catch(error){
              if(current()&&accessChanged(error))await invalidateNote(noteId);
            }
          }
        }else if(event.type==='note_deleted'||event.type==='note_access_changed'||event.type==='revoke_user'){
          if(event.type==='revoke_user' && Number(event.user_id)!==Number(uid))return;
          await invalidateNote(noteId);
          showToast('Access to this note has changed. Please reopen it.');
        }
      };
    }catch(error){
      if(!current())return;
      if(accessChanged(error)){
        await invalidateNote(noteId);
        showToast('Access to this note has changed. Please reopen it.');
      }else retry();
    }
  }
  function displayRefreshed(note){
    state.note=note;$('editorTitle').value=note.title;$('editorContent').value=note.content;
    setSave('Updated by collaborator','saved');loadNotes();
  }
  let draftSync=null;
  function syncDrafts(){
    if(!window.OfflineNotes||!navigator.onLine)return;
    if(!draftSync)draftSync=sendDrafts().finally(()=>{draftSync=null;});
    return draftSync;
  }
  async function sendDrafts(){
    const drafts=await OfflineNotes.drafts(uid);
    if(!drafts.length)return;
    let success=0;
    for(const draft of drafts){
      try{
        let title=draft.title,content=draft.content,version=draft.version;
        let saved;
        try{
          saved=await request('save',{id:draft.id,version,title,content});
        }catch(error){
          if(error.status!==409)throw error;
          const latest=(await request('read',{id:draft.id},'GET')).note;
          title=mergeText(draft.baseTitle,draft.title,latest.title);
          content=mergeText(draft.baseContent,draft.content,latest.content);
          if(title===null||content===null)throw error;
          saved=await request('save',{id:draft.id,version:latest.version,title,content});
        }
        const removed=await OfflineNotes.completeDraft(uid,draft,{title,content,version:saved.version});
        const note=state.note;
        if(removed&&note?.id===draft.id&&note.title===draft.title&&note.content===draft.content){
          Object.assign(note,{title,content,version:saved.version,pendingSync:false});
          if(!state.dirty){
            $('editorTitle').value=title;
            $('editorContent').value=content;
            setSave('All changes saved','saved');
          }
        }
        success++;
      }catch(error){
        if(error.details?.code==='csrf_invalid'||error.status===401){
          showToast('Sign in again to sync your offline changes. Your draft is still on this device.');
          break;
        }else if([403,404,423].includes(error.status)){
          const removed=await invalidateNote(draft.id,false);
          showToast(removed?'Access to an offline note changed. Its offline copy was removed.':'Access changed. The offline copy could not be removed.');
        }else if(error.status===409){
          showToast('Offline edits conflict with a newer note. Your local copy has been preserved.');
        }else showToast('Some offline changes could not sync yet.');
      }
    }
    if(success)showToast(success+' offline note'+(success===1?'':'s')+' synchronized.');
    await loadNotes();
  }
  async function refreshOfflineList(cachedView){
    if(!window.OfflineNotes||!navigator.onLine)return;
    const revision=cacheRevision;
    const {notes}=await request('list',{view:cachedView},'GET');
    if(revision===cacheRevision)await OfflineNotes.put(uid+':'+cachedView,notes);
  }
  async function reconnectOnline(){
    try{
      await state.savePromise;
      await syncDrafts();
      await Promise.all(['mine','shared'].map(refreshOfflineList));
      await loadNotes();
    }catch(_){}
    if(state.note?.id){
      if(state.dirty)saveNow();
      await connectRealtime(state.note.id,true);
    }
  }
  window.addEventListener('online',reconnectOnline);
  window.addEventListener('offline',()=>{ $('offlineMessage').hidden=false; });
  loadLabels(); loadNotes();notificationCheck();
  refreshOfflineList(view==='mine'?'shared':'mine').catch(()=>{});
  if(navigator.onLine)syncDrafts().catch(()=>{});
})();
