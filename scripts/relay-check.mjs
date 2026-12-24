#!/usr/bin/env node
// Is the Live relay up, and reading RTD's feeds? Opens the WebSocket a page
// opens and waits for a vehicle poll made after the check began. The stored
// positions a new socket is sent first don't count: those can be from before a
// deploy. Reads only; the relay polls for as long as this is connected.
//   node scripts/relay-check.mjs wss://<site>/live/stream

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMessage } from '../public/js/realtime.js';

const GIVE_UP_MS = 2 * 60_000;
const RETRY_MS = 5_000;

/** Takes the relay's messages in order; true once one of them is a good vehicle poll made after `since`. */
export function pollWatcher(since) {
  let state = null;
  return (m) => {
    if (m.kind !== 'tick') state = applyMessage(state, m);
    return m.at >= since && !!state?.vehicles?.list?.length && !state.problem?.feeds?.includes('vehicles');
  };
}

// One connection: resolves to the reason it ended without a good poll, or null when there was one.
function listen(url, since, deadline) {
  return new Promise((resolve) => {
    const socket = new WebSocket(url);
    const good = pollWatcher(since);
    let last = 'no answer';
    const end = (reason) => { clearTimeout(timer); socket.close(); resolve(reason); };
    const timer = setTimeout(() => end(last), Math.max(0, deadline - Date.now()));
    socket.onmessage = ({ data }) => {
      last = 'connected, but no new vehicle positions from RTD';
      if (good(JSON.parse(data))) end(null);
    };
    socket.onerror = () => end('the connection failed');
    socket.onclose = () => end('the connection closed');
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = process.argv[2];
  if (!url) { console.error('usage: node scripts/relay-check.mjs wss://<site>/live/stream'); process.exit(2); }
  const since = Date.now();
  const deadline = since + GIVE_UP_MS;
  let reason;
  do {
    reason = await listen(url, since, deadline);
    if (reason === null) { console.log(`The relay answers and has new vehicle positions (${Math.round((Date.now() - since) / 1000)} s).`); process.exit(0); }
    console.log(`Not yet: ${reason}.`);
    await new Promise((done) => setTimeout(done, RETRY_MS));
  } while (Date.now() < deadline);
  console.error(`The relay check gave up after ${GIVE_UP_MS / 60_000} minutes: ${reason}.`);
  process.exit(1);
}
