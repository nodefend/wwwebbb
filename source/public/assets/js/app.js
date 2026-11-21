'use strict';
(() => {
  const mobileMenu = document.getElementById('mobileMenu');
  const sidebar = document.getElementById('sidebar');
  if (mobileMenu && sidebar) {
    mobileMenu.addEventListener('click', () => sidebar.classList.toggle('sidebar-open'));
    document.addEventListener('click', (e) => {
      if (!sidebar.contains(e.target) && !mobileMenu.contains(e.target)) sidebar.classList.remove('sidebar-open');
    });
  }
  const preferences = document.getElementById('preferencesForm');
  preferences?.querySelectorAll('input[name="theme"]').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) document.documentElement.dataset.theme = input.value;
    });
  });
  const colorPreview = document.getElementById('defaultColorPreview');
  const colorPreviewName = document.getElementById('defaultColorName');
  preferences?.querySelectorAll('input[name="note_color"]').forEach(input => {
    input.addEventListener('change', () => {
      if (!input.checked || !colorPreview) return;
      colorPreview.className = 'default-note-preview note-' + input.value;
      if (colorPreviewName) colorPreviewName.textContent = input.dataset.colorName || input.value;
    });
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
