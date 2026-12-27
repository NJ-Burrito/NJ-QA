// What History's charts tell of one run, kept small in its history row so the page never loads the review files.
// storyOf({ parts }) -> { svc: [[key, ok, bad, stuck]], cause: { tool, data, system, unknown } }
const stateOf = (v) => (v === 'fixed' ? 1 : /^not-/.test(v) ? 2 : /^(blocked|cannot-test)/.test(v) ? 3 : 0);   // dropped, too-new, no-system-change: not a result

export function storyOf({ parts }) {
  const s = { svc: [], cause: {} };
  for (const p of parts || []) {
    const c = [0, 0, 0, 0];
    for (const n of p.review?.notes || []) {
      const st = stateOf(String(n.verdict)); c[st]++;
      if (st === 3) { const k = n.block_cause || 'unknown'; s.cause[k] = (s.cause[k] || 0) + 1; }
    }
    if (c[1] + c[2] + c[3]) s.svc.push([p.svc.key, c[1], c[2], c[3]]);
  }
  return s;
}
