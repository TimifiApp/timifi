#!/usr/bin/env bash
# Run as root on a fresh Ubuntu host with PostgreSQL, Node 24, Python 3.12 and sudo.
set -euo pipefail
cd "$(dirname "$0")"
test -x /opt/timifi/node/bin/node
test "$(id -u)" = 0
systemctl enable --now postgresql
install -d /usr/local/lib/timifi /srv/timifi /etc/timifi
install -m 0755 deploy.sh /usr/local/lib/timifi/deploy
install -m 0644 unpack.py /usr/local/lib/timifi/unpack.py
install -m 0755 backup.sh /usr/local/lib/timifi/backup
for env in staging production; do
  user="timifi_$env"
  path="/srv/timifi/$env"
  case "$env" in
    staging) port=4410 ;;
    production) port=4420 ;;
  esac
  if ! id "$user" &>/dev/null; then
    useradd --system --create-home --home-dir "$path" --shell /bin/bash --user-group "$user"
  fi
  install -m 0700 -d -o "$user" -g "$user" "$path" "$path/releases" "/var/lib/timifi-$env"
  if [[ $env == staging ]]; then
    install -m 0755 -d -o "$user" -g "$user" /var/www/timifi/staging-releases
  fi
  if ! runuser -u postgres -- psql -Atc "SELECT 1 FROM pg_roles WHERE rolname='$user'" | grep -q 1; then
    runuser -u postgres -- createuser --no-createdb --no-createrole --no-superuser "$user"
  fi
  if ! runuser -u postgres -- psql -Atc "SELECT 1 FROM pg_database WHERE datname='$user'" | grep -q 1; then
    runuser -u postgres -- createdb --owner="$user" "$user"
  fi
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "REVOKE ALL ON DATABASE $user FROM PUBLIC; GRANT CONNECT ON DATABASE $user TO $user"
  install -d -o root -g "$user" -m 0750 "/etc/timifi/$env"
  if [[ ! -f /etc/timifi/$env/service.env ]]; then
    cat >"/etc/timifi/$env/service.env" <<ENV
NODE_ENV=production
ADMIN=off
API_HOST=127.0.0.1
API_PORT=$port
TIMIFI_ENV=$env
TIMIFI_DATA=/var/lib/timifi-$env
TIMIFI_CONFIG=/etc/timifi/$env/settings.json
TIMIFI_DB=postgres
PGHOST=/var/run/postgresql
PGUSER=$user
PGDATABASE=$user
TIMIFI_SPEECH_ROOT=/opt/timifi/voice
TIMIFI_PROXY=loopback
ENV
    if [[ $env == production ]]; then
      echo WEB_ORIGIN=https://timifi.ir >>"/etc/timifi/$env/service.env"
    else
      echo WEB_ORIGIN=https://staging.timifi.ir >>"/etc/timifi/$env/service.env"
    fi
    chown root:"$user" "/etc/timifi/$env/service.env"
    chmod 0640 "/etc/timifi/$env/service.env"
  fi
  if [[ ! -f /etc/timifi/$env/settings.json ]]; then
    python3 -I initial.py "$env" >"/etc/timifi/$env/settings.json"
    chown root:"$user" "/etc/timifi/$env/settings.json"
    chmod 0640 "/etc/timifi/$env/settings.json"
  fi
  {
    for unit in timifi-worker@$env.service timifi-api@$env.service; do
      echo "$user ALL=(root) NOPASSWD: /usr/bin/systemctl restart $unit"
    done
    if [[ $env == staging ]]; then echo "$user ALL=(root) NOPASSWD: /usr/bin/systemctl restart timifi-examples.service"; fi
  } >"/etc/sudoers.d/timifi-$env.tmp"
  chmod 0440 "/etc/sudoers.d/timifi-$env.tmp"
  visudo -c -f "/etc/sudoers.d/timifi-$env.tmp"
  mv -T "/etc/sudoers.d/timifi-$env.tmp" "/etc/sudoers.d/timifi-$env"
done
for name in api worker examples; do
  unit="timifi-$name@"
  inst='%i'
  if [[ $name == examples ]]; then unit=timifi-examples; inst=staging; fi
  cat >"/etc/systemd/system/$unit.service" <<UNIT
[Unit]
Description=Timifi $name $inst
After=network.target postgresql.service
Wants=postgresql.service
[Service]
WorkingDirectory=/srv/timifi/$inst/current
User=timifi_$inst
Group=timifi_$inst
EnvironmentFile=/etc/timifi/$inst/service.env
ExecStart=/opt/timifi/node/bin/node $name.ts
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectControlGroups=true
ProtectKernelModules=true
RestrictSUIDSGID=true
ReadWritePaths=/var/lib/timifi-$inst
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
MemoryMax=1500M
TasksMax=160
[Install]
WantedBy=multi-user.target
UNIT
done
install -m 0644 timifi-backup.service timifi-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable timifi-{api,worker}@{staging,production}.service timifi-examples.service
systemctl enable --now timifi-backup.timer
