#!/usr/bin/env bash
# Remakes docs/images: a throwaway Navidrome with made-up music, the real app on top, then pictures of it. Needs Docker, Node, ffmpeg and Python with Pillow.
# PLAYWRIGHT=<path to an installed playwright-core 1.66.1> tools/readme/make.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PLAYWRIGHT:?}"
W=$(mktemp -d); mkdir "$W"/{art,library,data,raw,g}
NET=audium-readme
clean() { docker rm -f $NET-nd $NET-web >/dev/null 2>&1 || true; docker network rm $NET >/dev/null 2>&1 || true; rm -rf "$W"; }
trap clean EXIT
docker network create $NET >/dev/null
pw() { local script=$1; shift; docker run --rm --network $NET --ipc host -u "$(id -u)" -e HOME=/tmp -e PW=/pw "$@" -v "$PLAYWRIGHT":/pw:ro -v "$PWD":/r -v "$W":/w mcr.microsoft.com/playwright:v1.66.1-noble node "/r/tools/readme/$script"; }
pw render.mjs -e OUT=/w/art
node tools/readme/library.mjs "$W/art"
for a in "$W"/art/*/; do if ls "$a"/*/*.mp3 >/dev/null 2>&1; then cp -r "$a" "$W/library/"; fi; done
docker build -q -t audium-readme . >/dev/null
docker run -d --name $NET-nd --network $NET --user "$(id -u):$(id -g)" -v "$W/library":/music:ro -v "$W/data":/data -e ND_DEVAUTOCREATEADMINPASSWORD=audium-test -e ND_ENABLEEXTERNALSERVICES=false deluan/navidrome:0.65.0 >/dev/null
docker run -d --name $NET-web --network $NET -p 127.0.0.1:4610:8080 -e NAVIDROME_URL=http://$NET-nd:4533 audium-readme >/dev/null
sleep 15
BASE=http://127.0.0.1:4610 node tools/readme/seed.mjs
# a time zone where it's evening, for the greeting
ZONE=Etc/GMT$(( ( $(date -u +%-H) - 20 ) )); case $ZONE in *GMT-*) h=${ZONE#*GMT-}; [ "$h" -gt 14 ] && ZONE=Etc/GMT+$((24 - h));; *) ZONE=Etc/GMT+${ZONE#*GMT};; esac
# Etc/GMT+5 means five hours behind
pw shots.mjs -e BASE=http://$NET-web:8080 -e OUT=/w/raw -e ART=/w/art -e ZONE="$ZONE"
pw graphics.mjs -e ART=/w/art -e RAW=/w/raw -e OUT=/r/docs/images -e TMP=/w/g
python3 tools/readme/pack.py "$W/g"
