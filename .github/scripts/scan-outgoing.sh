#!/usr/bin/env bash
# Scan what a queue job is about to push for the OpenCode key.
#   scan-outgoing.sh BASE HEAD OUTDIR      (KEY from the environment, may be empty)
# Looks at, as raw bytes (grep -a):
#   - every file and folder name and every blob reachable from HEAD and not from BASE (merges and commits that
#     were later undone included; binary files too),
#   - every commit message and author/committer name in BASE..HEAD,
#   - every file under OUTDIR.
# For each: the exact keys (KEY, KEY_OR, KEY_KILO when set) and anything shaped like an OpenCode key (the prefix oc, sk, then 8+ characters).
# Exit 0 clean, 1 found, 2 could not check. Never prints what matched.
# (A blob that is compressed hides its text from this scan; the job's checkout
# is plain files, so only a job that compresses a key on purpose gets past.)
set -u -o pipefail
BASE=${1:-}
HEAD_REF=${2:-}
OUTDIR=${3:-}
# Exact values: KEY (OpenCode), KEY_OR (OpenRouter), KEY_KILO (Kilo); any may be empty.
KEYS=()
for k in "${KEY:-}" "${KEY_OR:-}" "${KEY_KILO:-}"; do [ -z "$k" ] || KEYS+=("$k"); done
PAT='oc_sk_[A-Za-z0-9_]{8,}|sk-or-v1-[A-Za-z0-9]{16,}'

fail() { echo "scan-outgoing: $1" >&2; exit 2; }

[ -n "$BASE" ] || fail "no base commit"
[ -n "$HEAD_REF" ] || fail "no head commit"
[ -d "$OUTDIR" ] || fail "output folder missing"
git rev-parse --verify -q "$BASE^{commit}" >/dev/null 2>&1 || fail "base is not a commit"
git rev-parse --verify -q "$HEAD_REF^{commit}" >/dev/null 2>&1 || fail "head is not a commit"

T=$(mktemp -d) || fail "no temp folder"
trap 'rm -rf "$T"' EXIT

FOUND=0
ERR=0
# g ARGS...: one grep; 0 = match, 1 = none, anything else = could not check.
g() {
  grep "$@" >/dev/null 2>&1
  case $? in 0) FOUND=1 ;; 1) ;; *) ERR=1 ;; esac
}
# scan_file FILE
scan_file() {
  for k in ${KEYS[@]+"${KEYS[@]}"}; do g -aqF -e "$k" -- "$1"; done
  g -aqE -e "$PAT" -- "$1"
}

# 1. Names (file and folder names in every tree) and blobs (raw bytes, one stream).
git rev-list --objects "$BASE..$HEAD_REF" > "$T/objs" 2>/dev/null || fail "git rev-list failed"
scan_file "$T/objs"   # lines are "id path": the paths are the entry names
cut -d' ' -f1 "$T/objs" | git cat-file --batch-check='%(objecttype) %(objectname)' > "$T/types" 2>/dev/null \
  || fail "git cat-file failed"
if grep -q missing "$T/types"; then fail "an object is missing"; fi
awk '$1=="blob"{print $2}' "$T/types" | sort -u > "$T/blobs" || fail "could not list blobs"
git cat-file --batch < "$T/blobs" > "$T/blobdata" 2>/dev/null || fail "git cat-file failed"
scan_file "$T/blobdata"

# 2. Commit messages and names in the range (merges included).
git log --format='%an %ae %cn %ce%n%B' "$BASE..$HEAD_REF" > "$T/msgs" 2>/dev/null || fail "git log failed"
scan_file "$T/msgs"

# 3. The job's output folder.
for k in ${KEYS[@]+"${KEYS[@]}"}; do g -arlF -e "$k" -- "$OUTDIR"; done
g -arlE -e "$PAT" -- "$OUTDIR"

[ "$FOUND" = 1 ] && exit 1
[ "$ERR" = 1 ] && exit 2
exit 0
