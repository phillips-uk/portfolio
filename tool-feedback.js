// "Was this report useful?" at the end of "Why there's no AI in this check" on the Website Check and Google Ads Check
// reports (Lewis, 4 Dec 2026, option A: a quiet line, no box; Figma "V5 Report feedback"). Ask, then an optional form in
// place, then thanks. The Worker side is cloudflare/src/tool-feedback.js.
// Each tool's script announces the report on show with a 'phillips:report' event; demo reports get no card.
(function () {
  var card = document.getElementById('fb');
  if (!card || !window.fetch) return;
  var tool = card.getAttribute('data-tool');
  var preview = document.body.getAttribute('data-preview') === '1';
  var ask = card.querySelector('.fb-ask'), form = card.querySelector('.fb-form'), thanks = card.querySelector('.fb-thanks');
  var status = form.querySelector('.fb-status'), first = form.querySelector('label[for="fb-comment"]'), send = form.querySelector('button[type="submit"]');
  var ASKED = { yes: 'What helped most?', no: 'What was missing?' };
  var report = null, useful = null;
  var $ = function (id) { return document.getElementById(id); };
  var remember = function (v) { try { localStorage.setItem('fb:' + report, v); } catch (e) { /* private mode: fine */ } };
  var recall = function () { try { return localStorage.getItem('fb:' + report); } catch (e) { return null; } };

  function show(which, focus) {
    ask.hidden = which !== 'ask'; form.hidden = which !== 'form'; thanks.hidden = which !== 'thanks';
    if (focus) { var h = (which === 'form' ? form : thanks).querySelector('h3'); if (h) h.focus({ preventScroll: true }); }
  }
  function choose(v) { useful = v; first.textContent = ASKED[v]; }
  function track(event, params) {
    if (preview) return;
    window.dataLayer = window.dataLayer || [];
    var o = { event: event, tool: tool };
    for (var k in params || {}) o[k] = params[k];
    window.dataLayer.push(o);
  }
  function post(body) {
    body.tool = tool; body.report = report; body.useful = useful;
    return fetch('/tools/feedback', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(d.error || 'That didn’t send. Please try again.');
          return d;
        });
      });
  }

  document.addEventListener('phillips:report', function (e) {
    var d = e.detail || {};
    if (d.tool !== tool) return;
    if (d.sample || !/^[a-f0-9]{32}$/.test(d.id || '')) { card.hidden = true; report = null; return; }
    if (d.id === report) return;
    report = d.id; form.reset(); status.textContent = '';
    var was = recall();
    card.hidden = false;
    if (was === 'sent') show('thanks');
    else if (was === 'yes' || was === 'no') { choose(was); show('form'); }
    else show('ask');
  });

  ask.addEventListener('click', function (e) {
    var b = e.target.closest('[data-useful]');
    if (!b || !report) return;
    choose(b.getAttribute('data-useful'));
    remember(useful);
    show('form', true);
    track('report_feedback', { useful: useful });
    post({ step: 'choice' }).catch(function () { /* the click is kept quietly; the form still works */ });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!report || !useful) return;
    send.disabled = true; status.textContent = 'Sending…';
    post({ step: 'details', comment: $('fb-comment').value, name: $('fb-name').value, email: $('fb-email').value, quote: $('fb-quote').checked, website: $('fb-website').value })
      .then(function () { remember('sent'); status.textContent = ''; show('thanks', true); track('report_feedback_sent', { useful: useful, quote: $('fb-quote').checked }); })
      .catch(function (err) { status.textContent = err.message; })
      .then(function () { send.disabled = false; });
  });
})();
