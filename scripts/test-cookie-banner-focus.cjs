'use strict';
// The cookie banner never hides what has the keyboard focus (WCAG 2.4.11; 24 Dec 2026, Lewis: "Prepare the fix"). The other
// page checks serve the files without /consent.js, which the Worker adds, so they never see the banner. This one adds it, then
// presses Tab through each page, and Shift+Tab back, with real key presses at six screen sizes (the last two are a phone held sideways and a laptop page at 400% zoom), and fails if:
//   1. a focused part, or its ring, is behind the banner (a part taller than the room left must show its top);
//      and the banner must be back on screen when the focus is in it;
//   2. the last footer line can't scroll clear of the banner;
//   3. scrolling away from a field and then a phone's own bar sliding in (a resize), leaving the tab or turning the screen pulls the page back to it,
//      or turning it leaves a field in use behind a bar, or a field the browser left above the screen isn't brought back into view (Safari going backwards);
//   4. any of the room is left behind once No thanks, Accept all or Save choices is pressed.
// Local and free: nothing leaves this Mac but the pages' own font and tag requests, which are blocked.
//   node scripts/test-cookie-banner-focus.cjs [--root <folder>] [/page ...]
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
const { spawn } = require('child_process');
const args = process.argv.slice(2), ri = args.indexOf('--root');
const ROOT = ri >= 0 ? path.resolve(args.splice(ri, 2)[1]) : path.join(__dirname, '..');
const PAGES = args.length ? args : ['/', '/web-design/', '/guides/', '/guides/google-ads-audit-checklist/', '/website-check/', '/google-ads-audit', '/privacy/'];
const T = { '/website-check/': 'cloudflare/private/website-check.html', '/google-ads-audit': 'cloudflare/private/google-ads-check.html' };
const SIZES = [[1440, 900], [768, 1024], [375, 812], [320, 568], [812, 375], [320, 256]];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// The live contact form also has Cloudflare's spam check (Turnstile), which never loads here: a frame from another site in a closed shadow root,
// so the page only ever sees its outer <div> focused and :focus-visible doesn't match. This stands in for it.
const STAND_IN = `<script>(() => { const f = document.querySelector('#contact form, form'); if (!f) return; const d = document.createElement('div'); d.id = 'spam-check-stand-in'; d.style.height = '70px'; f.append(d); d.attachShadow({ mode: 'closed' }).innerHTML = '<iframe src="http://localhost:' + location.port + '/__frame" style="height:65px"></iframe>'; })()</script>`;

const server = http.createServer((q, a) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  if (p === '/__frame') { a.writeHead(200, { 'Content-Type': 'text/html' }); a.end('<button>Check</button> <a href="#">Help</a>'); return; }
  let f = path.join(ROOT, T[p] || p);
  try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch { /* 404 below */ }
  fs.readFile(f, (e, b) => {
    const type = TYPES[path.extname(f)] || 'text/html';
    a.writeHead(e ? 404 : 200, { 'Content-Type': type });
    a.end(!e && type === 'text/html' ? String(b).replace('</body>', STAND_IN + '<script src="/consent.js" defer></script></body>') : b);
  });
});

// in the page: is the focused part behind the banner?
const LOOK = `(() => { const el = document.activeElement, card = document.querySelector('.ph-cc-card');
  if (!el || el === document.body) return { none: true };
  if (el.closest('.ph-cc')) return { banner: true, shown: !el.closest('.is-aside') };
  const r = el.getBoundingClientRect(), c = card.getBoundingClientRect(), room = c.top;
  const beside = r.right + 4 <= c.left || r.left - 4 >= c.right;
  const aside = !!card.closest('.is-aside');   // stepped aside: nothing covers the part, so it only has to show its top on screen
  const tall = r.height > room - 90, ok = aside ? c.top >= innerHeight && (r.bottom + 4 <= innerHeight + .5 || r.top + 24 < innerHeight) : beside || (tall ? r.top + 24 < c.top : r.bottom + 4 <= c.top + .5);
  return { ok, fixed: getComputedStyle(el).position === 'fixed', who: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' "' + (el.textContent || el.name || '').trim().slice(0, 30) + '"', by: Math.round(r.bottom + 4 - c.top) }; })()`;

async function size([W, H], port, fails) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-focus-'));
  const proc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  try {
    const pf = path.join(dir, 'DevToolsActivePort');
    for (let i = 0; i < 300 && !fs.existsSync(pf); i++) await sleep(100);
    await sleep(200);
    const tab = (await (await fetch(`http://127.0.0.1:${fs.readFileSync(pf, 'utf8').split('\n')[0]}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let id = 0; const wait = new Map();
    ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)(d.result || d); wait.delete(d.id); } });
    const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
    const tabKey = async back => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: back ? 8 : 0 }); };
    await send('Page.enable'); await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*googletagmanager*', '*google.com*', '*gstatic*', '*googleapis*', '*cloudflareinsights*'] });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 });
    const open = async p => { await send('Network.clearBrowserCookies'); await send('Page.navigate', { url: `http://127.0.0.1:${port}${p}` }); for (let i = 0; i < 100; i++) { await sleep(100); if (await ev(`document.readyState === 'complete' && !!document.querySelector('.ph-cc-card')`)) return; } throw new Error(`${W} ${p}: the banner never showed`); };
    for (const p of PAGES) {
      await open(p);
      let n = 0, bad = [];
      for (const back of [false, true]) {
        for (let i = 0; i < 250; i++) {
          await tabKey(back); const v = await ev(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(${LOOK}))))`);
          if (v.none) break;
          if (v.banner) { if (!v.shown) bad.push('the banner is not back on screen when it has the focus'); if (back) continue; break; }
          n++; if (!v.ok) bad.push(`${v.who} by ${v.by}px${back ? ' (going back)' : ''}`);
        }
      }
      if (n < 10) bad.push(`only ${n} parts reached`);
      const end = await ev(`(() => { scrollTo(0, 1e6); const e = [...document.querySelectorAll('#site-footer *')].filter(x => !x.children.length && x.textContent.trim() && x.getClientRects().length).pop(); return Math.round(e.getBoundingClientRect().bottom - document.querySelector('.ph-cc-card').getBoundingClientRect().top); })()`);
      if (end > 0) bad.push(`the last footer line stays ${end}px behind the banner`);
      console.log(`${W}x${H} ${p}: ${n} stops, ${bad.length} hidden${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
      if (bad.length) fails.push(`${W} ${p}`);
    }
    // from Phillips Group's test (phillips-group main e600050, 24 Dec 2026), which found both faults; leaving the tab added here
    {
      const bad = [], metrics = h => send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: W < 768 });
      await open('/'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });   // or a fresh headless page sends no focus events
      const seen = await ev(`(async () => { const f = document.getElementById('f-name'); scrollTo(0, 1e6); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' })); f.focus({ preventScroll: true }); await new Promise(r => setTimeout(r, 200)); const b = f.getBoundingClientRect(); return b.top >= document.querySelector('.vhd').getBoundingClientRect().bottom && b.bottom <= Math.min(innerHeight, document.querySelector('.ph-cc-card').getBoundingClientRect().top); })()`);
      if (!seen) bad.push('a field left above the screen stays there');
      await sleep(1100); await ev('scrollTo(0, 0)');
      await metrics(H - 60); await sleep(300);
      const y = await ev('scrollY'); if (y) bad.push(`the browser's own bar pulled the page back by ${y}px`);
      await metrics(H); await sleep(1100); await ev('scrollTo(0, 0)');
      await ev(`dispatchEvent(new Event('blur'))`); await sleep(200);
      const y2 = await ev('scrollY'); if (y2) bad.push(`leaving the tab pulled the page back by ${y2}px`);
      await sleep(1100); await ev('scrollTo(0, 0)');
      await send('Emulation.setDeviceMetricsOverride', { width: H, height: W, deviceScaleFactor: 1, mobile: W < 768 }); await sleep(300);
      const y3 = await ev('scrollY'); if (y3) bad.push(`turning the screen pulled the page back by ${y3}px`);
      await metrics(H); await sleep(1300);
      // turning, from Phillips Group's test (main 8298ad1): a field on screen stays clear; one just off screen, above or below, isn't gone back
      // to. A turn moves everything anyway, so for the second only scrolling our own code asks for counts.
      const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: W < 768 }), TH = W > 1000 ? H : W;   // a desktop window is made narrower instead
      const field = `document.getElementById('f-name')`;
      await ev(`document.activeElement.blur(); ${field}.focus(); 0`); await sleep(1300); await size(H, TH); await sleep(500);
      const near = await ev(`(() => { const b = ${field}.getBoundingClientRect(), c = document.querySelector('.ph-cc'), low = c.matches('.is-aside') ? innerHeight : c.firstChild.getBoundingClientRect().top; return b.top >= document.querySelector('.vhd').getBoundingClientRect().bottom && b.bottom <= low; })()`);
      if (!near) bad.push('turning the screen left the field in use behind a bar');
      await ev(`window.__by = 0; { const by = window.scrollBy.bind(window); window.scrollBy = (x, y) => { __by += Math.abs(y); by(x, y); }; } 0`);
      for (const [side, to] of [['above', 'b.bottom + 40'], ['below', 'b.top - innerHeight - 40']]) {
        await size(W, H); await sleep(1300);
        await ev(`document.activeElement.blur(); ${field}.focus(); 0`); await sleep(1300);
        await ev(`{ const b = ${field}.getBoundingClientRect(); scrollTo({ top: scrollY + ${to}, behavior: 'instant' }); } 0`); await sleep(300);
        const off = await ev(`(() => { const b = ${field}.getBoundingClientRect(); __by = 0; return document.activeElement === ${field} && (b.bottom < 0 || b.top > innerHeight); })()`);
        await size(H, TH); await sleep(500);
        const by = await ev('__by');
        if (!off) bad.push(`the field was not just ${side} the screen, so that turn was not tested`); else if (by) bad.push(`turning the screen pulled the page ${Math.round(by)}px back to a field just ${side} it`);
      }
      await size(W, H);
      console.log(`${W}x${H} scrolled away from a field: ${bad.length ? bad.join('; ') : 'stays put'}`);
      if (bad.length) fails.push(`${W} scrolled away`);
      await send('Emulation.setFocusEmulationEnabled', { enabled: false });
    }
    for (const how of ['No thanks', 'Accept all', 'Save choices']) {
      await open(PAGES[0]);
      const left = await ev(`(async () => { const b = t => [...document.querySelectorAll('.ph-cc-btn')].find(x => x.textContent === t); if (${JSON.stringify(how)} === 'Save choices') b('Preferences').click(); b(${JSON.stringify(how)}).click(); await new Promise(r => setTimeout(r, 200)); dispatchEvent(new Event('resize')); return [document.querySelectorAll('.ph-cc').length, document.documentElement.style.scrollPaddingBottom, document.getElementById('site-footer').style.paddingBottom, document.documentElement.classList.contains('ph-cc-on') ? 'on' : ''].join('|'); })()`);
      if (left !== '0|||') { fails.push(`${W} ${how}`); console.log(`${W}x${H} ${how}: room left behind (${left})`); }
    }
    ws.close();
  } finally { proc.kill(); await sleep(300); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const fails = [];
  await Promise.all(SIZES.map(s => size(s, server.address().port, fails)));
  server.close();
  console.log(fails.length ? `FAIL: ${fails.length}` : 'ok: nothing with the keyboard focus sits behind the cookie banner');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
