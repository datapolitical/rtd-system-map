#!/bin/sh
# The whole phone run, one heavy job at a time. Usage: URL=http://127.0.0.1:$PORT OUT=qa/.scratch/screen/phone-run sh qa/screen/phone/run.sh
set -e
D="node qa/screen/phone/drive.mjs --url ${URL:?} --theme both"
O=${OUT:?}
mkdir -p "$O"
$D --mode views --set smoke --out "$O/views-smoke"
$D --mode views --set grid --budget ${BUDGET:-100} --out "$O/views-grid"
$D --mode states --out "$O/states"
$D --mode key --out "$O/key"
$D --mode select --out "$O/select"
$D --mode jump --out "$O/jump"
$D --mode flicker --out "$O/flicker"
# WebKit: the same views and states, for the differences
$D --mode views --set smoke --engine webkit --out "$O/webkit-views-smoke"
$D --mode states --engine webkit --out "$O/webkit-states"
echo ALL DONE
