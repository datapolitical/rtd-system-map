// #331 after-capture verdicts.
//
// The settle poll reads the map with rows off: it only needs rendered ends, the
// station count and the near ends. A kept end's verdict also needs the pixel
// distance to its station name, which only a rows read returns. Judging the
// settle state first made Colfax a false negative (the end is kept, its name is
// 363 px away, but there were no rows to measure it). judgeAfterRows reads the
// rows, then judges that same state.

export function judge(shot, state) {
  const ends = state.renderedEnds ?? [];
  if (shot.expect.kind === 'dropped') {
    const left = ends.filter((e) => new RegExp(shot.expect.end, 'i').test(String(e)));
    return { pass: left.length === 0, expected: `${shot.expect.end} end dropped`, renderedEnds: ends, endStillRendered: left, near: state.near };
  }
  const kept = ends.some((e) => new RegExp(shot.expect.end, 'i').test(String(e)));
  const rows = (state.rows ?? []).filter((r) => new RegExp(shot.expect.station, 'i').test(String(r.stationText)));
  const nearest = rows.slice().sort((a, b) => a.distPx - b.distPx)[0] ?? null;
  const pxOk = nearest ? Math.abs(nearest.distPx - shot.expect.distPx) <= 2 : false;
  return { pass: kept && pxOk, expected: `${shot.expect.end} end kept, station ${shot.expect.station} about ${shot.expect.distPx}px`, renderedEnds: ends, kept, nearestStation: nearest, pxOk };
}

// `read(rows)` is the capture's page read. Ask it for the rows before judging,
// and hand the same read back so the debug dump records what the verdict saw.
export async function judgeAfterRows(shot, state, read) {
  const rowsState = await read(true);
  return { verdict: judge(shot, { ...state, rows: rowsState.rows }), rowsState };
}
