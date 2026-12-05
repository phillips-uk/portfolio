// The Monday Brief issue page (5 Dec 2026, Figma "PX Brief · Issue · 375"): on phones each change's four parts
// (What's new, What it means, What it could affect in your account, What to watch for) fold behind their headings, so a
// card is its title, its "In short" line and four headings to tap. The Worker writes each part as an open <details>
// (cloudflare/src/brief.js itemHtml), so without this script, and on tablets and computers, all four sit open; there the
// headings don't fold.
(function () {
  var parts = document.querySelectorAll('details.bi-tile');
  if (!parts.length || !window.matchMedia) return;
  var phone = window.matchMedia('(max-width: 760px)');
  function fit() { for (var i = 0; i < parts.length; i++) parts[i].open = !phone.matches; }
  fit();
  if (phone.addEventListener) phone.addEventListener('change', fit); else if (phone.addListener) phone.addListener(fit);
  document.addEventListener('click', function (e) {
    var head = e.target.closest && e.target.closest('details.bi-tile > summary');
    if (head && !phone.matches) e.preventDefault();
  });
})();
