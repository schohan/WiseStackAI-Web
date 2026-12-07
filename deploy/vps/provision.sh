#!/usr/bin/env bash
# Prepare a fresh Ubuntu 22.04/24.04 or Debian 12 VPS for one WiseStackAI environment.
# Run once as root:  sudo bash provision.sh staging|production [deploy-user]
# Safe to rerun. Installs Docker Engine + Compose plugin from Docker's apt repo,
# opens only SSH/HTTP/HTTPS, adds swap for the image build, creates the deploy user
# and the restricted config directory /etc/wisestack/<env>.
set -euo pipefail

ENVIRONMENT="${1:-}"
DEPLOY_USER="${2:-wisestack}"
case "$ENVIRONMENT" in staging|production) ;; *) echo "Usage: $0 staging|production [deploy-user]" >&2; exit 1 ;; esac
[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) echo "Unsupported OS: $ID (use Ubuntu or Debian)." >&2; exit 1 ;; esac

echo "== packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl git gnupg ufw unattended-upgrades

echo "== docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Rotate container logs so stdout logging can't fill the disk.
if [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "log-driver": "local",\n  "log-opts": { "max-size": "20m", "max-file": "5" }\n}\n' > /etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable --now docker

echo "== firewall (22, 80, 443)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# Docker-published ports bypass ufw; compose.yaml publishes only the gateway's 80/443.

echo "== swap (the Astro build needs ~2 GB)"
if ! swapon --show | grep -q . && [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -lt 4000000 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== deploy user and directories"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DEPLOY_USER"
usermod -aG docker "$DEPLOY_USER"
if [ -f /root/.ssh/authorized_keys ] && [ ! -f "/home/$DEPLOY_USER/.ssh/authorized_keys" ]; then
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /root/.ssh/authorized_keys "/home/$DEPLOY_USER/.ssh/"
fi
CONFIG_DIR="/etc/wisestack/$ENVIRONMENT"
install -d -m 750 -o root -g "$DEPLOY_USER" /etc/wisestack
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$CONFIG_DIR"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/opt/wisestack/$ENVIRONMENT" /var/backups/wisestack

echo
echo "Done. Public IP for the Atlas IP access list and DNS:"
curl -fsS4 https://api.ipify.org || true
echo
echo "Next: copy deploy/vps/env/*.example into $CONFIG_DIR (drop .example), fill them in, chmod 600,"
echo "then as $DEPLOY_USER run: release.sh $ENVIRONMENT <git-ref>. See deploy/vps/README.md."
