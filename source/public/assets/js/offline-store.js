window.OfflineNotes = {
  async open() {
    return new Promise((resolve,reject) => {
      const request=indexedDB.open('nep_note_cache',2);
      request.onupgradeneeded=()=>{
        const db=request.result;
        if(!db.objectStoreNames.contains('lists'))db.createObjectStore('lists');
        if(!db.objectStoreNames.contains('drafts'))db.createObjectStore('drafts');
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  },
  async value(store,key,write,value){
    const db=await this.open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,write?'readwrite':'readonly');
      const object=tx.objectStore(store);
      const req=write?(value===undefined?object.delete(key):object.put(value,key)):object.get(key);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      tx.oncomplete=()=>db.close();
    });
  },
  async put(key,notes){
    const clean=notes.filter(n=>!n.locked).map(n=>({...n,locked:false}));
    return this.value('lists',key,true,clean);
  },
  async get(key){return await this.value('lists',key,false)||[];},
  async saveDraft(userId,note){return this.value('drafts',userId+':'+note.id,true,note);},
  async removeDraft(userId,noteId){return this.value('drafts',userId+':'+noteId,true);},
  async drafts(userId){
    const db=await this.open();
    return new Promise((resolve,reject)=>{
      const out=[],tx=db.transaction('drafts'),cursor=tx.objectStore('drafts').openCursor();
      cursor.onsuccess=()=>{const c=cursor.result;if(!c){resolve(out);return;}if(String(c.key).startsWith(userId+':'))out.push(c.value);c.continue();};
      cursor.onerror=()=>reject(cursor.error);
      tx.oncomplete=()=>db.close();
    });
  }
};
