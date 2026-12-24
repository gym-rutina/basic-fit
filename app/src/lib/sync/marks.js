/** cloud-sync D3 — deletion/restore marks: `{ sessions: { id: {state, at} }, rutinas: {…} }`. Pure. */

export const emptyMarks = () => ({ sessions: {}, rutinas: {} });

/** The later instant wins (not the later string); a tie goes to `restored`, which keeps data. */
function later(a, b) {
  const diff = Date.parse(b.at) - Date.parse(a.at);
  return diff > 0 || (diff === 0 && b.state === 'restored') ? b : a;
}

export function mergeMarks(a, b) {
  const out = emptyMarks();
  for (const source of [a, b]) {
    for (const kind of ['sessions', 'rutinas']) {
      for (const [id, mark] of Object.entries(source?.[kind] ?? {})) {
        out[kind][id] = out[kind][id] ? later(out[kind][id], mark) : mark;
      }
    }
  }
  return out;
}

export const hasMarks = (marks) => Object.keys(marks.sessions).length > 0 || Object.keys(marks.rutinas).length > 0;
