// v5-device.js: plays the drawn device screens (the company cards' pictures, Figma page "24 Device showcase"; Lewis, 1 Dec
// 2026). Before You Pay's v5-live.js is the reference: the same loop, the same .live / .on / .lv-reset classes. When Before
// You Pay's shared device part lands, this gives way to its script.
// Each picture ([data-device]) plays only while it is on screen: its pieces (.lv-rise) rise in top to bottom, 140 ms apart;
// a button (.lv-tap) is tapped; the device floats (CSS, under .live). One loop is 6 s, then it fades and plays again. Every
// loop stops when it leaves the screen. Off for reduced motion and ?motion=off; without JS, or when it is off, the screens
// show finished (the hidden states in the page's CSS apply only under .live).
(function () {
  var calm = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || /[?&]motion=off\b/.test(location.search);
  if (calm || !('IntersectionObserver' in window)) return;
  var CYCLE = 6000, FADE = 450, START = 300, GAP = 140, BEFORE_TAP = 500, AFTER_TAP = 700, STAGGER = 350;

  // one loop: steps [{el, at}] shown in time, held, faded, then played again; host gets .live while it runs
  function Loop(host, steps, wait) {
    var timers = [], on = false, later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var play = function () {
      steps.forEach(function (s) { s.el.classList.remove('on'); });
      host.classList.remove('lv-reset');
      steps.forEach(function (s) { later(function () { s.el.classList.add('on'); }, s.at); });
      later(function () { host.classList.add('lv-reset'); later(play, FADE); }, CYCLE);
    };
    return {
      start: function () { if (on) return; on = true; host.classList.add('live'); later(play, wait); },
      stop: function () { if (!on) return; on = false; timers.forEach(clearTimeout); timers = []; host.classList.remove('live', 'lv-reset'); steps.forEach(function (s) { s.el.classList.remove('on'); }); },
    };
  }

  [].forEach.call(document.querySelectorAll('[data-device]'), function (pic, n) {
    var steps = [], at = START;
    [].forEach.call(pic.querySelectorAll('.lv-rise, .lv-tap'), function (el) {
      var tap = el.classList.contains('lv-tap');
      if (tap) at += BEFORE_TAP;
      steps.push({ el: el, at: at });
      at += tap ? AFTER_TAP : GAP;
    });
    var loop = Loop(pic, steps, (n % 3) * STAGGER);   // neighbours start a moment apart, so a row of cards never plays in step
    new IntersectionObserver(function (es) { if (es[es.length - 1].isIntersecting) loop.start(); else loop.stop(); }, { threshold: 0.3 }).observe(pic);
  });
})();
