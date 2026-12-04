'use strict';

(() => {
  const button = document.querySelector('.lake-workspace #newNoteBtn');
  const ring = button?.querySelector('.lake-ripple');
  if (!ring?.animate) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let ripple;

  button.addEventListener('click', () => {
    if (reducedMotion.matches) return;

    ripple?.cancel();
    ripple = ring.animate(
      [
        { opacity: 0.75, transform: 'scale(.78, .65)' },
        { opacity: 0, transform: 'scale(1.5, 1.75)' }
      ],
      { duration: 460, easing: 'ease-out' }
    );
  });
})();