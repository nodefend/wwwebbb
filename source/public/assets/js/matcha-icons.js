'use strict';

(() => {
  const app = document.getElementById('notesApp');
  const notes = document.getElementById('notesSection');
  if (!app || !notes) return;

  const sheet = new Image();
  sheet.addEventListener('load', () => {
    const cellRatio = sheet.naturalWidth / (2 * sheet.naturalHeight);
    if (!Number.isFinite(cellRatio) || cellRatio < 0.9 || cellRatio > 1.1) return;

    function icon(name) {
      const element = document.createElement('span');
      element.className = 'matcha-icon matcha-icon--' + name;
      element.style.setProperty('--matcha-cell-ratio', String(cellRatio));
      element.setAttribute('aria-hidden', 'true');
      return element;
    }

    const toolbar = {
      attachImages: 'add',
      shareEditor: 'share',
      pinEditor: 'pin',
      lockEditor: 'lock',
      deleteEditor: 'delete',
      labelEditor: 'label',
      closeEditor: 'close',
      closeDialog: 'close'
    };

    for (const [id, name] of Object.entries(toolbar)) {
      document.getElementById(id)?.replaceChildren(icon(name));
    }

    const newNote = document.getElementById('newNoteBtn');
    newNote?.querySelector(':scope > svg')?.replaceWith(icon('add'));
    document.getElementById('emptyNewBtn')?.prepend(icon('add'), ' ');

    const statusIcons = new Map([
      ['Pinned', 'pin'],
      ['Locked', 'lock'],
      ['Shared', 'share']
    ]);

    function decorateCard(card) {
      for (const status of card.querySelectorAll('.card-indicators > span[title]')) {
        const name = statusIcons.get(status.title);
        if (name && !status.querySelector('.matcha-icon')) {
          status.replaceChildren(icon(name));
        }
      }

      const open = card.querySelector('.card-bottom > span:last-child');
      if (open?.textContent.trim() === 'Open →') {
        open.classList.add('matcha-card-open');
        open.replaceChildren('Open', icon('open'));
      }
    }

    notes.querySelectorAll(':scope > .note-card').forEach(decorateCard);
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && node.matches('.note-card')) {
            decorateCard(node);
          }
        }
      }
    }).observe(notes, { childList: true });
  }, { once: true });

  sheet.src = '/assets/img/matcha-note-icons.webp';
})();
