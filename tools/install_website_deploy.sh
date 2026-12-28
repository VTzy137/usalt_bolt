#!/bin/sh
set -eu

app=/srv/usalt-bolt
site="$app/site"
account=usalt-publish
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

[ "$(id -u)" -eq 0 ]
[ -s "$app/current/index.html" ]
if ! id "$account" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin "$account"
fi
install -d -m 0755 -o "$account" -g "$account" "$site"
if [ ! -L "$site/current" ]; then
    previous=$(readlink -f "$app/current")
    ln -s "$previous" "$site/current"
fi
if [ "$(readlink "$app/current")" != site/current ]; then
    next=$(mktemp -d "$app/.switch.XXXXXX")
    ln -s site/current "$next/current"
    mv -Tf "$next/current" "$app/current"
    rmdir "$next"
fi
install -d -m 0755 /opt/usalt-bolt
install -m 0644 "$source_dir/pull_website.py" /opt/usalt-bolt/pull_website.py

cat > /etc/systemd/system/usalt-bolt-deploy.service <<'UNIT'
[Unit]
Description=Update the static Chay di website from the public GitHub build
After=network-online.target

[Service]
Type=oneshot
User=usalt-publish
Group=usalt-publish
ExecStart=/usr/bin/python3 /opt/usalt-bolt/pull_website.py /srv/usalt-bolt/site
TimeoutStartSec=120
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ReadWritePaths=/srv/usalt-bolt/site
UNIT

cat > /etc/systemd/system/usalt-bolt-deploy.timer <<'UNIT'
[Unit]
Description=Check for a new Chay di production build

[Timer]
OnBootSec=45s
OnUnitInactiveSec=2min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now usalt-bolt-deploy.timer
systemctl start usalt-bolt-deploy.service
