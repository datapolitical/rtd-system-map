# 2026-12-29: the GraphQL back-off survives the relay object being dropped from memory

With polling every 30 s with nobody connected (2026-12-29-relay-always-on.md) the object is dropped from memory between
polls. The back-off after a rejected key or a bad GraphQL reply (5 minutes, doubling to 30) lived only in memory, so each
idle poll started with none: a rejected key would have been tried every 30 s all night instead of after 5 to 30 minutes.

**It is stored when it is set or cleared.** `makeBackoff` (`live/src/graphql.mjs`) takes an `onChange` callback, called when
a back-off is set or grows and when one is cleared by a good GraphQL reply, and not on a cycle that changes nothing. The relay
writes `{ until, wait, detail }` under `graphql-backoff` (one small value) and deletes it when the back-off clears. The write
is finished before the cycle that made it ends.

**It is read when the object starts.** Before its first vehicle cycle the object reads the value and gives it to
`backoff.restore`. A value that is not a number pair, has a wait of zero, a negative wait or one over 30 minutes, ends more
than 30 minutes ahead (absurdly far), or ended more than 30 minutes ago, is ignored, and GraphQL is tried as if there were no
back-off. A back-off that has just ended is taken back, so the next failure doubles from its wait. The public feed serves
while the back-off holds, as before.

Not changed: the waits, which failures start a back-off, and the alert rules (a back-off cycle still counts as a fallback cycle).
