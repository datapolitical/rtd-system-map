- 2026-12-16: Read the client's real `Accept-Encoding` from
  `request.cf.clientAcceptEncoding` in `functions/_middleware.js`, not only
  from the header, because Cloudflare rewrites the header to `br, gzip` for
  every request before a Function runs (Cloudflare HTTP headers docs: "For
  incoming requests, the value of this header will always be set to
  `accept-encoding: br, gzip` ... the original value will be available in
  `request.cf.clientAcceptEncoding`"). The #820 middleware was deployed and
  its `private` + `CDN-Cache-Control: no-store` headers were live, yet an
  identity request still carried `ETag: W/"3bf4ba21...-br"` and
  `If-None-Match: W/"3bf4ba21...-br"` still answered 304. Live curl matrix
  (2026-12-16, map.chrisfnicholson.com): the plain asset's own ETag is
  `"b76d5268..."` and the `.br` asset's is `"3bf4ba21..."`; identity responses
  showed `W/"3bf4ba21...-br"` (the brotli branch's tag, weakened) with no
  `Content-Encoding` and no `Content-Length`, and `INM W/"b76d5268..."`
  answered 200. So the brotli branch, not the identity branch, ran for every
  client: the header said brotli was accepted. The fix reads the real list
  from `request.cf` (falling back to the header where there is no cf object,
  as in unit tests), so an identity client reaches the identity branch and
  gets its own `W/"<plain hash>"` tag that the brotli variant's tag cannot
  revalidate. This follows Principle 2, "**It is a pleasure to use, and
  everything can be read.** ... nothing makes them wait, hunt or tap twice"
  (docs/principles.md): the 1.1 MB module still arrives, but a revalidation
  no longer hands one variant's tag to the other. Rejected: removing the
  identity ETag and relying on Last-Modified, which does not stop the
  brotli branch from running; and a single shared ETag for both variants,
  which would keep the cross-variant 304 the #820 follow-up exists to remove.
  Live re-verification follows a deploy; this change does not deploy itself.
