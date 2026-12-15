#!/usr/bin/env python3
"""Quick live check (job 1319, mac/live-check3): fetch deploy-manifest,
index.html stamps, and vendor brotli size from the live site. Read-only.
Writes live-values.json next to this script. No local servers."""
import hashlib, html, json, pathlib, re, urllib.request, urllib.error
from datetime import datetime, timezone

BASE = "https://map.chrisfnicholson.com"
OUT = pathlib.Path(__file__).with_name("live-values.json")

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36"}

def fetch(path, headers=None):
    req = urllib.request.Request(BASE + path, headers={**UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read()
            return {"status": r.status, "headers": dict(r.headers), "body": body}
    except urllib.error.HTTPError as e:
        return {"status": e.code, "headers": dict(e.headers or {}), "body": e.read() if e.fp else b""}

def stamps(body_bytes):
    s = body_bytes.decode("utf-8", "replace")
    out = {}
    for attr in ["data-view", "data-drawing", "data-ground", "data-early", "data-archives", "data-ranges"]:
        m = re.search(rf'{attr}="([^"]*)"', s)
        if not m:
            out[attr] = None
            continue
        raw, decoded = m.group(1), html.unescape(m.group(1))
        e = {"raw_len": len(raw), "decoded_len": len(decoded), "decoded": decoded}
        try:
            parsed = json.loads(decoded)
            e["parsed_type"] = type(parsed).__name__
            if isinstance(parsed, dict):
                e["count"] = len(parsed)
                if attr == "data-ranges":
                    from collections import Counter
                    e["by_family"] = dict(Counter(k.split("/")[2] for k in parsed))
                    e["sheet1_count"] = sum(1 for k in parsed if "/sheet-1/" in k)
                    e["sheet1_keys"] = sorted(k for k in parsed if "/sheet-1/" in k)
            elif isinstance(parsed, list):
                e["count"] = len(parsed)
            e["parsed"] = parsed if attr != "data-ranges" else None
        except Exception:
            pass
        out[attr] = e
    return out

result = {"fetched_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
          "base": BASE, "job": 1319, "branch_worktree": "mac/live-check3"}

m = fetch("/deploy-manifest.json")
result["deploy_manifest"] = {"status": m["status"], "bytes": len(m["body"]),
    "etag": m["headers"].get("ETag") or m["headers"].get("etag"),
    "data": json.loads(m["body"])}

for label, path in [("index_slash", "/"), ("index_html", "/index.html")]:
    r = fetch(path)
    result[label] = {"status": r["status"], "bytes": len(r["body"]),
        "sha256": hashlib.sha256(r["body"]).hexdigest(),
        "etag": r["headers"].get("ETag") or r["headers"].get("etag"),
        "content_encoding": r["headers"].get("Content-Encoding") or r["headers"].get("content-encoding"),
        "stamps": stamps(r["body"])}

# Vendor: (a) .br asset directly, (b) .mjs with Accept-Encoding: br and a
# cache-busting query (edge-cached plain variant is reported separately),
# (c) .mjs plain URL with Accept-Encoding: br.
for key, path, hdrs in [
    ("vendor_br_asset", "/vendor/maplibre-gl.mjs.br", {}),
    ("vendor_mjs_br_cachebusted", "/vendor/maplibre-gl.mjs?cb=live-check-1319", {"Accept-Encoding": "br"}),
    ("vendor_mjs_br_plain_url", "/vendor/maplibre-gl.mjs", {"Accept-Encoding": "br"}),
    ("vendor_mjs_identity", "/vendor/maplibre-gl.mjs", {"Accept-Encoding": "identity"}),
]:
    r = fetch(path, hdrs)
    h = {k.lower(): v for k, v in r["headers"].items()}
    result[key] = {"url_path": path, "status": r["status"], "bytes": len(r["body"]),
        "sha256": hashlib.sha256(r["body"]).hexdigest(),
        "content_encoding": h.get("content-encoding"), "content_length": h.get("content-length"),
        "etag": h.get("etag"), "cf_cache_status": h.get("cf-cache-status"),
        "cache_control": h.get("cache-control"), "vary": h.get("vary")}

result["index_identical"] = result["index_slash"]["sha256"] == result["index_html"]["sha256"]
OUT.write_text(json.dumps(result, indent=1) + "\n")
print(json.dumps({k: result[k] for k in ["fetched_at_utc", "deploy_manifest", "index_identical"]}, indent=1))
for k in ["index_html"]:
    st = result[k]["stamps"]
    print(k, result[k]["bytes"], {a: (v["decoded_len"] if v else None) for a, v in st.items()})
    print(" data-ranges count/sheet1:", st["data-ranges"]["count"], st["data-ranges"]["sheet1_count"])
    print(" data-early:", st["data-early"]["decoded"], " data-archives count:", st["data-archives"]["count"])
for k in ["vendor_br_asset", "vendor_mjs_br_cachebusted", "vendor_mjs_br_plain_url", "vendor_mjs_identity"]:
    v = result[k]; print(k, v["bytes"], "ce=", v["content_encoding"], "cf=", v["cf_cache_status"], v["sha256"][:16])
