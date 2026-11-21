window.OfflineNotes = {
  open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('nep_note_cache', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('lists')) db.createObjectStore('lists');
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  async transaction(stores, mode, run) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      run(tx, value => { result = value; });
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error('Offline storage transaction aborted.')); };
    });
  },
  put(key, notes) {
    const clean = notes.filter(note => !note.locked);
    const userId = key.split(':')[0];
    const editable = new Set(clean.filter(note => note.permission !== 'view').map(note => note.id));
    return this.transaction(['lists', 'drafts'], 'readwrite', tx => {
      const lists = tx.objectStore('lists');
      const drafts = tx.objectStore('drafts');
      // An unfiltered, server-authorized list replaces the previous view.
      const old = lists.get(key);
      old.onsuccess = () => {
        for (const note of old.result || []) {
          if (!editable.has(note.id)) drafts.delete(userId + ':' + note.id);
        }
        lists.put(clean, key);
      };
    });
  },
  get(key) {
    return this.transaction('lists', 'readonly', (tx, done) => {
      const request = tx.objectStore('lists').get(key);
      request.onsuccess = () => done(request.result || []);
    });
  },
  async withDrafts(userId, view) {
    const [notes, drafts] = await Promise.all([this.get(userId + ':' + view), this.drafts(userId)]);
    const pending = new Map(drafts.map(draft => [draft.id, draft]));
    return notes.filter(note => !note.locked).map(note => {
      const draft = pending.get(note.id);
      return draft && note.permission !== 'view'
        ? {...note, title: draft.title, content: draft.content, pendingSync: true}
        : note;
    });
  },
  saveDraft(userId, note) {
    return this.transaction('drafts', 'readwrite', tx => {
      const drafts = tx.objectStore('drafts');
      const key = userId + ':' + note.id;
      const previous = drafts.get(key);
      previous.onsuccess = () => {
        const base = previous.result || note;
        drafts.put({
          ...note,
          version: base.version,
          baseTitle: base.baseTitle,
          baseContent: base.baseContent,
          revision: (base.revision || 0) + 1
        }, key);
      };
    });
  },
  completeDraft(userId, draft, saved) {
    return this.transaction(['lists', 'drafts'], 'readwrite', (tx, done) => {
      const drafts = tx.objectStore('drafts');
      const key = userId + ':' + draft.id;
      const current = drafts.get(key);
      current.onsuccess = () => {
        const sameRevision = current.result && current.result.revision === draft.revision;
        if (sameRevision) drafts.delete(key);
        done(Boolean(sameRevision));
        const lists = tx.objectStore('lists');
        for (const view of ['mine', 'shared']) {
          const listKey = userId + ':' + view;
          const existing = lists.get(listKey);
          existing.onsuccess = () => {
            const notes = existing.result;
            if (notes) lists.put(notes.map(note => note.id === draft.id && note.version <= saved.version
              ? {...note, ...saved}
              : note), listKey);
          };
        }
      };
    });
  },
  removeNote(userId, noteId) {
    return this.transaction(['lists', 'drafts'], 'readwrite', tx => {
      const lists = tx.objectStore('lists');
      for (const view of ['mine', 'shared']) {
        const key = userId + ':' + view;
        const request = lists.get(key);
        request.onsuccess = () => {
          if (request.result) lists.put(request.result.filter(note => note.id !== noteId), key);
        };
      }
      tx.objectStore('drafts').delete(userId + ':' + noteId);
    });
  },
  drafts(userId) {
    return this.transaction('drafts', 'readonly', (tx, done) => {
      const out = [];
      const cursor = tx.objectStore('drafts').openCursor();
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) { done(out); return; }
        if (String(entry.key).startsWith(userId + ':')) out.push(entry.value);
        entry.continue();
      };
    });
  }
};
