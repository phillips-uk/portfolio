// The four folded industry pages 301 to their cards on the Free checks hub (13 Dec 2026). Run: node cloudflare/test/folded.test.mjs
import assert from 'node:assert/strict';
import { foldedTo } from '../src/folded.js';

for (const k of ['trades', 'clinics', 'shopify', 'home-improvements'])
  for (const p of [`/free-checks/${k}`, `/free-checks/${k}/`, `/free-checks/${k}/index.html`, `/free-checks/${k}.html`])
    assert.equal(foldedTo(p), `/free-checks/#${k}`, p);
for (const p of ['/free-checks', '/free-checks/', '/free-checks/trades/extra', '/free-checks/tradesx', '/', '/guides/'])
  assert.equal(foldedTo(p), null, p);
console.log('folded: all passed');
