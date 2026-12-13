// The four industry pages were folded into the Free checks hub (13 Dec 2026, Lewis: "fold the four industry pages into
// free checks"): each address, with or without the slash, .html or /index.html, goes permanently to its card on the hub.
// Checked before the front door; the page files and the platform's site.config.js entries were removed the same day.
export const FOLDED = {
  '/free-checks/trades': '/free-checks/#trades',
  '/free-checks/clinics': '/free-checks/#clinics',
  '/free-checks/shopify': '/free-checks/#shopify',
  '/free-checks/home-improvements': '/free-checks/#home-improvements',
};
export function foldedTo(pathname) {
  const p = pathname.replace(/\/+$/, '').replace(/\/index\.html$|\.html$/, '');
  return FOLDED[p] || null;
}
