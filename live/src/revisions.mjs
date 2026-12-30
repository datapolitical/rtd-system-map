// Fleet viewers opt in by reporting the first complete revision they applied on this socket.
// An ack only confirms delivery. A sync explicitly requests a comparison with the stored fleet.
export const SYNC_GAP_MS = 2_000;
const ACK_GRACE_MS = 15_000; // allow a whole vehicle poll plus some time for delivery and application

export function revisionReport(text) {
  if (typeof text !== 'string' || text.length > 128) return null;
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (m?.v !== 2 || (m.type !== 'ack' && m.type !== 'sync')) return null;
  if (m.type === 'sync' && m.seq === null) return m; // no usable baseline, even if the number matches
  return Number.isSafeInteger(m.seq) && m.seq >= 0 ? m : null;
}

// Decide again on every poll, including ticks. A skipped change means the next
// delta is no longer safe, even if an ack arrived in the meantime.
export function delivery(att, previous, next, now) {
  if (att.pending) return 'skip';
  if (att.acked === undefined) {
    // Original push-only behavior, including the first-frame race guard.
    return previous !== next && (att.seq ?? 0) >= next ? 'skip' : 'send';
  }
  if (att.acked !== att.seq) {
    if (now - att.sentAt < ACK_GRACE_MS) return next !== att.seq && !att.behind ? 'hold' : 'skip';
    return att.repaired ? 'close' : 'repair';
  }
  if (previous !== next && att.seq === next) return 'skip';
  return att.seq === previous ? 'send' : 'repair';
}
