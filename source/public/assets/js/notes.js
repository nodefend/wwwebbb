'use strict';
(() => {
  const app = document.getElementById('notesApp');
  if (!app) return;
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const lockSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
  const pinSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 7 4 4v2H6v-2l4-4-1-7ZM12 16v6"/></svg>'; 
  const shareSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="18" cy="19" r="2"/><path d="m7 11 9-5M7 13l9 5"/></svg>';
  const uid = app.dataset.userId;
  const view = app.dataset.view;
  sessionStorage.setItem('nep_user', uid);
  localStorage.setItem('nep_last_user', uid);
  const state = {notes:[],labels:[],selectedLabels:[],note:null,dirty:false,savePromise:null,timer:null,changes:0, socket:null, listing:0, currentDialog:null, reconnect:null, socketAttempt:0};
  let toastTimer;
  let cacheRevision=0;
  let editorOpener=null;
  let dialogOpener=null;
  let draftTimer=0;
  let draftSentAt=-Infinity;
  let editorDraft=null;
  let editorHistory=null;
  let liveProjection=null;
  let editorComposition=null;
  let apiUnavailable=false;
  let apiRetryTimer=0;
  let recovering=null;
  const liveDrafts=new Map();
  const savedDraftVersions=new Map();
  const showToast = (message) => {
    const node=$('toast'); node.textContent=message; node.classList.add('show');
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>node.classList.remove('show'),3600);
  };
  const canReachApi=()=>navigator.onLine&&!apiUnavailable;
  function unavailableError(){
    if(!apiUnavailable)disconnectRealtime();
    apiUnavailable=true;
    const banner=$('offlineMessage');
    banner.textContent=navigator.onLine
      ? 'Cannot reach the server. Showing notes saved on this device.'
      : 'You are offline. Showing the notes saved on this device.';
    banner.hidden=false;
    if(navigator.onLine&&!apiRetryTimer){
      apiRetryTimer=setTimeout(async()=>{
        await recovering;
        apiRetryTimer=0;
        reconnectOnline();
      },3000);
    }
    return Object.assign(new Error('Cannot reach the notes server. Check your connection.'),{unavailable:true});
  }
  function redirectToLogin(){
    if(localStorage.getItem('nep_last_user')===uid)localStorage.removeItem('nep_last_user');
    location.assign('/login.php');
  }
  const request = async (action, payload={}, method='POST') => {
    let url='/api/notes.php'; const options={method,credentials:'same-origin'};
    if(method==='GET'||action==='save')options.signal=AbortSignal.timeout?.(8000);
    if (method==='GET') {url += '?' + new URLSearchParams({...payload,action});}
    else {
      const fd = payload instanceof FormData ? payload : new FormData();
      if (!(payload instanceof FormData)) Object.entries(payload).forEach(([key,val])=>fd.append(key,String(val)));
      fd.append('action',action); fd.append('csrf',csrf); options.body=fd;
    }
    let response;
    try {response=await fetch(url,options);} catch (_) {throw unavailableError();}
    if([502,503,504].includes(response.status))throw unavailableError();
    let json;
    try{json=await response.json();}
    catch(error){
      if(response.ok&&['TimeoutError','AbortError','TypeError'].includes(error.name))throw unavailableError();
      throw Object.assign(new Error('Something went wrong. Please reload the page.'),{status:response.status});
    }
    if(!response.ok){const error=new Error(json.error || 'Request failed.');error.status=response.status;error.details=json;throw error;}
    return json;
  };
  const formatDate = (date) => date ? new Date(date.replace(' ','T')+'Z').toLocaleDateString(undefined,{month:'short',day:'numeric'}) : '';
  const sharedDate = (date) => date ? new Date(date.replace(' ','T')+'Z').toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : '';
  const setSave = (text,mode='') => {
    const indicator=$('saveIndicator');
    if(indicator.textContent!==text)indicator.textContent=text;
    indicator.dataset.status=mode;
  };
  function previousDiagonal(frontier, diagonal, distance) {
    const insert = diagonal === -distance || (
      diagonal !== distance && frontier.get(diagonal - 1) < frontier.get(diagonal + 1)
    );
    return diagonal + (insert ? 1 : -1);
  }

  function textEdits(base, edited) {
    let start = 0;
    let baseEnd = base.length;
    let editedEnd = edited.length;
    while (start < baseEnd && start < editedEnd && base[start] === edited[start]) start++;
    while (baseEnd > start && editedEnd > start && base[baseEnd - 1] === edited[editedEnd - 1]) {
      baseEnd--;
      editedEnd--;
    }
    const singleEdit = () => {
      const value = edited.slice(start, editedEnd);
      return [{ start, end: baseEnd, value: typeof value === 'string' ? value : value.join('') }];
    };
    if (start === baseEnd || start === editedEnd) return singleEdit();

    // Myers diff finds separate edit ranges while skipping runs of matching characters.
    const maxDistance = 256;
    let scanBudget = 1_000_000;
    const trace = [];
    let previous = new Map([[1, start]]);
    for (let distance = 0; distance <= maxDistance; distance++) {
      const frontier = new Map();
      for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
        const from = previousDiagonal(previous, diagonal, distance);
        let x = previous.get(from) + (from === diagonal - 1 ? 1 : 0);
        let y = x - diagonal;
        while (x < baseEnd && y < editedEnd && base[x] === edited[y]) {
          if (--scanBudget === 0) return singleEdit();
          x++;
          y++;
        }
        frontier.set(diagonal, x);
        if (x === baseEnd && y === editedEnd) {
          // Walk the successful path backwards to recover each insertion and deletion.
          const edits = [];
          for (let step = distance; step > 0; step--) {
            const before = trace[step - 1];
            const from = previousDiagonal(before, x - y, step);
            const beforeX = before.get(from);
            const beforeY = beforeX - from;
            const insert = from > x - y;
            edits.push({
              start: beforeX,
              end: beforeX + (insert ? 0 : 1),
              value: insert ? edited[beforeY] : ''
            });
            x = beforeX;
            y = beforeY;
          }
          const ranges = [];
          for (const edit of edits.reverse()) {
            const last = ranges.at(-1);
            if (last?.end === edit.start) {
              last.end = edit.end;
              last.value += edit.value;
            } else {
              ranges.push(edit);
            }
          }
          return ranges;
        }
      }
      trace.push(frontier);
      previous = frontier;
    }
    // Keep the conservative single range when a large rewrite exceeds the diff budget.
    return singleEdit();
  }

  function mergeText(base, local, remote) {
    // FormData can store CRLF in MySQL while a textarea uses LF.
    [base, local, remote] = [base, local, remote].map(text => text.replace(/\r\n?/g, '\n'));
    if (local === remote) return local;
    if (local === base) return remote;
    if (remote === base) return local;

    const original = Array.from(base);
    const localEdits = textEdits(original, Array.from(local));
    const remoteEdits = textEdits(original, Array.from(remote));
    const merged = [];
    let start = 0;
    let localIndex = 0;
    let remoteIndex = 0;
    while (localIndex < localEdits.length || remoteIndex < remoteEdits.length) {
      const localEdit = localEdits[localIndex];
      const remoteEdit = remoteEdits[remoteIndex];
      let edit;
      if (localEdit && remoteEdit && localEdit.start === remoteEdit.start && localEdit.end === remoteEdit.end) {
        if (localEdit.value !== remoteEdit.value) return null;
        edit = localEdit;
        localIndex++;
        remoteIndex++;
      } else if (!remoteEdit || (localEdit && localEdit.end <= remoteEdit.start)) {
        edit = localEdit;
        localIndex++;
      } else if (!localEdit || remoteEdit.end <= localEdit.start) {
        edit = remoteEdit;
        remoteIndex++;
      } else {
        return null;
      }
      merged.push(original.slice(start, edit.start).join(''), edit.value);
      start = edit.end;
    }
    merged.push(original.slice(start).join(''));
    return merged.join('');
  }

  function rebaseEditor(base, saved) {
    const title = mergeText(base.title, editorDraft.title, saved.title);
    const content = mergeText(base.content, editorDraft.content, saved.content);
    if (title === null || content === null) return false;
    editorDraft={title,content};
    return true;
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
  let listedWithFilters=null;
  async function loadNotes(){
    const seq=++state.listing;
    const revision=cacheRevision;
    const q=$('searchNotes').value.trim();
    const labels=state.selectedLabels.join(',');
    try{
      if(!canReachApi())throw unavailableError();
      const data=await request('list',{view,q,labels},'GET');
      if(seq!==state.listing)return;
      if(!canReachApi())throw unavailableError();
      state.notes=data.notes;
      listedWithFilters=Boolean(q||labels);
      renderNotes();
      $('offlineMessage').hidden=true;
      if(!q&&!labels&&window.OfflineNotes&&revision===cacheRevision){
        OfflineNotes.put(uid+':'+view,data.notes).catch(()=>{});
      }
    }catch(e){
      if(seq!==state.listing)return;
      if(e.status===401){
        redirectToLogin();
        return;
      }
      if(!e.unavailable){showToast(e.message);return;}
      if(window.OfflineNotes){
        try{
          const cached=await OfflineNotes.withDrafts(uid,view);
          if(seq!==state.listing)return;
          const query=q.toLowerCase();
          state.notes=cached.filter(note=>
            state.selectedLabels.every(id=>note.labels.some(label=>String(label.id)===id)) &&
            [note.title,note.content].some(text=>String(text??'').toLowerCase().includes(query))
          );
          listedWithFilters=Boolean(q||labels);
          renderNotes();
        }
        catch(_){showToast(e.message);}
      } else showToast(e.message);
    }
  }
  function renderNotes(){
    const node=$('notesSection'); const empty=$('emptyNotes');
    const focusedNote=node.contains(document.activeElement)?document.activeElement.dataset.noteId:null;
    node.className='notes-grid' + (sessionStorage.getItem('nep_mode')==='list' ? ' list-mode' : '');
    node.replaceChildren();
    const showEmpty=listedWithFilters!==null&&state.notes.length===0;
    empty.hidden=!showEmpty||listedWithFilters;
    $('noMatchingNotes').hidden=!showEmpty||!listedWithFilters;
    state.notes.forEach(note=>{
      const article=document.createElement('article');
      const title=note.locked?'Locked note':note.title||'Untitled';
      article.className='note-card note-'+note.color+(note.locked?' locked-card':'');
      article.dataset.noteId=note.id;
      article.setAttribute('tabindex','0'); article.setAttribute('role','button');
      const status = [note.pinned && 'Pinned', note.locked && 'Locked',
        (note.share_count > 0 || view === 'shared') && 'Shared'].filter(Boolean);
      article.setAttribute('aria-label', ['Open ' + title, ...status].join(', '));
      const labelHtml=note.labels.map(l=>`<span class="note-label">${esc(l.name)}</span>`).join('');
      const date=view==='shared'?`Shared ${sharedDate(note.shared_at)}`:formatDate(note.updated_at);
      article.innerHTML=`<div class="card-top"><span class="card-date">${esc(date)}</span><div class="card-indicators">${note.pinned?'<span title="Pinned">'+pinSvg+'</span>':''}${note.locked?'<span title="Locked">'+lockSvg+'</span>':''}${note.share_count>0||view==='shared'?'<span title="Shared">'+shareSvg+'</span>':''}</div></div>
        <h3>${esc(title)}</h3><p class="card-preview">${esc(note.locked?'This note is protected.':note.content)}</p>
        ${note.image_count?`<div class="image-badge">▧ ${note.image_count} image${note.image_count>1?'s':''}</div>`:''}
        ${labelHtml?`<div class="card-labels">${labelHtml}</div>`:''}
        <div class="card-bottom">${view==='shared'?`<span>From ${esc(note.owner_name)}</span><span>${note.permission==='edit'?'Can edit':'View only'}</span>`:''}<span>Open →</span></div>`;
      article.addEventListener('click',()=>openNote(note.id,article));
      article.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)openNote(note.id,article);}});
      node.append(article);
      if(String(note.id)===focusedNote)article.focus({preventScroll:true});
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

  $('clearNoteFilters').addEventListener('click',()=>{
    clearTimeout(loadTimer);
    $('searchNotes').value='';
    $('searchNotes').focus();
    state.selectedLabels=[];
    if($('labelFilter'))updateLabelFilter();
    loadNotes();
  });

  let activeFlight;
  async function revealEditor(note, opener) {
    const card = opener?.isConnected ? opener : app.querySelector(`.notes-grid [data-note-id="${note.id}"]`);
    if (!card?.matches('.notes-grid:not(.list-mode) .note-card') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches || !card.animate) {
      displayEditor(note, opener);
      return;
    }

    activeFlight?.cancel();
    const rect = card.getBoundingClientRect();
    const sheet = card.cloneNode(true);
    sheet.classList.add('note-flight');
    sheet.removeAttribute('tabindex');
    sheet.removeAttribute('data-note-id');
    sheet.inert = true;
    sheet.setAttribute('aria-hidden', 'true');
    Object.assign(sheet.style, {
      top: rect.top + 'px', left: rect.left + 'px',
      width: rect.width + 'px', height: rect.height + 'px',
    });
    app.append(sheet);
    card.classList.add('note-flight-source');

    const dx = (window.innerWidth - rect.width) / 2 - rect.left;
    const dy = (window.innerHeight - rect.height) / 2 - rect.top;
    const scale = Math.min(1.42, (window.innerWidth - 24) / rect.width, (window.innerHeight - 36) / rect.height);
    const flight = sheet.animate([
      { transform: 'perspective(900px) rotateX(0deg)', opacity: 1 },
      { transform: `perspective(900px) translate3d(${dx * 0.4}px, ${dy * 0.4 - 18}px, 0) rotate(-7deg) rotateX(12deg) scale(1.04)`, opacity: 1, offset: 0.46 },
      { transform: `perspective(900px) translate3d(${dx}px, ${dy}px, 0) rotate(0deg) scale(${scale})`, opacity: 0.75 },
    ], { duration: 390, easing: 'cubic-bezier(.22,.68,.25,1)', fill: 'both' });
    activeFlight = flight;
    try {
      await flight.finished;
      if (activeFlight === flight && $('dialogModal').hidden && $('editorModal').hidden) {
        displayEditor(note, opener);
      }
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    } finally {
      sheet.remove();
      if (activeFlight === flight) activeFlight = null;
      card.classList.remove('note-flight-source');
    }
  }

  function displayEditor(note, opener){
    editorOpener=opener;
    state.note=note; state.dirty=false; state.changes=0;
    resetEditorDraft(note);
    $('editorTitle').readOnly=note.permission==='view'; $('editorContent').readOnly=note.permission==='view';
    $('editorTitle').classList.toggle('read-only',note.permission==='view');
    $('editorContent').classList.toggle('read-only',note.permission==='view');
    $('editorImages').replaceChildren();
    (note.images||[]).forEach(addImage);
    $('noteUpdated').textContent=note.id?'Updated '+formatDate(note.updated_at):'New note';
    $('editorHeading').textContent=note.permission==='view'?'VIEW ONLY':'YOUR NOTE';
    $('attachImages').hidden=note.permission==='view';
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
  function createNote(event){if(!canReachApi()){showToast('Connect to the notes server to write a new note.');return;}displayEditor(blankNote(),event.currentTarget);}
  $('newNoteBtn')?.addEventListener('click',createNote);
  $('emptyNewBtn')?.addEventListener('click',createNote);
  async function openCachedNote(id,opener){
    try{
      const notes=await window.OfflineNotes?.withDrafts(uid,view);
      const cached=notes?.find(note=>note.id===id&&!note.locked);
      if(cached){
        await revealEditor({...cached,images:[],shares:[]},opener);
        if (state.note?.id !== id) return;
        setSave(cached.pendingSync?'Saved on this device · waiting for connection':cached.permission==='view'?'Offline · view only':'Offline · changes stay on this device','saving');
        return;
      }
    }catch(_){}
    showToast('This note is not available offline.');
  }
  async function openNote(id, opener){
    if(!canReachApi()){
      await openCachedNote(id,opener);
      return;
    }
    try{
      const data=await request('read',{id},'GET'); await revealEditor(data.note,opener);
    }catch(error){
      if(error.unavailable){
        await openCachedNote(id,opener);
      }else if(error.status===401){
        redirectToLogin();
      }else if(error.status===423){
        const listed=state.notes.find(note=>note.id===id);
        if(listed&&!listed.locked){
          Object.assign(listed,{locked:true,unlocked:false,title:'',content:''});
          renderNotes();
        }
        await invalidateNote(id,false);
        unlockNote(id,async()=>{
          await loadNotes();
          await openNote(id,opener);
        });
      }else{
        if([403,404].includes(error.status)){
          await invalidateNote(id,false);
          state.notes=state.notes.filter(note=>note.id!==id);
          renderNotes();
        }
        showToast(error.message);
      }
    }
  }
  function scheduleEditorSave(){
    if($('saveIndicator').dataset.status!=='live')setSave('Writing...','saving');
    clearTimeout(state.timer);state.timer=setTimeout(saveNow,550);
    publishDraft();
  }
  const editorFieldKey=field=>field.id==='editorTitle'?'title':'content';
  function recordEditorEdit(key,value,inputType){
    const history=editorHistory[key];
    history.redo=[];
    if(inputType==='historyUndo'||inputType==='historyRedo'){
      history.undo=[];
      return;
    }
    const last=history.undo.at(-1);
    const time=performance.now();
    const typing=['insertText','insertCompositionText','deleteContentBackward','deleteContentForward'].includes(inputType);
    if(typing&&last?.inputType===inputType&&last.after===editorDraft[key]&&time-last.time<500){
      last.after=value;
      last.time=time;
    }else{
      history.undo.push({before:editorDraft[key],after:value,inputType,time});
      if(history.undo.length>24)history.undo.shift();
    }
  }
  // Programmatic live updates reset the browser's undo stack for that field.
  function undoProjectedEdit(event){
    const key=editorFieldKey(event.target);
    const history=editorHistory?.[key];
    if(!history?.projected||editorComposition||event.target.readOnly||event.altKey||
      !(event.ctrlKey||event.metaKey)||!['z','y'].includes(event.key.toLowerCase()))return;
    event.preventDefault();
    const redo=event.shiftKey||event.key.toLowerCase()==='y';
    const source=redo?history.redo:history.undo;
    const destination=redo?history.undo:history.redo;
    const edit=source.at(-1);
    if(!edit)return;
    const value=redo?mergeText(edit.before,editorDraft[key],edit.after)
      :mergeText(edit.after,editorDraft[key],edit.before);
    if(value===null){showToast('This edit overlaps a collaborator’s saved changes.');return;}
    destination.push(source.pop());
    edit.time=-Infinity;
    editorDraft[key]=value;
    state.changes++;
    state.dirty=true;
    scheduleEditorSave();
    renderLiveDraft();
  }
  function editChanged(event){
    if(!state.note||state.note.permission==='view')return;
    const field=event.target;
    const key=editorFieldKey(field);
    // Autofill and some browser editing commands do not emit beforeinput.
    const value=liveProjection
      ? mergeText(liveProjection[key],field.value,editorDraft[key]) : field.value;
    if(value===null){
      renderLiveDraft();
      showToast('This text is being edited by a collaborator. Try again when their draft has saved.');
      return;
    }
    if(value!==editorDraft[key]){
      recordEditorEdit(key,value,event.inputType);
      editorDraft[key]=value;
      state.changes++;
      state.dirty=true;
      if(!editorComposition)scheduleEditorSave();
    }
    renderLiveDraft();
  }
  function deletesOnlyRemoteText(event){
    if(!event.cancelable||!event.inputType?.startsWith('delete'))return false;
    const field=event.target;
    const draft=editorDraft[editorFieldKey(field)];
    if(field.value===draft)return false;
    let {selectionStart:start,selectionEnd:end}=field;
    if(start===end){
      if(event.inputType.endsWith('Backward'))start--;
      if(event.inputType.endsWith('Forward'))end++;
    }
    return start<end&&textEdits(field.value,draft).some(edit=>edit.start<=start&&end<=edit.end);
  }
  for(const field of [$('editorTitle'),$('editorContent')]){
    field.addEventListener('input',editChanged);
    field.addEventListener('keydown',undoProjectedEdit);
    field.addEventListener('beforeinput',event=>{
      if(!field.readOnly&&liveProjection){
        if(deletesOnlyRemoteText(event)){
          event.preventDefault();
          return;
        }
        restoreLocalEditor();
        requestAnimationFrame(renderLiveDraft);
      }
    });
    field.addEventListener('compositionstart',()=>{
      if(field.readOnly||editorComposition||!state.note)return;
      restoreLocalEditor();
      clearTimeout(state.timer);
      let finish;
      const pending=new Promise(resolve=>{finish=resolve;});
      editorComposition={pending,finish};
    });
    field.addEventListener('compositionend',()=>{
      if(!editorComposition)return;
      finishEditorComposition();
      if(state.note&&state.dirty)scheduleEditorSave();
      renderLiveDraft();
    });
  }
  window.addEventListener('beforeunload',event=>{
    if(!state.note||!state.dirty)return;
    event.preventDefault();
    event.returnValue='';
  });
  function saveNow(){
    if(state.savePromise)return state.savePromise;
    if(!state.note||!state.dirty||editorComposition)return;
    const note=state.note;
    if(note.needsUnlock){requestEditorUnlock(note);return;}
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
  async function saveLocalDraft(note,payload,currentChanges){
    if(!note.id||note.locked||note.permission==='view'||!window.OfflineNotes){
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
  }
  async function saveChanges(note,currentChanges){
    const payload={...editorDraft};
    try{
      if(draftSync)await draftSync;
      if(state.note!==note)return;
      if(!canReachApi()){
        await saveLocalDraft(note,payload,currentChanges);
        return;
      }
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
          await editorComposition?.pending;
          if(state.note!==note)return;
          // Preserve typing that happened while the merge request was in flight.
          if(!rebaseEditor(payload,{title:mergedTitle,content:mergedContent}))throw error;
          note.version=merged.version;
          payload.title=mergedTitle;payload.content=mergedContent;
          showToast('Changes from both editors were merged.');
        }
      }
      note.title=payload.title;note.content=payload.content;
      if(state.note===note){
        if(currentChanges===state.changes){state.dirty=false;setSave('All changes saved','saved');}
        if(state.dirty)publishDraft();
        renderLiveDraft();
      }
      await loadNotes();
    }catch(e){
      if(state.note!==note)return;
      if(e.unavailable){
        try{await saveLocalDraft(note,payload,currentChanges);}
        catch(_){setSave('Could not save draft on this device','error');}
        return;
      }
      if(e.status===423){
        requestEditorUnlock(note);
        return;
      }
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
    if(state.dirty){
      if(!note.needsUnlock)showToast('Changes were not saved. Copy your text or try again.');
      return false;
    }
    return true;
  }
  async function closeEditor(){
    if(!state.note||!await finishSaving(state.note))return;
    disconnectRealtime();
    $('editorModal').hidden=true;
    document.body.classList.remove('modal-open');
    restoreEditorFocus(state.note.id);
    state.note=null;
    editorDraft=null;
    editorHistory=null;
  }
  $('closeEditor').addEventListener('click',closeEditor);
  $('editorModal').addEventListener('click',e=>{if(e.target===$('editorModal'))closeEditor();});

  const modal=$('dialogModal');
  const editor=$('editorModal');
  const focusable='button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], summary, [tabindex="0"]';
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

  function unlockNote(id,onUnlocked,message='This note is password protected. Enter its password to continue.'){
    openDialog('Unlock note',dialogForm(`<p>${esc(message)}</p>
      <label>Note password<input name="password" type="password" required autofocus
        aria-describedby="unlockNoteError" data-unlock-note="${id}"></label>
      <div id="unlockNoteError" class="form-alert lock-password-error" role="alert" hidden></div>`,'Unlock'), async form=>{
      const submit=form.querySelector('[type="submit"]');
      const feedback=form.querySelector('#unlockNoteError');
      if(submit.disabled)return;
      submit.disabled=true;
      feedback.hidden=true;
      try{
        await request('unlock',{id,password:field(form,'password')});
        if(modal.hidden||!form.isConnected)return;
        closeDialog();
        await onUnlocked();
      }catch(e){
        if(!modal.hidden&&form.isConnected){
          feedback.textContent=e.message;
          feedback.hidden=false;
        }
      }finally{submit.disabled=false;}
    });
  }

  function requestEditorUnlock(note,onUnlocked,message='Enter the note password to save your changes. Your draft is still in the editor.'){
    if(state.note!==note)return;
    if(!note.needsUnlock)disconnectRealtime();
    if(!note.locked){
      note.locked=true;
      ++cacheRevision;
      ++state.listing;
      window.OfflineNotes?.removeNote(uid,note.id).catch(()=>{});
    }
    note.needsUnlock=true;
    if(state.dirty)setSave('Unlock to save changes','error');
    if(!modal.hidden&&$('dialogBody').querySelector(`[data-unlock-note="${note.id}"]`))return;
    unlockNote(note.id,async()=>{
      await state.savePromise;
      if(state.note!==note)return;
      note.needsUnlock=false;
      await saveNow();
      if(state.note===note&&!note.needsUnlock){
        if(modal.hidden)onUnlocked?.();
        await connectRealtime(note.id,true);
      }
    },message);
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
  function confirmDelete(note){
    if(state.note!==note)return;
    const id=note.id;
    const unlockToDelete=()=>requestEditorUnlock(note,()=>confirmDelete(note),
      'Enter the note password again before deleting this note.');
    if(note.needsUnlock){
      unlockToDelete();
      return;
    }
    openDialog('Delete this note?',dialogForm('<p>This action cannot be undone. Are you sure you want to delete this note?</p>','Delete note'),async form=>{
      const submit=form.querySelector('[type="submit"]');
      if(state.note!==note||submit.disabled)return;
      submit.disabled=true;
      try{
        await request('delete',{id});
      }catch(error){
        if(state.note!==note||modal.hidden||!form.isConnected)return;
        if(error.status===423)unlockToDelete();
        else showToast(error.message);
        return;
      }finally{submit.disabled=false;}
      if(!modal.hidden&&form.isConnected)closeDialog();
      const removed=await invalidateNote(id);
      showToast(removed?'Note deleted.':'Note deleted. The offline copy could not be removed.');
    });
  }
  $('deleteEditor').addEventListener('click',()=>{
    if(ensureNote())confirmDelete(state.note);
  });
  $('attachImages').addEventListener('click',()=>{
    if(state.note&&state.note.permission!=='view')$('imageInput').click();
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
    const optionHtml=locked?'<label>Action<select name="mode"><option value="change">Change password</option><option value="disable">Turn off lock</option></select></label><label>Current password<input name="old_password" type="password" required aria-describedby="lockPasswordError"></label>':'<input type="hidden" name="mode" value="enable">';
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
      if(!canReachApi()){setLockError('Connect to change note password settings.');return;}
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
      openDialog('Share this note',dialogForm(`<p>Recipients must have an account here. They can open the note from Shared notes.</p><div class="share-rows">${rows||'<p>Not shared with anyone yet.</p>'}</div><label>Email addresses<input type="email" name="emails" multiple required aria-describedby="shareEmailHint shareError"><small id="shareEmailHint">Separate multiple addresses with commas.</small></label><label>Permission<select name="permission"><option value="view">Can view</option><option value="edit">Can edit</option></select></label><div id="shareError" class="form-alert" role="alert" hidden></div>`,'Share note'),async form=>{
        const submit=form.querySelector('[type="submit"]');
        if(state.note!==note||submit.disabled)return;
        const feedback=form.querySelector('#shareError');
        feedback.hidden=true;
        submit.disabled=true;
        try{
          const result=await request('share_add',{id:note.id,emails:field(form,'emails'),permission:field(form,'permission')});
          await loadNotes();
          if(!modal.hidden&&form.isConnected)await showShares();
          const shared=`Shared with ${result.count} ${result.count===1?'person':'people'}.`;
          const mailWarning=result.email_failed
            ? ` Email notification failed for ${result.email_failed} ${result.email_failed===1?'recipient':'recipients'}.`
            : '';
          showToast(shared+mailWarning);
        }catch(e){
          if(!modal.hidden&&form.isConnected){
            feedback.textContent=e.message;
            feedback.hidden=false;
          }
        }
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

  const notificationBanner=$('notifications');
  let notificationSnapshot='';
  let checkingNotifications=false;
  let notificationRevision=0;

  async function notificationCheck(){
    if(checkingNotifications||!canReachApi()||document.hidden)return;
    checkingNotifications=true;
    const revision=notificationRevision;
    try{
      const {notifications}=await request('notifications',{},'GET');
      if(revision!==notificationRevision)return;
      const snapshot=notifications.map(item=>item.id).join(',');
      if(snapshot===notificationSnapshot)return;
      notificationSnapshot=snapshot;
      if(!notifications.length){
        notificationBanner.hidden=true;
        return;
      }
      const sharedLink=view==='shared'?'':'<a class="text-button" href="/?view=shared">Open shared notes</a>';
      notificationBanner.innerHTML=`<span aria-hidden="true">●</span><span role="status">${esc(notifications[0].message)} ${notifications.length>1?'('+notifications.length+' notifications)':''}</span>${sharedLink}<button type="button" id="markNotifications">Got it</button>`;
      notificationBanner.hidden=false;
      if(view==='shared')loadNotes();
    }catch(_){}
    finally{checkingNotifications=false;}
  }
  notificationBanner.addEventListener('click',async event=>{
    const button=event.target.closest('#markNotifications');
    if(!button||button.disabled)return;
    button.disabled=true;
    try{
      await request('notifications_read');
      notificationRevision++;
      notificationSnapshot='';
      notificationBanner.hidden=true;
    }catch(error){showToast(error.message);}
    finally{button.disabled=false;}
  });
  function setProjectedValue(field,value){
    if(field.value===value)return;
    const focused=document.activeElement===field;
    const edits=focused?textEdits(field.value,value):[];
    const mapPosition=position=>{
      let offset=0;
      for(const edit of edits){
        if(position<=edit.start)break;
        if(position<edit.end)return edit.start+offset;
        offset+=edit.value.length-(edit.end-edit.start);
      }
      return position+offset;
    };
    const {selectionStart,selectionEnd,selectionDirection,scrollTop,scrollLeft}=field;
    field.value=value;
    if(focused)field.setSelectionRange(mapPosition(selectionStart),mapPosition(selectionEnd),selectionDirection);
    field.scrollTop=scrollTop;
    field.scrollLeft=scrollLeft;
  }
  function showEditorText(text){
    setProjectedValue($('editorTitle'),text.title);
    setProjectedValue($('editorContent'),text.content);
  }
  function finishEditorComposition(){
    editorComposition?.finish();
    editorComposition=null;
  }
  function resetEditorDraft(note){
    finishEditorComposition();
    liveProjection=null;
    showLiveConflict(null);
    $('editorTitle').value=note.title||'';
    $('editorContent').value=note.content||'';
    editorDraft={title:$('editorTitle').value,content:$('editorContent').value};
    editorHistory={title:{undo:[],redo:[],projected:false},content:{undo:[],redo:[],projected:false}};
  }
  function restoreLocalEditor(){
    showEditorText(editorDraft);
    liveProjection=null;
  }
  function clearLiveDraft(){
    if(!state.note||editorComposition)return;
    restoreLocalEditor();
    showLiveConflict(null);
    if($('saveIndicator').dataset.status==='live'){
      if(state.dirty)setSave('Writing...','saving');
      else setSave('All changes saved','saved');
    }
  }
  function showLiveConflict(fields){
    let panel=$('liveDraftConflict');
    if(!fields){
      if(panel){
        panel.hidden=true;
        panel.querySelector('textarea').value='';
      }
      return;
    }
    if(!panel){
      panel=document.createElement('details');
      panel.id='liveDraftConflict';
      const heading=document.createElement('summary');
      heading.textContent='Collaborator’s overlapping draft';
      const preview=document.createElement('textarea');
      preview.readOnly=true;
      preview.rows=3;
      preview.className='editor-content';
      preview.style.minHeight='0';
      preview.setAttribute('aria-label','Collaborator’s overlapping draft');
      panel.append(heading,preview);
      $('editorContent').after(panel);
    }
    if(panel.hidden||!panel.querySelector('textarea').value)panel.open=true;
    panel.hidden=false;
    const preview=panel.querySelector('textarea');
    const text=fields.join('\n\n');
    if(preview.value!==text)preview.value=text;
  }
  function renderLiveDraft(){
    const note=state.note;
    if(!note||editorComposition)return;
    for(const [id,draft] of liveDrafts){
      if(draft.version<note.version)liveDrafts.delete(id);
    }
    const draft=[...liveDrafts.values()].reverse().find(item=>item.version===note.version&&item.change);
    const base=note.content.replace(/\r\n?/g,'\n');
    if(note.pendingSync||note.needsUnlock||!draft||draft.change.end>base.length){
      clearLiveDraft();
      return;
    }
    const {start,end,value}=draft.change;
    const remoteContent=base.slice(0,start)+value+base.slice(end);
    // Show each merge in the editor while keeping the local draft separate for saves and WebSocket messages.
    const title=mergeText(note.title,editorDraft.title,draft.title);
    const content=mergeText(base,editorDraft.content,remoteContent);
    const projection={title:title??editorDraft.title,content:content??editorDraft.content};
    if(projection.title!==editorDraft.title)editorHistory.title.projected=true;
    if(projection.content!==editorDraft.content)editorHistory.content.projected=true;
    showEditorText(projection);
    liveProjection=(projection.title!==editorDraft.title||projection.content!==editorDraft.content)?projection:null;
    const overlapping=[];
    if(title===null)overlapping.push(`Title: ${draft.title}`);
    if(content===null)overlapping.push(`Content: ${remoteContent}`);
    showLiveConflict(overlapping.length?overlapping:null);
    if($('saveIndicator').dataset.status==='error')return;
    if(title===null||content===null)setSave('Overlapping edits · your draft is kept','live');
    else setSave(state.dirty?'Live update · saving your draft':'Live update','live');
  }
  function liveChange(base, content){
    let start=0, baseEnd=base.length, contentEnd=content.length;
    while(start<baseEnd&&start<contentEnd&&base[start]===content[start])start++;
    while(baseEnd>start&&contentEnd>start&&base[baseEnd-1]===content[contentEnd-1]){
      baseEnd--;
      contentEnd--;
    }
    return {start,end:baseEnd,value:content.slice(start,contentEnd)};
  }
  function publishDraft(){
    const socket=state.socket;
    const note=state.note;
    if(!state.dirty||editorComposition||!note?.id||note.needsUnlock||note.pendingSync||note.permission==='view'||
        !socket?.canSendDraft||socket.readyState!==WebSocket.OPEN)return;

    // Send ordinary typing immediately and batch closely spaced key events.
    const delay=70-(performance.now()-draftSentAt);
    if(delay>0){
      if(!draftTimer)draftTimer=setTimeout(()=>{
        draftTimer=0;
        publishDraft();
      },delay);
      return;
    }
    clearTimeout(draftTimer);
    draftTimer=0;
    if(socket.bufferedAmount>8*1024)return;
    const {title,content}=editorDraft;
    if(content.length>1024*1024)return;
    socket.send(JSON.stringify({
      type:'draft',version:note.version,title,
      change:liveChange(note.content.replace(/\r\n?/g,'\n'),content)
    }));
    draftSentAt=performance.now();
  }
  function disconnectRealtime(){
    clearTimeout(state.reconnect);
    clearTimeout(draftTimer);
    draftTimer=0;
    draftSentAt=-Infinity;
    liveDrafts.clear();
    savedDraftVersions.clear();
    clearLiveDraft();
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
      editorDraft=null;
      editorHistory=null;
      liveProjection=null;
      finishEditorComposition();
      showLiveConflict(null);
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
  async function refreshAfterCollaboratorSave(noteId,current){
    try{
      const {note}=await request('read',{id:noteId},'GET');
      await editorComposition?.pending;
      await state.savePromise;
      if(!current()||note.version<=state.note.version||state.note.pendingSync)return;
      if(!state.dirty){
        displayRefreshed(note);
        return;
      }
      if(!rebaseEditor(state.note,note)){
        setSave('Conflict — copy your changes','error');
        return;
      }
      Object.assign(state.note,{title:note.title,content:note.content,version:note.version});
      publishDraft();
      renderLiveDraft();
    }catch(error){
      if(!current())return;
      if(error.status===423&&state.dirty)requestEditorUnlock(state.note);
      else if(accessChanged(error))await invalidateNote(noteId);
    }
  }
  async function connectRealtime(noteId,refresh=false){
    disconnectRealtime();
    if(!canReachApi()||state.note?.id!==noteId||state.note.needsUnlock)return;
    const attempt=state.socketAttempt;
    const current=()=>state.socketAttempt===attempt&&state.note?.id===noteId;
    const retry=(delay=3000)=>{
      if(current()&&canReachApi())state.reconnect=setTimeout(()=>connectRealtime(noteId,true),delay);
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
      ws.onclose=event=>{
        if(state.socket!==ws)return;
        state.socket=null;
        liveDrafts.clear();
        renderLiveDraft();
        retry(event.code===4000?0:3000);
      };
      ws.onmessage=async e=>{
        if(state.socket!==ws||!current())return;
        let event;try{event=JSON.parse(e.data);}catch(_){return;}
        if(event.note_id!==noteId)return;
        if(event.type==='connected'){
          ws.canSendDraft=event.can_edit===true;
          publishDraft();
        }else if(event.type==='draft'){
          if(event.version<(savedDraftVersions.get(event.by)||0))return;
          liveDrafts.delete(event.editor);
          liveDrafts.set(event.editor,event);
          renderLiveDraft();
        }else if(event.type==='draft-ended'){
          liveDrafts.delete(event.editor);
          renderLiveDraft();
        }else if(event.type==='note_updated'){
          if(Number.isInteger(event.version)){
            savedDraftVersions.set(event.by,Math.max(event.version,savedDraftVersions.get(event.by)||0));
          }
          if(!state.note.pendingSync&&(event.version??Infinity)>state.note.version){
            await refreshAfterCollaboratorSave(noteId,current);
          }
        }else if(event.type==='note_access_changed'&&state.dirty&&!state.note.pendingSync){
          await connectRealtime(noteId,true);
        }else if(event.type==='note_deleted'||event.type==='note_access_changed'||event.type==='revoke_user'){
          if(event.type==='revoke_user' && Number(event.user_id)!==Number(uid))return;
          await invalidateNote(noteId);
          showToast('Access to this note has changed. Please reopen it.');
        }
      };
    }catch(error){
      if(!current())return;
      if(error.status===423&&state.dirty&&!state.note.pendingSync){
        requestEditorUnlock(state.note);
      }else if(accessChanged(error)){
        await invalidateNote(noteId);
        showToast('Access to this note has changed. Please reopen it.');
      }else retry();
    }
  }
  function displayRefreshed(note){
    const indicator=$('saveIndicator');
    const message=note.version===state.note.version&&indicator.dataset.status==='saved'
      ? indicator.textContent : 'Updated by collaborator';
    state.note=note;
    editorDraft={title:note.title,content:note.content.replace(/\r\n?/g,'\n')};
    setSave(message,'saved');
    renderLiveDraft();
    loadNotes();
  }
  let draftSync=null;
  function syncDrafts(){
    if(!window.OfflineNotes||!canReachApi())return;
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
        await editorComposition?.pending;
        const note=state.note;
        if(removed&&note?.id===draft.id&&note.title===draft.title&&note.content===draft.content){
          note.pendingSync=false;
          if(rebaseEditor(draft,{title,content})){
            Object.assign(note,{title,content,version:saved.version});
            if(!state.dirty)setSave('All changes saved','saved');
            renderLiveDraft();
          }else{
            setSave('Conflict — copy your changes','error');
            showToast('Your offline draft synced. There are conflicting edits still in the editor.');
          }
        }
        success++;
      }catch(error){
        if(error.unavailable)break;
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
    if(!window.OfflineNotes||!canReachApi())return;
    const revision=cacheRevision;
    const {notes}=await request('list',{view:cachedView},'GET');
    if(canReachApi()&&revision===cacheRevision)await OfflineNotes.put(uid+':'+cachedView,notes);
  }
  function reconnectOnline(){
    if(!navigator.onLine)return;
    if(!recovering)recovering=restoreConnection().finally(()=>{recovering=null;});
    return recovering;
  }
  async function restoreConnection(){
    clearTimeout(apiRetryTimer);
    apiRetryTimer=0;
    if(apiUnavailable){
      try{await request('labels',{},'GET');}
      catch(error){
        if(error.status===401)redirectToLogin();
        else if(!error.unavailable)showToast(error.message);
        return;
      }
      if(!navigator.onLine)return;
      apiUnavailable=false;
      $('offlineMessage').hidden=true;
    }
    try{
      await state.savePromise;
      await syncDrafts();
      await Promise.all(['mine','shared'].map(refreshOfflineList));
      await loadNotes();
    }catch(_){}
    if(canReachApi()&&state.note?.id){
      if(state.dirty)saveNow();
      await connectRealtime(state.note.id,true);
    }
  }
  window.addEventListener('online',reconnectOnline);
  window.addEventListener('offline',loadNotes);
  loadLabels(); loadNotes();notificationCheck();
  document.addEventListener('visibilitychange',notificationCheck);
  window.setInterval(notificationCheck,10000);
  refreshOfflineList(view==='mine'?'shared':'mine').catch(()=>{});
  if(navigator.onLine)syncDrafts().catch(()=>{});
})();



















