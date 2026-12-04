'use strict';

(() => {
  const form = document.getElementById('paperPreferencesForm');
  if (!form) return;

  const stage = document.getElementById('paperPreviewStage');
  const note = document.getElementById('paperPreviewNote');
  const colorName = document.getElementById('paperColorName');
  const preview = document.getElementById('paperPreview');
  const toggle = document.getElementById('paperPreviewToggle');
  const narrow = window.matchMedia('(max-width: 800px)');
  let mobilePreviewOpen = false;

  function updatePreview() {
    const theme = form.elements.namedItem('theme').value;
    const font = form.elements.namedItem('font_size').value;
    const color = form.querySelector('input[name="note_color"]:checked');

    stage.dataset.previewTheme = theme;
    note.dataset.previewFont = font;
    note.classList.remove('note-' + note.dataset.previewColor);
    note.classList.add('note-' + color.value);
    note.dataset.previewColor = color.value;
    note.style.setProperty('--prefs-swatch', color.dataset.colorHex);
    colorName.textContent = color.dataset.colorName;
  }

  function updateDisclosure() {
    const expanded = !narrow.matches || mobilePreviewOpen;
    preview.hidden = !expanded;
    toggle.hidden = !narrow.matches;
    toggle.setAttribute('aria-expanded', String(expanded));
  }

  form.addEventListener('change', updatePreview);
  toggle.addEventListener('click', () => {
    mobilePreviewOpen = !mobilePreviewOpen;
    updateDisclosure();
  });
  narrow.addEventListener('change', updateDisclosure);
  window.addEventListener('pageshow', updatePreview);

  updatePreview();
  updateDisclosure();
})();