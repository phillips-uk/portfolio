// Moves JavaScript's clock forward by SHIFT_DAYS (fractions allowed, so 0.5 is twelve hours) for a test run, to find
// tests that break as time passes. Loaded only by scripts/test-future.sh (npm run test:future); never by the Worker.
// The tests here read only Date: their D1 stand-ins are plain JavaScript, with no SQLite 'now' to move as well.
const off = Number(process.env.SHIFT_DAYS || 0) * 86400000;
if (off) {
  const Real = Date;
  class Shifted extends Real {
    constructor(...a) { if (a.length === 0) super(Real.now() + off); else super(...a); }
    static now() { return Real.now() + off; }
  }
  globalThis.Date = Shifted;
}
