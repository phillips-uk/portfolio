// Google service account sign-in for the admin's Overview (Lewis, 28 Nov 2026: the commercial view, vault note
// 04_Projects/Before You Pay/160_Admin Home - Commercial View.md). Signs a short JWT with the service account's private key
// (WebCrypto, no Google SDK) and swaps it for an access token, kept in memory for 50 minutes per scope.
//
// The key is the Worker secret GA4_SERVICE_ACCOUNT_JSON (the JSON file Google gives for a service account key). It is only
// ever read here, never logged or sent anywhere but Google's token address. Lewis adds the service account himself: Viewer
// on the GA4 property, Restricted user on the Search Console property. Read-only scopes only: the GA4 Data API and the
// Search Console API cost nothing.
export const SCOPES = {
  ga4: 'https://www.googleapis.com/auth/analytics.readonly',
  search: 'https://www.googleapis.com/auth/webmasters.readonly',
};

const tokens = new Map(); // scope -> { token, until }

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = s => b64url(new TextEncoder().encode(s));

function key(env) {
  const raw = env.GA4_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try { const k = JSON.parse(raw); return k && k.client_email && k.private_key ? k : null; } catch { return null; }
}

// Whether the secret is there, and which account it is (the email is not a secret: Lewis needs it to give access)
export function serviceAccount(env) {
  const k = key(env);
  return k ? { email: k.client_email } : null;
}

export async function googleToken(env, scope, now = Date.now()) {
  const hit = tokens.get(scope);
  if (hit && hit.until > now) return hit.token;
  const k = key(env);
  if (!k) throw new Error('not connected: the GA4_SERVICE_ACCOUNT_JSON secret is not set');
  const iat = Math.floor(now / 1000);
  const head = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64urlText(JSON.stringify({ iss: k.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
  const pem = String(k.private_key).replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(head + '.' + claims));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claims + '.' + b64url(sig) }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    let why = ''; try { why = (await res.json()).error_description || ''; } catch { /* not JSON */ }
    throw new Error(`Google sign-in for the service account failed (${res.status})${why ? ': ' + String(why).slice(0, 160) : ''}`);
  }
  const { access_token, expires_in } = await res.json();
  tokens.set(scope, { token: access_token, until: now + Math.min(50 * 60, Number(expires_in) || 3600) * 1000 });
  return access_token;
}

// for the tests
export function forgetTokens() { tokens.clear(); }
