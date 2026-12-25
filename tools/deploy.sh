#!/usr/bin/env bash
# Build Audium, copy it to the NAS and create or update the "audium" TrueNAS custom app.
# Settings come from .env (see .env.example). Usage: tools/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Copy .env.example to .env and fill it in first."; exit 1; }
set -a; . ./.env; set +a
: "${NAS:?}" "${NAS_KEY:?}" "${APP_DIR:?}" "${NAVIDROME_URL:?}"
HOST=${NAS#*@}
nas() { ssh -i "$NAS_KEY" "$NAS" "$@"; }

nas "bash -c 'test -w $APP_DIR'" || {
  echo "$APP_DIR doesn't exist yet, or ${NAS%@*} can't write to it. Run this once in TrueNAS (System, Shell), then try again:"
  echo "  sudo install -d -o ${NAS%@*} -g ${NAS%@*} $APP_DIR"
  exit 1
}
[ -d node_modules ] || npm ci
npm run build
# Old hashed files stay on the NAS, so a page that is already open keeps working. data/ (Lidarr's address and key) is never touched.
tar -czf - dist -C deploy templates -C .. --transform 's,^dist-server,server,' dist-server | nas "bash -c 'tar -xzf - --no-same-owner --no-same-permissions -C $APP_DIR && mkdir -p $APP_DIR/data && chmod 700 $APP_DIR/data'"
export APP_UID BUILD
APP_UID=$(nas 'echo $(id -u):$(id -g)')
BUILD=$(cat dist-server/index.mjs deploy/templates/* | sha256sum | cut -c1-12) # changes when the containers need a restart
python3 -c 'import os,string,sys; sys.stdout.write(string.Template(open("compose.yaml").read()).substitute(os.environ))' | nas "bash -c 'cat > $APP_DIR/compose.yaml'"
nas "APP_DIR=$APP_DIR python3 -" <<'PY'
import json, os, subprocess
compose = open(os.environ["APP_DIR"] + "/compose.yaml").read()
call = lambda *a: subprocess.run(["midclt", "call", *a], capture_output=True, text=True)
q = call("app.query", json.dumps([["name", "=", "audium"]]))
if q.returncode:
    raise SystemExit(q.stderr)
exists = json.loads(q.stdout)
body = {"custom_compose_config_string": compose}
args = ["app.update", "audium", json.dumps(body)] if exists else ["app.create", json.dumps({"app_name": "audium", "custom_app": True, **body})]
r = call("-j", *args)
if r.returncode:
    print("\n".join((r.stdout + r.stderr).strip().splitlines()[-5:]))
    raise SystemExit("FAILED")
print("updated" if exists else "created", "audium")
PY
for _ in $(seq 30); do curl -fsS -m 3 "http://$HOST:30268/healthz" >/dev/null 2>&1 && { echo "Audium is up: http://$HOST:30268"; exit 0; }; sleep 2; done
echo "The app was applied but isn't answering on port 30268 yet. Check it in TrueNAS, Apps."; exit 1
