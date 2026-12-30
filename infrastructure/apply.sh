#!/usr/bin/env bash
# Run as timifi_staging. Only the independent fetch service may write packages.
set -euo pipefail
umask 027
cd /srv/timifi/staging
store=/var/lib/timifi-packages
[[ -e "$store/ready" ]] || exit 0
read -r main release < "$store/ready"
[[ $main =~ ^[0-9a-f]{40}$ && $release =~ ^[0-9a-f]{40}$ ]]
# Do not undo a manual rollback on the next poll.
[[ $(cat .last-auto 2>/dev/null || true) != "$release" ]] || exit 0
test -s "$store/$release.tar"
/usr/local/lib/timifi/deploy "$main" < "$store/$release.tar"
test "$(cat current/.revision)" = "$main"
printf '%s\n' "$release" > .last-auto.next
mv -Tf .last-auto.next .last-auto
