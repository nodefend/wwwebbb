'use strict';

(() => {
  const root = document.querySelector('.login-open-book');
  if (!root) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionButton = root.querySelector('.login-motion-toggle');
  const surfaces = root.querySelectorAll('[data-login-tilt]');
  let paused = false;

  const canAnimate = () => !paused && !reducedMotion.matches;
  const clamp = value => Math.max(-1, Math.min(1, value));

  function resetTilt(face) {
    face.style.removeProperty('--login-tilt-x');
    face.style.removeProperty('--login-tilt-y');
  }

  function updateMotionButton() {
    root.classList.toggle('is-motion-paused', paused);
    if (motionButton) {
      const label = paused ? 'Resume motion' : 'Pause motion';
      motionButton.hidden = reducedMotion.matches;
      motionButton.setAttribute('aria-label', label);
      motionButton.title = label;
    }
    if (!canAnimate()) {
      root.querySelectorAll('[data-login-face]').forEach(resetTilt);
    }
  }

  motionButton?.addEventListener('click', () => {
    paused = !paused;
    updateMotionButton();
  });
  reducedMotion.addEventListener('change', updateMotionButton);
  updateMotionButton();

  surfaces.forEach(surface => {
    const face = surface.querySelector('[data-login-face]');
    if (!face) return;

    function tilt(event) {
      if (event.pointerType !== 'mouse' || !canAnimate() ||
          face.classList.contains('is-turning') || face.querySelector('input:focus')) {
        resetTilt(face);
        return;
      }

      const bounds = surface.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      const x = clamp(2 * (event.clientX - bounds.left) / bounds.width - 1);
      const y = clamp(2 * (event.clientY - bounds.top) / bounds.height - 1);
      face.style.setProperty('--login-tilt-x', `${(-y * 5).toFixed(2)}deg`);
      face.style.setProperty('--login-tilt-y', `${(x * 5).toFixed(2)}deg`);
    }

    surface.addEventListener('pointerenter', tilt);
    surface.addEventListener('pointermove', tilt);
    surface.addEventListener('pointerleave', () => resetTilt(face));
    surface.addEventListener('pointercancel', () => resetTilt(face));
    surface.addEventListener('focusin', event => {
      if (event.target.matches('input')) resetTilt(face);
    });
  });

  const password = root.querySelector('#login-password');
  const passwordButton = root.querySelector('.login-password-toggle');

  if (password && passwordButton) {
    passwordButton.addEventListener('click', () => {
      const show = password.type === 'password';
      const label = show ? 'Hide password' : 'Show password';
      password.type = show ? 'text' : 'password';
      passwordButton.classList.toggle('is-lit', show);
      passwordButton.setAttribute('aria-label', label);
      passwordButton.title = label;
    });
    passwordButton.hidden = false;
  }

  const card = root.querySelector('.auth-card');
  const registerLink = root.querySelector('.login-register-link');
  if (!card || !registerLink) return;

  let turnTimer = null;

  registerLink.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey || !canAnimate() ||
        (registerLink.target && registerLink.target !== '_self')) {
      return;
    }

    event.preventDefault();
    if (turnTimer !== null) return;

    resetTilt(card);
    card.classList.add('is-turning');
    turnTimer = window.setTimeout(() => window.location.assign(registerLink.href), 240);
  });

  window.addEventListener('pageshow', () => {
    window.clearTimeout(turnTimer);
    turnTimer = null;
    card.classList.remove('is-turning');
    resetTilt(card);
  });
})();
