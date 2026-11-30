#!/usr/bin/env bash
# Temporary public HTTPS via localhost.run → :8787 (systemd --user)
# Use when Cloudflare quick tunnel (trycloudflare) returns 1033 from this network.
# Prefer SSH key + ssh.localhost.run (nokey@ often gets hostname + 502 "no tunnel").
# URL in: journalctl --user -u samostroy-lhr | grep lhr.life
set -euo pipefail

mkdir -p "$HOME/.ssh" "$HOME/.config/systemd/user"
if [[ ! -f "$HOME/.ssh/id_ed25519" ]]; then
  ssh-keygen -t ed25519 -N '' -f "$HOME/.ssh/id_ed25519" -C 'samostroy-lhr'
fi

cat > "$HOME/.config/systemd/user/samostroy-lhr.service" <<'EOF'
[Unit]
Description=Samostroy localhost.run tunnel to :8787 (SSH key)
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/ssh -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -i %h/.ssh/id_ed25519 -R 80:127.0.0.1:8787 ssh.localhost.run
Restart=on-failure
RestartSec=20
StartLimitIntervalSec=600
StartLimitBurst=5

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now samostroy-lhr.service
if command -v loginctl >/dev/null 2>&1; then
  sudo loginctl enable-linger "$USER" || true
fi

sleep 15
systemctl --user --no-pager --full status samostroy-lhr.service | head -20 || true
echo
echo "URL: journalctl --user -u samostroy-lhr -n 40 --no-pager | grep -oE 'https://[a-z0-9]+\\.(app\\.)?lhr\\.life'"
echo "Health: curl -sS \"\$(that-url)/health\""
echo "Sync Pages without Vite rebuild: on ASUS → pwsh deploy/sync-api-config.ps1"
echo "Optional: register pubkey at https://admin.localhost.run/ for longer-lived free hostname."
