'use strict';

(() => {
  const form = document.getElementById('profileNotebookForm');
  if (!form || typeof FormDataEvent !== 'function') return;

  const input = document.getElementById('profileAvatar');
  const current = document.getElementById('profilePhotoCurrent');
  const preview = document.getElementById('profilePhotoPreview');
  const status = document.getElementById('profilePhotoStatus');
  const feedback = document.getElementById('profilePhotoError');
  const save = document.getElementById('profileSave');
  const maxBytes = 3 * 1024 * 1024;

  let acceptedFile = null;
  let previewUrl = null;
  let selection = 0;
  let checking = false;

  async function hasAllowedHeader(file) {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const matches = (offset, header) => header.every((byte, index) => bytes[offset + index] === byte);

    return matches(0, [0xff, 0xd8, 0xff]) ||
      matches(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
      (matches(0, [0x52, 0x49, 0x46, 0x46]) && matches(8, [0x57, 0x45, 0x42, 0x50]));
  }

  function showError(message) {
    feedback.textContent = message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;

    // Keep a file only once it has passed validation and preview decoding.
    input.value = '';
    const attempt = ++selection;
    checking = true;
    save.disabled = true;
    showError('');
    let candidateUrl = null;

    try {
      if (file.size > maxBytes) {
        showError('Choose an image up to 3 MB.');
        return;
      }

      const isAllowed = await hasAllowedHeader(file);
      if (attempt !== selection) return;
      if (!isAllowed) {
        showError('Choose a valid JPG, PNG or WebP image.');
        return;
      }

      candidateUrl = URL.createObjectURL(file);
      const candidate = new Image();
      candidate.src = candidateUrl;
      await candidate.decode();
      if (attempt !== selection) return;

      preview.src = candidateUrl;
      preview.hidden = false;
      current.hidden = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = candidateUrl;
      candidateUrl = null;
      acceptedFile = file;
      status.textContent = 'Preview ready. Select Save changes to update your photo.';
    } catch {
      if (attempt === selection) showError('This image could not be opened. Choose another JPG, PNG or WebP.');
    } finally {
      if (candidateUrl) URL.revokeObjectURL(candidateUrl);
      if (attempt === selection) {
        checking = false;
        save.disabled = false;
      }
    }
  });

  form.addEventListener('submit', event => {
    if (checking) event.preventDefault();
  });

  form.addEventListener('formdata', event => {
    if (acceptedFile) event.formData.set(input.name, acceptedFile);
    else event.formData.delete(input.name);
  });

  window.addEventListener('pagehide', event => {
    if (!event.persisted && previewUrl) URL.revokeObjectURL(previewUrl);
  });
})();