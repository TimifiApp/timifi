#!/usr/bin/env bash
# Only timifi_fetch can use the read-only deploy key. Never check out remote code.
set -euo pipefail
umask 027
cd /var/lib/timifi-fetch/repo.git
store=/var/lib/timifi-packages
remote=git@github.com:TimifiApp/timifi.git
export GIT_TERMINAL_PROMPT=0
export GIT_SSH_COMMAND="ssh -F /dev/null -i /etc/timifi/fetch/identity -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=12 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/etc/timifi/fetch/known_hosts -o GlobalKnownHostsFile=none -o UpdateHostKeys=no"
refs=$(git ls-remote --heads "$remote" refs/heads/main refs/heads/staging-release)
main=$(awk '$2=="refs/heads/main" {print $1}' <<<"$refs")
release=$(awk '$2=="refs/heads/staging-release" {print $1}' <<<"$refs")
[[ $main =~ ^[0-9a-f]{40}$ ]]
if [[ -z $release ]]; then exit 0; fi
[[ $release =~ ^[0-9a-f]{40}$ ]]
if [[ $(cat "$store/ready" 2>/dev/null || true) == "$main $release" && -s "$store/$release.tar" ]]; then
  exit 0
fi
# An unsigned revision or a release for another main commit cannot activate.
if [[ -f "$store/ready" ]]; then mv -f "$store/ready" "$store/last"; fi
if [[ $(git rev-parse --verify refs/timifi/verified 2>/dev/null || true) != "$release" ]]; then
  git fetch --no-tags --depth=1 "$remote" refs/heads/staging-release
  [[ $(git rev-parse --verify FETCH_HEAD) == "$release" ]]
fi
git -c gpg.ssh.allowedSignersFile=/etc/timifi/staging-signers verify-commit "$release"
git update-ref refs/timifi/verified "$release"
[[ $(git log -1 --format=%B "$release") == "$main" ]] || { echo 'Waiting for a tested release of main'; exit 0; }
git archive --format=tar "$release" > "$store/.pending"
test "$(stat -c %s "$store/.pending")" -le 33554432
mv -Tf "$store/.pending" "$store/$release.tar"
printf '%s %s\n' "$main" "$release" > "$store/.ready"
mv -Tf "$store/.ready" "$store/ready"
echo "Verified package for $main"
