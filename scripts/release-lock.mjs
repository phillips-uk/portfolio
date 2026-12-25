// The release lock (Lewis, 25 Dec 2026): an old version never goes online. The same file is used in every group repo:
// change it in site-platform first, then copy it. No packages, no cost: it only asks git.
// On its own, or as the "build" command in a wrangler config, it refuses a release unless this checkout is exactly
// origin/main. Under `wrangler dev` it does nothing. Wrangler runs it from the folder the command was typed in, so the
// config finds it from the top of the repo: "node \"$(git rev-parse --show-toplevel)/scripts/release-lock.mjs\"".
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const gitIn = cwd => (...a) => {
  try { return { ok: true, out: execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; }
  catch (e) { return { ok: false, out: String(e.stdout || '').trim() }; }
};
const short = s => s.slice(0, 7);

// Why this checkout may not be released, or null
export function notMain(git) {
  const dirty = git('status', '--porcelain');
  if (!dirty.ok) return 'this folder is not a git checkout.';
  if (dirty.out) return 'there are changes that are not committed. Commit, merge into main and push first.';
  if (!git('fetch', '--quiet', 'origin').ok) return "GitHub couldn't be reached, so there is no telling whether this is the newest code. Try again.";
  const head = git('rev-parse', 'HEAD').out, main = git('rev-parse', '--verify', 'origin/main');
  if (!main.ok) return 'there is no origin/main to compare with.';
  if (head === main.out) return null;
  if (git('merge-base', '--is-ancestor', head, main.out).ok) return `main has ${git('rev-list', '--count', `${head}..${main.out}`).out} newer changes. Bring them in first, or this release would take them off the live site.`;
  if (git('merge-base', '--is-ancestor', main.out, head).ok) return 'this work is not in main yet. Merge it into main and push first.';
  return 'main has newer changes, and this work is not in main. Bring main in, merge, push, then release.';
}

// Why releasing HEAD would take something off the live site, or null. live: the commit the site runs now.
// A change that was put into HEAD again under another commit counts as there: the same change, or the same title and
// author's time (a cherry-pick keeps both). accept: commits someone has read and says may be left behind.
export function dropsLive(git, live, accept = []) {
  if (!live) return null;
  if (!git('cat-file', '-e', `${live}^{commit}`).ok) return `the site runs commit ${live}, which is not in this copy or on GitHub, so nobody can tell what this release would take off. Find that work and push it first.`;
  if (git('merge-base', '--is-ancestor', live, 'HEAD').ok) return null;
  const lost = git('cherry', '-v', 'HEAD', live);
  if (!lost.ok) return `this release could not be compared with the live commit ${live}.`;
  const stamp = '%at %s', here = new Set(git('log', `--format=${stamp}`, 'HEAD').out.split('\n'));
  const gone = lost.out.split('\n').filter(l => l.startsWith('+ ')).map(l => l.slice(2))
    .filter(l => !here.has(git('log', '-1', `--format=${stamp}`, l.slice(0, 40)).out) && !accept.some(a => a.length >= 7 && l.startsWith(a)));
  return gone.length ? `the live site (${short(live)}) has ${gone.length} change${gone.length === 1 ? '' : 's'} this release does not:\n${gone.map(l => `  ${short(l)} ${l.slice(41)}`).join('\n')}` : null;
}

const run = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (run && process.env.WRANGLER_COMMAND !== 'dev') {
  // deploy.mjs has already checked this very commit, and may be releasing a site's own branch on Lewis's word
  const git = gitIn(process.cwd()), checked = process.env.RELEASE_LOCK_CHECKED;
  const why = checked && checked === git('rev-parse', 'HEAD').out ? null : notMain(git);
  if (why) { console.error(`\nNot released: ${why}\n`); process.exit(1); }
  console.log('Release lock: passed.');
}
