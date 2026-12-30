#!/usr/bin/env bash
set -euo pipefail
umask 077
root=/var/backups/timifi
install -d -m 0700 "$root"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp -d "$root/.pending.XXXXXXXX")
for env in staging production; do
  runuser -u postgres -- pg_dump --format=custom --no-owner "timifi_$env" > "$tmp/$env.dump"
  pg_restore --list "$tmp/$env.dump" >/dev/null
  cp -a "/etc/timifi/$env" "$tmp/"
done
mv -T "$tmp" "$root/$stamp"
find "$root" -mindepth 1 -maxdepth 1 -type d -name '20??????T??????Z' -mtime +13 -exec rm -r -- {} +
