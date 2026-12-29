# 2026-12-29: a new socket's first frame is not hours old, and the relay answers a page's close

A page opened after the relay had been idle was first sent the stored state. Polling stops when the last
viewer leaves, so that state can be hours old: on 2026-12-29 a phone opened the RTD Live Map and drew
positions about ten hours old before the first poll replaced them. Measured against the live relay that
afternoon, an idle relay's first frame was 318 s old and the poll's update followed 0.7 s later; ten idle hours
make the first frame ten hours old.

**The first frame waits for a poll.** A non-card socket that connects when the stored state is more than one
poll (15 s) old starts a poll (`wake()`) and waits for it, for at most 2.5 s (the wait `GET /snapshot` already
has). Then it is sent the newest stored state. If RTD is failing or slow the frame still goes out at the
deadline: the stored vehicles, with the problem the failed poll recorded. A state under 15 s old is sent at
once, as before. Card sockets get no frame and do not wait.

**The alarm cannot send ahead of the first frame.** The socket's attachment says `pending` until its first frame
is sent, and the alarm skips a pending socket. The frame is built from one read of the state and sent only if
that state is still the newest afterwards (otherwise it is built again, at most three times). The socket's `seq`
is set in the same turn as the send, so the next delta can neither arrive first nor be skipped. Before this,
a poll that finished while the first frame was being built (a first `?all=1` page waits up to 3 s for route
inference) sent the socket `update seq N+1` and then its own `snapshot seq N`: seen live on 2026-12-29, and the
page treated the update as a gap, dropped the socket and then drew the stale snapshot that trailed it.

**A close frame with no status code is answered.** A browser's `socket.close()` with no arguments arrives as
code 1005, and 1006 is never sent; `webSocket.close(1005)` throws, which `webSocketClose` swallowed, so the page's
close was never answered and its `close` event came only after the browser's own timeout (20 s measured from Node, against
0.06 s for `close(1000)`). Both are now answered with 1000.

Not changed: the message format, the poll interval, `GET /snapshot`. The Worker is deployed by hand
(`npm run deploy:live`), not on merge.
