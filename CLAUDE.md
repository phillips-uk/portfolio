# phillips-uk.com — project rules

Lewis Phillips's portfolio and tools site. Full history, standards and design workflow live in Obsidian: `01_Phillips/03_Portfolio/phillips-uk.com — Web Build.md` (read it before larger changes) and `01_Phillips/Phillips. Design System.md`.

> Long reference sections live in `docs/claude/`. A stub below says when to read one; read it before doing that kind of work. Every rule in a stub still applies.

## Scope

This repo is the main Phillips. business: phillips-uk.com, the admin (`/admin`: clients, the prospects sales funnel, invite links) and the private pages (rate card, Search Desk demo, prospect prototypes). Its notes are in the vault under `01_Phillips/`. Search Desk itself, Before You Pay, The Director's Office, Index Point (`CODE/indexpoint`) and Phillips Group are separate repos with their own sessions: don't edit them from here. The `/desk` route only forwards to the Search Desk Worker. Rules for every project: `~/.claude/CLAUDE.md`.

**Before any setup task** (accounts, Search Console, Bing, GA4, listings, automations), read vault `01_Phillips/00_Phillips. Setup Map.md`: it records what is already done and under which sign-in. Update it when anything changes.

Lewis reviews changes on the live site, so after a change: commit, push `main`, then deploy (below).

## Cost rule (hard limit)

Stay inside free tiers. Never enable a paid service, change a plan, buy anything, or run something billed per use (a real audit calls Claude, OpenAI or PageSpeed Insights) without telling Lewis the possible cost and getting a yes first. Dry-run flags are not proof of zero cost.

## Hosting and deploy

**The site runs on a Cloudflare Worker (`phillips-uk`, account `9cd423eee8986ecc6f22f6fa3a17878b`, same as Before You Pay) since 2026-10-20. Netlify is suspended, so never run `netlify deploy`.**

Pushing to GitHub does **not** deploy. After pushing `main`, deploy from the repo root:

```bash
CLOUDFLARE_ACCOUNT_ID=9cd423eee8986ecc6f22f6fa3a17878b npx wrangler deploy
```

**Release lock (Lewis, 25 Dec 2026):** a release is refused unless this checkout is exactly the newest `origin/main` (`scripts/release-lock.mjs`, run by the `build` command in `wrangler.jsonc`; it does nothing under `wrangler dev`).
Nobody takes the lock out to get a release through: commit, merge into `main`, push, then release.

Then check `https://www.phillips-uk.com/` returns 200 and `/audit` 301s to `/google-ads-audit` (the free tools are public again since 16 Nov 2026).

- `wrangler.jsonc`: Worker config. `run_worker_first: true`, R2 binding `BLOBS` (bucket `phillips-blobs`), queue `phillips-jobs`, custom domains `www.phillips-uk.com` and `phillips-uk.com`.
- `cloudflare/src/worker.js`: router. Apex to www and http to https redirects, `/audit` redirects, `/auth/callback`, `/r/:id`, `/.netlify/functions/<name>`, then static assets.
- `cloudflare/src/netlify-adapter.js`: runs `netlify/functions/*.js` unchanged (copied from Before You Pay).
- `cloudflare/src/shims/netlify-blobs.cjs`: `@netlify/blobs` replaced by R2 (store name becomes a key prefix).
- **Background functions** (`*-background`) are queued and return 202. The consumer never retries, so a paid API call is never repeated.
- **New function:** add the file to `netlify/functions/` and add it to the `loaders` map in `worker.js`, or it returns 404.
- **Prospect sites from the site platform** (since 6 Dec 2026): a `PAGES` entry in `cloudflare/src/rate-card.js` with `mount: '<BINDING>'` serves another Worker's site under its own address here, by invite link, with the address bar staying on phillips-uk.com (`mountedSite`). Every request under the path goes through the service binding with the `invite` parameter taken out, only the site's own `sp_` cookies, and `x-ph-invite: ok` (a live invite that opens it, or Lewis signed in to /admin) or `none`; a 403 with `x-sp-gate: closed` shows the invite's locked page; answers pass through with no GTM or banner; each page open by an invite counts as a view. First one: `/expansion-website` (Clive's Expansion demo) on `expansion-demo` through `EXPANSION_SITE`, entrypoint `MountedSite`. Deploy the site's Worker with its entrypoint before deploying this one. Test: `node --import ./cloudflare/test/html-loader.mjs cloudflare/test/mounted-site.test.mjs`. Locally: `npx wrangler dev -c wrangler.jsonc -c ~/Developer/site-platform/sites/expansion/wrangler.jsonc` plus the usual flags.
- **Offers on demo links** (live since 25 Dec 2026): a `PAGES` entry with `offer: true` (so far `/fresh-window-services`, Worker `fresh-window-services-demo` through `FRESH_WINDOWS_SITE`) gets an Offer section in New link and Edit link. The rules are `cloudflare/src/offer.js`; the offer sits on the invite and goes to the demo as `x-ph-offer` with every request (one sent by a browser is dropped). Once the client has opened the link the offer never changes, and the demo can't close before the offer ends. Lewis's own opens don't count and don't fix it. The price sentence in the form must match the demo's buy page. Add a new offer page to `OFFER_PAGES` in `admin.html` too. Test: `cloudflare/test/offer.test.mjs`.
- **Front door to the Site Platform** (live since 11 Dec 2026, version 2fa334f2): `cloudflare/src/front-door.js` sends the 23 word pages in `FRONT_PAGES` and `/_p/` to the `phillips-site` Worker through `PHILLIPS_SITE` (entrypoint `FrontSite`) and still runs `withGtm` on the pages. Off switch: `FRONT_DOOR` in that file (or var `FRONT_DOOR=off`); a page the platform can't answer falls back to today's file. `/office` is closed here (since 11 Dec 2026): the admin is our office. A page change made here reaches the platform only after `npm run phillips:pages` and a `phillips-site` deploy there. `phillips-site` deploys before this Worker. Test: `node cloudflare/test/front-door.test.mjs`.
- **Website editor in the admin** (live since 11 Dec 2026, version ec12a346, main bf314bc; its own place since stage E1, 16 Dec 2026): the **Editor** place under Publishing (`#editor`) shows a card per website, a website's pages at `#editor/<host>` (search, Changes waiting filter, the footer as its own row, Review and publish), a page at `#editor/<host>/page/<path>` and the footer at `#editor/<host>/footer`; old `#sitepage/<path>` links are rewritten to the new address. The Site place keeps Free checks and Audits (the Reports list of every free check, old audits folded under it). Words: Copy Desk `ui-admin-editor-place`. A page opens with the page in a same-origin frame (`/admin/site/frame`), its parts outlined, fields beside it (a sheet on tablets, cards on phones). `cloudflare/src/site-editor.js` is its API (`/admin/api/site/pages|page|save|publish|undo`) to the platform's RPC methods on `PHILLIPS_SITE`, passing the signed-in address as who. Words: Copy Desk `ui-admin-site-pages` and `ui-admin-site-editor-undo-preview` (Undo changes, Earlier versions with Put back that only fills the box, Computer or Phone preview; fields over 8 words or 60 characters get a growing box). **Pictures** (live 13 Dec 2026, version e66a0205, after phillips-site 5e848613): Change picture, a fit step in the spot's fixed shape (drag, Zoom), What the picture shows (required, 25 words) and earlier pictures with Put back; at Save the browser makes every shape at its width and 2x, all WebP (or all JPEG), posts them to `/admin/api/site/picture` (checked: names `<shape>-<width>.webp|jpg`, magic bytes, 1.5 MB, 12 files) and on to the platform's `sitePicture`, then saves `{ref, alt}` (or `{src, alt}` for the picture as built). Pictures live in R2 `site-pictures` and are served at `/_p/pic/` through the front door. A swapped picture needs no Figma copy. Words: Copy Desk `ui-admin-site-pictures`. Test: `node cloudflare/test/site-editor.test.mjs`. **The editor's own code is the Site Platform's** (stage E0, 16 Dec 2026): its script, styles and markup live in site-platform `src/editor/`; `admin.html` loads `/admin/site/editor.css` and `/admin/site/editor.js` (handed on from phillips-site's `/_p/editor/` over the binding by `editorAsset` in `site-editor.js`, before the sign-in, whatever the front door switch) and mounts it with `PhillipsEditor.adminAdapter(api)`, the kit helpers (`toast`, `ask`, `listRow`, `toastLink`), the Editor pane as `place`, `base: '#editor'` and the site (`host`, `initial`, `url`, `mark`); `route()` (the mount's answer) says which Editor screen an address is, so `route()` here shows the page pane full screen only for a page. Change the editor in site-platform, not here; a phillips-site deploy reaches the admin on its next load. **New pages and taking a page down** (stage E4, 17 Dec 2026): `site-editor.js` adds `/admin/api/site/newpage`, `/address` and `/down` (to `siteCreate`, `siteAddress`, `siteDown`); a page address is one of `FRONT_PAGES` or a one-part address not in its `RESERVED` list, and `hostOwns()` in `worker.js` refuses addresses this Worker already serves. The front door serves a live made page when the assets have none (`frontMade`, a no-slash address gets a 301), and `/sitemap.xml` drops pages taken down and adds live made pages (`sitemapPages`, from `siteListing`). `scripts/preview-admin.cjs` and the design check read it from `SITE_PLATFORM` or `CODE/site-platform`. Test: `node --import ./cloudflare/test/html-loader.mjs cloudflare/test/editor-loader.test.mjs`. Stage E5 (17 Dec 2026) needs no new admin route: the Editor opens the top bar and the footer at `#editor/<host>/top` and `/footer`, and `scripts/preview-admin.cjs` gives them example data for `check-admin-system.cjs`.
- **New public file:** fine as is. **New non-public file at the repo root:** add it to `.assetsignore`, or it is served to the world.
- `_redirects` must contain only relative URLs; Cloudflare rejects the deploy otherwise. `netlify.toml` is no longer used for serving.
- Secrets live on the Worker (`npx wrangler secret list` / `secret put NAME`). Never print or commit them, never copy them into Obsidian.
- Local test: `npx wrangler dev --port 8787 --local --local-upstream localhost:8787 --persist-to <folder outside the repo>` with test-only values in `.dev.vars` (git-ignored). Without `--persist-to` the dev server reloads in a loop; without `--local-upstream` every request 301s to `https://www.phillips-uk.com`. The `phillips-uk-dev` preview in `.claude/launch.json` (local, not committed) runs exactly this. The admin needs `ADMIN_SESSION_KEY` in `.dev.vars`; sign-in is Google, so test the admin API with a locally minted test cookie and delete `.dev.vars` afterwards.
- **Tests:** `npm test` runs every `cloudflare/test/*.test.mjs` and `cloudflare/src/**/*.test.mjs` (with the `.html` loader). `npm run test:future` runs them as if it were 1 day to about 5 years later (`npm run test:future -- 5 0.5` for chosen days; fractions are times of day), to catch fixed dates that will break; `scripts/clock-shift.mjs` moves only `Date`, since the tests' D1 stand-ins are plain JavaScript. `editor-loader` reads the Site Platform checkout beside this repo, so it fails if that checkout is behind (or point `SITE_PLATFORM` at a current copy).
- DNS is on Cloudflare (Free plan). Email is Google Workspace plus Resend, so never delete MX or TXT records. DNS changes are made by Lewis in the dashboard.

## Analytics (details: `docs/claude/analytics.md`)

The Worker tags every public page (`withGtm`); never paste a second GTM container. **No email addresses on pages** (Lewis, 16 Nov 2026): every contact route is the "Ask me a question" form; never add a `mailto:`. Consent banner changes need Lewis's yes. **Read the doc before touching analytics, consent, the contact form or the admin Overview.**

## The free tools (details: `docs/claude/free-tools.md`)

Google Ads Check (`/google-ads-audit`) and Website Check (`/website-check/`) run on fixed written rules; `TOOLS_PUBLIC` in `cloudflare/src/tools-gate.js` switches each between public and private. Google Ads credentials are Worker secrets, never in files. **Read the doc before changing either tool or its events.**

## The Monday Brief (details: `docs/claude/monday-brief.md`)

**Never approve, publish or send an issue for Lewis.** A draft is `brief/issues/<Monday>.json` in R2; Lewis approves it in `/admin#brief`. Email stays paused until a real subscriber confirms. **Read the doc before touching the Brief.**

## Design (details: `docs/claude/design.md`)

Source of truth: Design Spec v3 (vault `BYP-DESIGN-SPEC.md`). Tokens only, no hex values; `tokens/system.css` and `modes.css` are copied unchanged from Before You Pay, so edit only `brand.css`, then run `node scripts/build-tokens.js`. Light only: never add dark or glass modes or an appearance setting. The admin is on the group v5 Admin Kit. Checks: `node scripts/check-admin-system.cjs` (admin) and `node scripts/check-v5-system.cjs` (pages); the doc says when each must pass. **Read the doc before any visual change.**

## Page standards (summary, full detail in the Obsidian note)

- Static HTML and vanilla JS only. No new React/Babel pages.
- `<meta name="viewport" content="width=device-width, initial-scale=1.0">` right after the charset on every page.
- Mobile-first: every multi-column grid collapses at 900px; use the shared hamburger drawer pattern.
- Every public page: title `Page | Phillips.`, meta description, canonical and OG tags on `https://www.phillips-uk.com/...`, one `<h1>`, GTM `GTM-WS5CP6NW` (Search Console is verified through it, never remove it).
- Raw Claude Design exports go in `_design/` (git-ignored), never deployed.
- **AI search (local LLM strategy, since 2026-11-15):** the business and Lewis are single entities in JSON-LD (`https://www.phillips-uk.com/#business`, `https://www.phillips-uk.com/about/#lewis`); new pages point `provider`/`author` at those `@id`s instead of repeating details. Keep `llms.txt` in step when a service page, guide or key fact changes. After a deploy that changes pages, ping IndexNow (key file `c16543d0048f2c95ad3738e0c5b0a2a7.txt` at the root) with the changed URLs. Answers in FAQs open with one sentence that stands on its own. Strategy: vault `01_Phillips/02_Website/04_Local LLM Strategy.md`.

## End of session

Add a dated line to the build timeline in the Obsidian Web Build note: what changed, what was deployed, what is still pending. Make sure `git status` is clean and `main` is pushed.
