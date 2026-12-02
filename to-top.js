// Back to the top (1 Dec 2026, Figma "V5 Back to top" on 03 Components): the long free tool reports get a round button,
// fixed bottom right, once the visitor is one and a half screens past the top. With a report showing, "the top" is the
// report's heading ("Your website report" / "Your Google Ads report", just under the fixed header, where a finished check
// lands), not the empty form above it; before a report, it is the page top. Keyboard focus moves to that heading too.
// The button starts hidden in the HTML, so a page served before this script loads never shows an unstyled one.
// Styles: .to-top in tools.css.
(function () {
  var b = document.getElementById('to-top');
  if (!b) return;
  b.hidden = false;
  var on = false, queued = false;
  function report() { var r = document.getElementById('report'); return r && !r.hidden ? r : null; }
  // Where the button takes the visitor, as a scroll position, and the heading that gets focus there
  function target() {
    var r = report(), head = r && r.querySelector('.rep-head');
    if (!head) return { y: 0, focus: document.querySelector('main h1') };
    var bar = document.querySelector('.vhd, .site-header'), off = (bar ? bar.getBoundingClientRect().height : 64) + 24;
    return { y: Math.max(0, head.getBoundingClientRect().top + window.scrollY - off), focus: r.querySelector('.rep-head h2') };
  }
  function check() {
    queued = false;
    var want = window.scrollY > target().y + window.innerHeight * 1.5;
    if (want !== on) { on = want; b.classList.toggle('on', on); }
  }
  function soon() { if (!queued) { queued = true; window.requestAnimationFrame(check); } }
  window.addEventListener('scroll', soon, { passive: true });
  window.addEventListener('resize', soon);
  b.addEventListener('click', function () {
    var t = target(), still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: t.y, behavior: still ? 'auto' : 'smooth' });
    var h = t.focus;
    if (h) {
      if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
      try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); }
    }
  });
  check();
})();
