/* Loaded in <head> (not deferred) so the saved theme is applied before first paint — prevents a light/dark flash. */
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('tripfare:settings') || '{}');
    var t = s.theme || 'auto';
    if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* storage blocked: fall back to light */ }
})();
