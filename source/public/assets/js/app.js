'use strict';
(() => {
  const mobileMenu = document.getElementById('mobileMenu');
  const sidebar = document.getElementById('sidebar');
  if (mobileMenu && sidebar) {
    function setMenu(open, returnFocus = false) {
      sidebar.classList.toggle('sidebar-open', open);
      mobileMenu.setAttribute('aria-expanded', String(open));
      mobileMenu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) (sidebar.querySelector('[aria-current="page"]') || sidebar.querySelector('a')).focus();
      if (returnFocus) mobileMenu.focus();
    }
    mobileMenu.addEventListener('click', () => setMenu(!sidebar.classList.contains('sidebar-open')));
    document.addEventListener('click', event => {
      if (sidebar.classList.contains('sidebar-open') &&
          !sidebar.contains(event.target) && !mobileMenu.contains(event.target)) {
        setMenu(false, sidebar.contains(document.activeElement));
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && sidebar.classList.contains('sidebar-open')) {
        setMenu(false, true);
      }
    });
    matchMedia('(max-width: 700px)').addEventListener('change', event => {
      if (!event.matches) setMenu(false);
    });
  }
  const preferences = document.getElementById('preferencesForm');
  preferences?.querySelectorAll('input[name="theme"]').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) document.documentElement.dataset.theme = input.value;
    });
  });
  const colorPicker = document.getElementById('noteColorPicker');
  const colorPreview = document.getElementById('defaultColorPreview');
  const colorPreviewName = document.getElementById('defaultColorName');
  const colorPreviewHex = document.getElementById('defaultColorHex');
  const colorStatusPrefix = document.getElementById('colorStatusPrefix');
  const colorInputs = preferences?.querySelectorAll('input[name="note_color"]') || [];
  const showColorStatus = (input, previewing = false) => {
    if (!input) return;
    if (colorPreview) colorPreview.className = 'color-status-swatch color-dot note-' + input.value;
    if (colorPreviewName) colorPreviewName.textContent = input.dataset.colorName || input.value;
    if (colorPreviewHex) colorPreviewHex.textContent = input.dataset.colorHex || '';
    if (colorStatusPrefix) colorStatusPrefix.textContent = previewing ? 'Đang xem:' : 'Đang chọn:';
  };
  colorInputs.forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) showColorStatus(input);
    });
  });
  colorPicker?.addEventListener('mouseover', (event) => {
    const choice = event.target.closest('.color-choice');
    const input = choice?.querySelector('input[name="note_color"]');
    if (input) showColorStatus(input, true);
  });
  colorPicker?.addEventListener('focusin', (event) => {
    const input = event.target.closest('input[name="note_color"]');
    if (input) showColorStatus(input, true);
  });
  colorPicker?.addEventListener('mouseleave', () => {
    showColorStatus(preferences?.querySelector('input[name="note_color"]:checked'));
  });
  document.querySelectorAll('form[action="/logout.php"]').forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      sessionStorage.removeItem('nep_user');
      sessionStorage.removeItem('nep_mode');
      localStorage.removeItem('nep_last_user');
      try {
        await new Promise((resolve) => {
          const req = indexedDB.deleteDatabase('nep_note_cache');
          req.onsuccess = resolve; req.onerror = resolve; req.onblocked = resolve;
        });
      } catch (_) {}
      form.submit();
    });
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
