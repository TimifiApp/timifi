#!/usr/bin/env bash
# Invoked as timifi_staging or timifi_production, never as root.
set -Eeuo pipefail
umask 027
export PATH=/opt/timifi/node/bin:/usr/bin:/bin
case "$(id -un)" in
  timifi_staging) env=staging; port=4410; units=(timifi-shop.service);;
  timifi_production) env=production; port=4420; units=();;
  *) echo "Wrong deployment account" >&2; exit 1;;
esac
units+=("timifi-worker@$env.service" "timifi-api@$env.service")
base="/srv/timifi/$env"
cd "$base"
exec 9>"$base/.lock"
flock -w 90 9
old=$(readlink current || true)
if [[ ${1:-} == --rollback && -z ${SSH_ORIGINAL_COMMAND:-} ]]; then
  rel=$(readlink previous)
  [[ $rel == releases/* && -d $rel && $rel != "$old" ]]
else
  rev=${SSH_ORIGINAL_COMMAND:-${1:-}}
  [[ $rev =~ ^[a-f0-9]{40}$ ]] || { echo "Expected a commit SHA" >&2; exit 2; }
  rel=$(mktemp -d "releases/$rev.XXXXXXXX")
  # stdin is git archive --format=tar HEAD:server. Never trust paths or links.
  python3 -I /usr/local/lib/timifi/unpack.py "$rel"
  (cd "$rel" && npm ci --omit=dev --ignore-scripts --no-fund --no-audit --fetch-retries=2)
  echo "$rev" > "$rel/.revision"
fi
activate() {
  ln -sfn "$1" .next
  mv -Tf .next current
  for svc in "${units[@]}"; do sudo -n /usr/bin/systemctl restart "$svc" || return 1; done
  for _ in $(seq 1 25); do
    if curl -fsS --max-time 2 "http://127.0.0.1:$port/health" 2>/dev/null | grep -q '"ok":true' &&
       systemctl is-active --quiet "timifi-worker@$env.service"; then
      if [[ $env == staging ]] && ! systemctl is-active --quiet timifi-shop.service; then sleep 1; continue; fi
      return 0
    fi
    sleep 1
  done
  return 1
}
if ! activate "$rel"; then
  echo 'Health check failed' >&2
  if [[ -n $old && -d $old ]]; then activate "$old" || echo "Rollback failed" >&2; fi
  exit 1
fi
if [[ -n $old && -d $old && $old != "$rel" ]]; then ln -sfn "$old" previous; fi
echo "Healthy $env $(cat current/.revision)"
