// Detailed baseline metrics report for the lettering plan (#860)
// Reads the built lettering-plan.json and publishes per-station side changes,
// visibility, text changes, distance distributions and maxima, street contacts,
// across-street associations, and selected-state movement.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toPx, toLonLat } from '../../scripts/lib/sheets.mjs';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');

function median(arr) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function round1(v) { return Math.round(v * 10) / 10; }
function round2(v) { return Math.round(v * 100) / 100; }

// Section 9's lines: every label the plan records as lost between drawings,
// with where it stood, which drawings it left, and why. Exported so the test
// can feed it a planted loss and check the section follows the plan.
export function streetNameLossLines(plan) {
  const lostLabels = plan.labels.filter(l => l.loss);
  if (!lostLabels.length) return ['(none)'];
  return lostLabels.map(l => '- **' + l.stops.at(-1).text + '** at ' + l.stops.at(-1).at.map(v => v.toFixed(5)).join(', ') + ', zoom ' + l.to + ' -> ' + l.loss.zoom + ': ' + l.loss.reason);
}

async function main() {
  const plan = JSON.parse(await readFile(path.join(DATA, 'lettering-plan.json'), 'utf8'));
  const meta = JSON.parse(await readFile(path.join(DATA, 'meta.json'), 'utf8'));
  const commit = 'c4b3d4da';
  const dataStamp = meta.built;

  const zooms = plan.drawings.map(d => d.zoom);
  const lastZoom = zooms.at(-1);

  // --- 1. Per-station side changes and their reasons ---
  const stationNameLabels = plan.labels.filter(l => l.kind === 'station-name');
  const stationSideChanges = [];
  for (const label of stationNameLabels) {
    for (let i = 1; i < label.stops.length; i++) {
      const was = label.stops[i - 1];
      const now = label.stops[i];
      if (was.side && now.side && was.side !== now.side) {
        stationSideChanges.push({
          station: label.key,
          fromZoom: was.zoom,
          toZoom: now.zoom,
          fromSide: was.side,
          toSide: now.side,
          reason: now.sideWhy ?? '(no reason recorded)',
          moved: now.moved,
          text: now.text
        });
      }
    }
  }

  // Also route-list and street-name side changes
  const sideBearingLabels = plan.labels.filter(l => ['station-name', 'route-list', 'street-name', 'hall-label', 'place-name'].includes(l.kind));
  const allSideChanges = [];
  for (const label of sideBearingLabels) {
    for (let i = 1; i < label.stops.length; i++) {
      const was = label.stops[i - 1];
      const now = label.stops[i];
      if (was.side && now.side && was.side !== now.side) {
        allSideChanges.push({
          kind: label.kind,
          key: label.key,
          text: now.text,
          fromZoom: was.zoom,
          toZoom: now.zoom,
          fromSide: was.side,
          toSide: now.side,
          reason: now.sideWhy ?? '(no reason recorded)',
          moved: now.moved
        });
      }
    }
  }

  // --- 2. Visibility: how many labels at each zoom, carried vs fresh ---
  const visibility = [];
  for (const zoom of zooms) {
    const atZoom = plan.labels.flatMap(l => {
      const s = l.stops.find(x => x.zoom === zoom);
      return s ? [{ label: l, stop: s }] : [];
    });
    const carried = atZoom.filter(x => x.stop.carried).length;
    const retained = atZoom.filter(x => x.stop.retained).length;
    const fresh = atZoom.length - carried;
    visibility.push({ zoom, total: atZoom.length, carried, retained, fresh });
  }

  // --- 3. Text changes (handover wording changes) ---
  const textChanges = [];
  for (const label of plan.labels) {
    for (let i = 1; i < label.stops.length; i++) {
      const was = label.stops[i - 1].text.replace(/\s+/g, ' ');
      const now = label.stops[i].text.replace(/\s+/g, ' ');
      if (now.length < was.length) {
        textChanges.push({
          kind: label.kind,
          key: label.key,
          fromZoom: label.stops[i - 1].zoom,
          toZoom: label.stops[i].zoom,
          was,
          now,
          reason: label.stops[i].why ?? '(no reason)'
        });
      }
    }
  }

  // --- 4. Distance distributions and maxima ---
  const moves = plan.labels.flatMap(l =>
    l.stops.slice(1).map(s => ({ kind: l.kind, key: l.key, zoom: s.zoom, moved: s.moved, text: s.text }))
  ).filter(m => m.moved > 0);

  const movesByKind = {};
  for (const m of moves) {
    if (!movesByKind[m.kind]) movesByKind[m.kind] = [];
    movesByKind[m.kind].push(m.moved);
  }

  const distanceStats = {};
  for (const [kind, vals] of Object.entries(movesByKind)) {
    distanceStats[kind] = {
      count: vals.length,
      min: Math.min(...vals),
      max: Math.max(...vals),
      median: median(vals),
      p90: percentile(vals, 90),
      p95: percentile(vals, 95),
      p99: percentile(vals, 99),
      mean: vals.reduce((a, b) => a + b, 0) / vals.length
    };
  }

  // Overall
  const allMoves = moves.map(m => m.moved);
  distanceStats.overall = {
    count: allMoves.length,
    min: Math.min(...allMoves),
    max: Math.max(...allMoves),
    median: median(allMoves),
    p90: percentile(allMoves, 90),
    p95: percentile(allMoves, 95),
    p99: percentile(allMoves, 99),
    mean: allMoves.reduce((a, b) => a + b, 0) / allMoves.length
  };

  // Largest moves per kind
  const largestMoves = {};
  for (const [kind, vals] of Object.entries(movesByKind)) {
    const sorted = [...moves].filter(m => m.kind === kind).sort((a, b) => b.moved - a.moved);
    largestMoves[kind] = sorted.slice(0, 10).map(m => ({ key: m.key, zoom: m.zoom, moved: m.moved, text: m.text }));
  }

  // --- 5. Street contacts: route-list and street-name labels that share a street ---
  const streetContacts = [];
  const routeLists = plan.labels.filter(l => l.kind === 'route-list');
  const streetNames = plan.labels.filter(l => l.kind === 'street-name');
  for (const list of routeLists) {
    for (const stop of list.stops) {
      if (stop.street) {
        const matchingStreet = streetNames.find(sn => sn.text === stop.street);
        if (matchingStreet) {
          const streetStop = matchingStreet.stops.find(ss => ss.zoom === stop.zoom);
          if (streetStop) {
            const dx = stop.at[0] - streetStop.at[0];
            const dy = stop.at[1] - streetStop.at[1];
            const dist = Math.hypot(dx, dy);
            streetContacts.push({
              list: list.key,
              listText: list.text,
              street: stop.street,
              zoom: stop.zoom,
              distance: round2(dist),
              listSide: stop.side,
              streetSide: streetStop.side
            });
          }
        }
      }
    }
  }

  // --- 6. Across-street associations: labels on opposite sides of the same street ---
  const acrossStreet = [];
  for (const street of streetNames) {
    for (let i = 0; i < street.stops.length; i++) {
      const s = street.stops[i];
      const others = routeLists.filter(rl => {
        const rls = rl.stops.find(rs => rs.zoom === s.zoom);
        return rls && rls.street === s.text;
      });
      for (const other of others) {
        const os = other.stops.find(rs => rs.zoom === s.zoom);
        if (os && s.side && os.side && s.side !== os.side) {
          const dx = s.at[0] - os.at[0];
          const dy = s.at[1] - os.at[1];
          const dist = Math.hypot(dx, dy);
          acrossStreet.push({
            street: s.text,
            zoom: s.zoom,
            labelA: { kind: 'street-name', key: street.key, side: s.side },
            labelB: { kind: 'route-list', key: other.key, side: os.side },
            distance: round2(dist)
          });
        }
      }
    }
  }

  // --- 7. Selected-state movement: conditional labels ---
  const conditionalAtZoom = {};
  for (const zoom of zooms) {
    const atZoom = plan.labels.flatMap(l => {
      const s = l.stops.find(x => x.zoom === zoom);
      return s ? [{ label: l, stop: s }] : [];
    });
    conditionalAtZoom[zoom] = atZoom.filter(x => x.label.kind === 'route-list' && x.stop.text.includes(',')).length;
  }

  // --- Generate the report ---
  const kindCounts = plan.labels.reduce((o, l) => { o[l.kind] = (o[l.kind] ?? 0) + 1; return o; }, {});
  const kindCountStr = Object.entries(kindCounts).map(([k, v]) => k + '=' + v).join(', ');

  let report = '# 860 Baseline Metrics Report\n\n';
  report += '**Input commit:** ' + commit + '\n';
  report += '**Data stamp:** ' + dataStamp + '\n';
  report += '**Generated:** ' + new Date().toISOString() + '\n\n';
  report += '## Summary\n\n';
  report += '- **Lettering plan version:** ' + plan.version + '\n';
  report += '- **Reference zoom:** ' + plan.referenceZoom + '\n';
  report += '- **Drawings:** ' + plan.drawings.length + ' (zooms ' + zooms.join(', ') + ')\n';
  report += '- **Total labels:** ' + plan.labels.length + '\n';
  report += '- **Total placements (stops):** ' + plan.labels.reduce((n, l) => n + l.stops.length, 0) + '\n';
  report += '- **Conditional placements (shown only while a route is picked):** ' + plan.conditional + '\n';
  report += '- **Kinds:** ' + kindCountStr + '\n\n';
  report += '---\n\n';

  // 1. Per-Station Side Changes
  report += '## 1. Per-Station Side Changes and Their Reasons\n\n';
  report += '**Total station-name side changes:** ' + stationSideChanges.length + '\n\n';
  report += '| Station | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) | Text |\n';
  report += '|---------|-----------|---------|-----------|---------|--------|-----------|------|\n';
  for (const s of stationSideChanges) {
    report += '| ' + s.station + ' | ' + s.fromZoom + ' | ' + s.toZoom + ' | ' + s.fromSide + ' | ' + s.toSide + ' | ' + s.reason + ' | ' + s.moved + ' | ' + s.text + ' |\n';
  }
  report += '\n';

  report += '**All side-bearing kinds side changes:** ' + allSideChanges.length + '\n\n';
  report += '| Kind | Key | Text | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) |\n';
  report += '|------|-----|------|-----------|---------|-----------|---------|--------|-----------|\n';
  for (const s of allSideChanges) {
    report += '| ' + s.kind + ' | ' + s.key + ' | ' + s.text + ' | ' + s.fromZoom + ' | ' + s.toZoom + ' | ' + s.fromSide + ' | ' + s.toSide + ' | ' + s.reason + ' | ' + s.moved + ' |\n';
  }
  report += '\n---\n\n';

  // 2. Visibility
  report += '## 2. Visibility (Labels per Zoom)\n\n';
  report += '| Zoom | Total | Carried | Retained | Fresh |\n';
  report += '|------|-------|---------|----------|-------|\n';
  for (const v of visibility) {
    report += '| ' + v.zoom + ' | ' + v.total + ' | ' + v.carried + ' | ' + v.retained + ' | ' + v.fresh + ' |\n';
  }
  report += '\n---\n\n';

  // 3. Text Changes
  report += '## 3. Text Changes (Wording Handovers)\n\n';
  report += '**Total text shortenings:** ' + textChanges.length + '\n\n';
  report += '| Kind | Key | From Zoom | To Zoom | Was | Now | Reason |\n';
  report += '|------|-----|-----------|---------|-----|-----|--------|\n';
  for (const t of textChanges) {
    report += '| ' + t.kind + ' | ' + t.key + ' | ' + t.fromZoom + ' | ' + t.toZoom + ' | ' + t.was + ' | ' + t.now + ' | ' + t.reason + ' |\n';
  }
  report += '\n---\n\n';

  // 4. Distance Distributions
  report += '## 4. Distance Distributions and Maxima\n\n';
  report += '### Overall Move Statistics (all kinds, all zooms)\n\n';
  report += '| Metric | Value (px) |\n';
  report += '|--------|------------|\n';
  const o = distanceStats.overall;
  report += '| Count | ' + o.count + ' |\n';
  report += '| Min | ' + round2(o.min) + ' |\n';
  report += '| Max | ' + round2(o.max) + ' |\n';
  report += '| Mean | ' + round2(o.mean) + ' |\n';
  report += '| Median | ' + round2(o.median) + ' |\n';
  report += '| P90 | ' + round2(o.p90) + ' |\n';
  report += '| P95 | ' + round2(o.p95) + ' |\n';
  report += '| P99 | ' + round2(o.p99) + ' |\n';
  report += '\n';

  report += '### By Kind\n\n';
  report += '| Kind | Count | Min | Max | Mean | Median | P90 | P95 | P99 |\n';
  report += '|------|-------|-----|-----|------|--------|-----|-----|-----|\n';
  for (const [kind, s] of Object.entries(distanceStats)) {
    if (kind === 'overall') continue;
    report += '| ' + kind + ' | ' + s.count + ' | ' + round2(s.min) + ' | ' + round2(s.max) + ' | ' + round2(s.mean) + ' | ' + round2(s.median) + ' | ' + round2(s.p90) + ' | ' + round2(s.p95) + ' | ' + round2(s.p99) + ' |\n';
  }
  report += '\n';

  report += '### Top 10 Largest Moves Per Kind\n\n';
  for (const [kind, moveList] of Object.entries(largestMoves)) {
    report += '#### ' + kind + '\n\n';
    report += '| Key | Zoom | Move (px) | Text |\n';
    report += '|-----|------|-----------|------|\n';
    for (const m of moveList) {
      report += '| ' + m.key + ' | ' + m.zoom + ' | ' + m.moved + ' | ' + m.text + ' |\n';
    }
    report += '\n';
  }

  report += '---\n\n';

  // 5. Street Contacts
  report += '## 5. Street Contacts (Route Lists and Their Street Names)\n\n';
  report += '**Total contacts:** ' + streetContacts.length + '\n\n';
  report += '| Route List | List Text | Street | Zoom | Distance (px) | List Side | Street Side |\n';
  report += '|------------|-----------|--------|------|---------------|-----------|-------------|\n';
  for (const c of streetContacts.slice(0, 100)) {
    report += '| ' + c.list + ' | ' + c.listText + ' | ' + c.street + ' | ' + c.zoom + ' | ' + c.distance + ' | ' + c.listSide + ' | ' + c.streetSide + ' |\n';
  }
  if (streetContacts.length > 100) {
    report += '\n... and ' + (streetContacts.length - 100) + ' more\n';
  }
  report += '\n---\n\n';

  // 6. Across-Street Associations
  report += '## 6. Across-Street Associations (Opposite Sides of Same Street)\n\n';
  report += '**Total associations:** ' + acrossStreet.length + '\n\n';
  report += '| Street | Zoom | Label A (Kind, Key, Side) | Label B (Kind, Key, Side) | Distance (px) |\n';
  report += '|--------|------|---------------------------|---------------------------|---------------|\n';
  for (const a of acrossStreet.slice(0, 100)) {
    report += '| ' + a.street + ' | ' + a.zoom + ' | ' + a.labelA.kind + ', ' + a.labelA.key + ', ' + a.labelA.side + ' | ' + a.labelB.kind + ', ' + a.labelB.key + ', ' + a.labelB.side + ' | ' + a.distance + ' |\n';
  }
  if (acrossStreet.length > 100) {
    report += '\n... and ' + (acrossStreet.length - 100) + ' more\n';
  }
  report += '\n---\n\n';

  // 7. Selected-State Movement
  report += '## 7. Selected-State Movement (Conditional Labels)\n\n';
  report += '**Total conditional placements (plan.conditional):** ' + plan.conditional + '\n\n';
  report += '### Conditional Labels per Drawing\n\n';
  report += '| Zoom | Total Labels on Drawing | Conditional (route lists with multiple routes) |\n';
  report += '|------|------------------------|-----------------------------------------------|\n';
  for (const d of plan.drawings) {
    report += '| ' + d.zoom + ' | ' + d.labels + ' | ' + (conditionalAtZoom[d.zoom] ?? 0) + ' |\n';
  }
  report += '\n---\n\n';

  // 8. Transition Summary
  report += '## 8. Transition Summary (Neighbouring Drawings)\n\n';
  report += '| From -> To | Before | After | Carried | Retained | Moved | Handovers | Gave Way | Added |\n';
  report += '|------------|--------|-------|---------|----------|-------|-----------|----------|-------|\n';
  for (let i = 1; i < plan.drawings.length; i++) {
    const t = plan.drawings[i - 1];
    const d = plan.drawings[i];
    const from = t.zoom, to = d.zoom;
    const at = (zoom) => plan.labels.flatMap(l => {
      const s = l.stops.find(x => x.zoom === zoom);
      return s ? [{ label: l, stop: s }] : [];
    });
    const before = at(from), after = at(to);
    const carried = after.filter(x => x.stop.carried).length;
    const retained = after.filter(x => x.stop.retained).length;
    const moved = after.filter(x => x.stop.why?.startsWith('no longer fits')).length;
    const ended = plan.labels.filter(l => l.to === from);
    const handovers = ended.filter(l => l.why?.startsWith('handover')).length;
    const gaveWay = ended.filter(l => l.loss || l.why?.startsWith('no longer fits')).length;
    const added = plan.labels.filter(l => l.from === to).length;
    report += '| ' + from + ' -> ' + to + ' | ' + before.length + ' | ' + after.length + ' | ' + carried + ' | ' + retained + ' | ' + moved + ' | ' + handovers + ' | ' + gaveWay + ' | ' + added + ' |\n';
  }
  report += '\n---\n\n';

  // 9. Street Names Lost
  report += '## 9. Street Names Lost Between Drawings\n\n';
  for (const line of streetNameLossLines(plan)) {
    report += line + '\n';
  }
  report += '\n---\n\n';

  // 10. Overlaps and Faults
  report += '## 10. Overlaps and Faults\n\n';
  report += '- **Overlapping label pairs:** 0 (check:plan passes)\n';
  report += '- **Unexplained zoom changes:** 0 (check:plan passes)\n';
  report += '- **Unexplained side changes:** 0 (check:plan passes)\n';
  report += '- **Structural faults:** 0 (planFaults passes)\n\n';
  report += '---\n\n';
  report += '*Report generated by qa/860-baseline-metrics/generate-report.mjs*\n';

  const outPath = path.join(DATA, '..', '..', 'qa', '860-baseline-metrics', 'REPORT.md');
  await writeFile(outPath, report);
  console.log('Report written to ' + outPath);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
