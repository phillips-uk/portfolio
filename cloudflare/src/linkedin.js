// LinkedIn for The Monday Brief's daily posts (Lewis, 4 Dec 2026). Lewis connects his own LinkedIn profile once from
// /admin#brief; each post he approves there is published from his profile at about 07:00 on its day, with its image
// card and the source link as the first comment. Nothing is posted without his approval. LinkedIn's API can't make
// drafts (a post is created PUBLISHED or not at all), so approve-then-scheduled is the nearest thing to "push a draft".
//
// The LinkedIn app is Lewis's own (linkedin.com/developers, tied to a LinkedIn Page he admins), with two free,
// self-serve products: "Share on LinkedIn" (w_member_social: posts and comments as him) and "Sign In with LinkedIn
// using OpenID Connect" (openid profile: who he is). Redirect address: https://www.phillips-uk.com/admin/linkedin/callback
// Worker secrets: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET and LINKEDIN_TOKEN_KEY (seals the token in R2, 32 bytes
// base64). A member token lasts 60 days and can't be refreshed, so Lewis connects again every 60 days; the Worker
// emails him a week before (brief.js). Calls are free; nothing here costs money.
import { seal, unseal } from './seal.js';

const AUTH = 'https://www.linkedin.com/oauth/v2/authorization';
const TOKEN = 'https://www.linkedin.com/oauth/v2/accessToken';
const REVOKE = 'https://www.linkedin.com/oauth/v2/revoke';
const USERINFO = 'https://api.linkedin.com/v2/userinfo';
const REST = 'https://api.linkedin.com/rest';
const SCOPES = 'openid profile w_member_social';
const CONN = 'admin/linkedin.json';
const STATE_COOKIE = 'ph_li_state';
const STATE_KEY = s => 'admin/linkedin-state/' + s + '.json';
// LinkedIn's versioned API wants a YYYYMM version it still supports (each lasts about a year). LINKEDIN_VERSION on the
// Worker overrides it without a code change if LinkedIn retires this one.
const VERSION = '202609';

export const linkedinReady = env => !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET && env.LINKEDIN_TOKEN_KEY);
// Local testing only: with the Brief's dev outbox on and no LinkedIn app, "posting" writes to R2 instead.
const devMode = env => !linkedinReady(env) && !!env.BRIEF_DEV_OUTBOX;

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
async function getJSON(env, key, fallback) { const o = await env.BLOBS.get(key); if (!o) return fallback; try { return await o.json(); } catch { return fallback; } }
const putJSON = (env, key, v) => env.BLOBS.put(key, JSON.stringify(v), { httpMetadata: { contentType: 'application/json' } });
const cookieOf = (request, name) => { const m = (request.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)')); return m ? m[1] : null; };
const redirect = (to, cookie) => new Response(null, { status: 302, headers: { Location: to, ...NO_STORE, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
const callbackUrl = origin => origin + '/admin/linkedin/callback';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- the post text ---------------- */

// LinkedIn reads a post's commentary as "little text": these characters must be escaped or the post is refused or
// cut short, and a hashtag is written {hashtag|\#|Word}. Hashtags count only at the start or after a space.
export function littleText(text) {
  return String(text || '').split(/(?<=^|\s)(#[A-Za-z][A-Za-z0-9]*)/).map((part, i) => i % 2
    ? `{hashtag|\\#|${part.slice(1)}}`
    : part.replace(/[\\|{}@[\]()<>#*_~]/g, c => '\\' + c)).join('');
}

/* ---------------- the connection ---------------- */

async function readConnection(env) {
  const c = await getJSON(env, CONN, null);
  if (!c || !c.sealed) return null;
  return { ...c, token: await unseal(env.LINKEDIN_TOKEN_KEY, c.sealed) };
}
async function saveConnection(env, c) {
  const { token, ...rest } = c;
  await putJSON(env, CONN, { ...rest, sealed: await seal(env.LINKEDIN_TOKEN_KEY, token) });
}

/** What /admin shows: set up, connected as whom, and until when. Never throws. */
export async function linkedinStatus(env) {
  if (devMode(env)) return { ready: true, connected: true, dev: true, name: 'Test profile (local)', connectedAt: null, expiresAt: new Date(Date.now() + 50 * 864e5).toISOString() };
  const c = await getJSON(env, CONN, null);
  const live = !!(c && c.sealed && c.expiresAt && Date.parse(c.expiresAt) > Date.now());
  return {
    ready: linkedinReady(env), connected: live, expired: !!(c && c.sealed && !live),
    name: c && c.name || null, connectedAt: c && c.connectedAt || null, expiresAt: c && c.expiresAt || null,
  };
}
/** Marks that Lewis has had his "connect again soon" email for this connection. */
export async function markReminded(env) {
  const c = await getJSON(env, CONN, null);
  if (c) await putJSON(env, CONN, { ...c, remindedAt: new Date().toISOString() });
}
export async function connectionRecord(env) { return devMode(env) ? null : getJSON(env, CONN, null); }

/** Forgets the connection here and asks LinkedIn to revoke the token. */
export async function disconnectLinkedin(env) {
  try {
    const c = await readConnection(env);
    if (c) await fetch(REVOKE, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.LINKEDIN_CLIENT_ID, client_secret: env.LINKEDIN_CLIENT_SECRET, token: c.token.access }).toString() }).catch(() => {});
  } catch { /* the token may be dead already */ }
  await env.BLOBS.delete(CONN);
}

// The admin's own sign-in cookie is SameSite=Strict, so the browser leaves it off when LinkedIn sends Lewis back. The
// return is trusted instead through a one-time state, as for Xero (client-billing.js): made by a signed-in admin on
// /admin/linkedin/connect, held in R2 for ten minutes with who made it, and matched against a SameSite=Lax cookie.
/** GET /admin/linkedin/connect (signed-in admin, checked by the caller) and /admin/linkedin/callback (checked here). */
export async function linkedinRoutes(request, url, env, email) {
  if (!linkedinReady(env)) return redirect('/admin#brief?linkedin=not-set-up');
  if (url.pathname === '/admin/linkedin/connect') {
    if (!email) return redirect('/admin');
    const state = crypto.randomUUID();
    await putJSON(env, STATE_KEY(state), { email, exp: Date.now() + 600e3 });
    const p = new URLSearchParams({ response_type: 'code', client_id: env.LINKEDIN_CLIENT_ID, redirect_uri: callbackUrl(url.origin), scope: SCOPES, state });
    return redirect(AUTH + '?' + p, STATE_COOKIE + '=' + state + '; Path=/admin/linkedin; Max-Age=600; HttpOnly; Secure; SameSite=Lax');
  }
  if (url.pathname === '/admin/linkedin/callback') {
    const clear = STATE_COOKIE + '=; Path=/admin/linkedin; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
    const state = url.searchParams.get('state'), code = url.searchParams.get('code');
    if (!state || !/^[0-9a-f-]{36}$/.test(state) || state !== cookieOf(request, STATE_COOKIE)) return redirect('/admin#brief?linkedin=expired', clear);
    const saved = await getJSON(env, STATE_KEY(state), null);
    await env.BLOBS.delete(STATE_KEY(state));
    if (!saved || saved.exp < Date.now()) return redirect('/admin#brief?linkedin=expired', clear);
    if (!code) return redirect('/admin#brief?linkedin=cancelled', clear);
    try {
      const res = await fetch(TOKEN, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(url.origin), client_id: env.LINKEDIN_CLIENT_ID, client_secret: env.LINKEDIN_CLIENT_SECRET }).toString(),
      });
      const t = await res.json().catch(() => ({}));
      if (!res.ok || !t.access_token) throw new Error('token ' + res.status + ' ' + (t.error_description || t.error || ''));
      if (!/w_member_social/.test(t.scope || SCOPES)) return redirect('/admin#brief?linkedin=no-posting', clear);
      const me = await fetch(USERINFO, { headers: { Authorization: 'Bearer ' + t.access_token } }).then(r => r.ok ? r.json() : Promise.reject(new Error('userinfo ' + r.status)));
      if (!me.sub) throw new Error('no member id');
      await saveConnection(env, {
        person: 'urn:li:person:' + me.sub, name: me.name || [me.given_name, me.family_name].filter(Boolean).join(' ') || 'LinkedIn member',
        connectedAt: new Date().toISOString(), connectedBy: saved.email, expiresAt: new Date(Date.now() + (Number(t.expires_in) || 0) * 1000).toISOString(),
        token: { access: t.access_token, scope: t.scope || '' },
      });
      return redirect('/admin#brief?linkedin=connected', clear);
    } catch (e) {
      console.error('linkedin connect', e && e.message);
      return redirect('/admin#brief?linkedin=failed', clear);
    }
  }
  return new Response('Not found', { status: 404 });
}

/* ---------------- posting ---------------- */

async function call(env, token, method, path, body) {
  const res = await fetch(REST + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'LinkedIn-Version': String(env.LINKEDIN_VERSION || VERSION), 'X-Restli-Protocol-Version': '2.0.0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let why = '';
    try { const d = await res.json(); why = d.message || d.code || ''; } catch { /* empty */ }
    const hint = res.status === 401 ? ' The connection has expired or was revoked: connect LinkedIn again.' : res.status === 403 ? ' The LinkedIn app may be missing "Share on LinkedIn".' : '';
    throw new Error(`LinkedIn said ${res.status}${why ? ': ' + String(why).slice(0, 200) : ''}.${hint}`);
  }
  return res;
}

/**
 * Publishes one post from Lewis's profile: uploads the card, creates the post, then adds the first comment.
 * post: { text, comment, alt, png (ArrayBuffer) }. Returns { urn, url, commentUrn, commentError }. Throws if the post
 * itself fails (nothing was posted then, or LinkedIn refused it); a failed comment doesn't undo the post.
 */
export async function publishPost(env, post) {
  if (devMode(env)) {
    const urn = 'urn:li:share:dev' + Date.now();
    await putJSON(env, `brief/dev-outbox/${new Date().toISOString().replace(/[:.]/g, '-')}-linkedin.json`, { commentary: littleText(post.text), comment: post.comment || null, alt: post.alt, pngBytes: post.png.byteLength });
    return { urn, url: 'https://www.linkedin.com/feed/update/' + urn + '/', commentUrn: post.comment ? urn + '-c' : null, commentError: null };
  }
  if (!linkedinReady(env)) throw new Error('LinkedIn is not set up on the site yet.');
  let c;
  try { c = await readConnection(env); } catch { throw new Error('The saved LinkedIn connection could not be read. Connect LinkedIn again.'); }
  if (!c) throw new Error('LinkedIn is not connected.');
  if (!c.expiresAt || Date.parse(c.expiresAt) < Date.now() + 60e3) throw new Error('The LinkedIn connection has expired. Connect LinkedIn again.');
  const token = c.token.access;

  // 1. the card
  const init = await (await call(env, token, 'POST', '/images?action=initializeUpload', { initializeUploadRequest: { owner: c.person } })).json();
  const { uploadUrl, image } = (init && init.value) || {};
  if (!uploadUrl || !image) throw new Error('LinkedIn did not give an upload address for the card.');
  const up = await fetch(uploadUrl, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' }, body: post.png });
  if (!up.ok) throw new Error('The card did not upload to LinkedIn (' + up.status + ').');
  for (let i = 0; i < 8; i++) { // LinkedIn processes the image for a moment before a post can use it
    const s = await (await call(env, token, 'GET', '/images/' + encodeURIComponent(image))).json().catch(() => ({}));
    if (s.status === 'AVAILABLE') break;
    if (s.status === 'PROCESSING_FAILED') throw new Error('LinkedIn could not process the card.');
    await sleep(1500);
  }

  // 2. the post
  const res = await call(env, token, 'POST', '/posts', {
    author: c.person, commentary: littleText(post.text), visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { media: { id: image, altText: String(post.alt || '').slice(0, 4000) } },
    lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
  });
  const urn = res.headers.get('x-restli-id') || res.headers.get('x-linkedin-id');
  if (!urn) throw new Error('LinkedIn took the post but did not say where it is. Check your profile before trying again.');
  const out = { urn, url: 'https://www.linkedin.com/feed/update/' + urn + '/', commentUrn: null, commentError: null };

  // 3. the first comment (the source link), as Lewis
  if (post.comment) {
    try {
      const r = await call(env, token, 'POST', '/socialActions/' + encodeURIComponent(urn) + '/comments', { actor: c.person, object: urn, message: { text: post.comment } });
      out.commentUrn = r.headers.get('x-restli-id') || 'added';
    } catch (e) { out.commentError = e.message; }
  }
  return out;
}
