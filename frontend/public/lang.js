// Set the saved language before the first paint (screen readers, hyphenation). A file, not inline, so the
// Content-Security-Policy can forbid inline scripts.
(function () {
  try {
    var d = document.documentElement;
    var l = localStorage.getItem('pf.lang');
    if (l === 'en' || l === 'te' || l === 'hi') d.lang = l;
  } catch { /* private mode */ }
})();
