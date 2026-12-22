/**
 * The settling queue's schedule (#979, #1084): one step per idle callback.
 *
 * Settling work after a gesture is a list of short steps, each at most one map
 * query. One step per animation frame still put our step in the same task as
 * MapLibre's frame, so a 27-62 ms query plus the frame's own work made a long
 * task of ours. An idle callback runs in the gap after a frame instead, so one
 * step is one task of its own.
 *
 * `schedule(fn)` decides when the next step runs: the page passes an idle
 * callback, a test its own. `view()` is the camera/style/theme view a step is
 * queued for; a step whose view the camera has left is dropped, as before.
 * Steps run in the order they were queued, one per callback: a step that
 * queues more work cannot run it in the same task.
 */
export function createSettleQueue({ schedule, view = () => 0 } = {}) {
  if (typeof schedule !== 'function') throw new TypeError('createSettleQueue needs a schedule function');
  const queue = [];
  let planned = false;
  const plan = () => { if (planned) return; planned = true; schedule(pump); };
  function pump() {
    planned = false;
    const step = queue.shift();
    if (step && step.view === view()) step.run();
    if (queue.length) plan();
  }
  return {
    enqueue(run, label = '') { queue.push({ view: view(), run, label }); plan(); },
    clear() { queue.length = 0; },
    pending: () => queue.length,
  };
}
