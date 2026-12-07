#!/usr/bin/env bash
# Prepare an Ubuntu 22.04/24.04 or Debian 12 host for one WiseStackAI environment.
# Run once as root:  sudo [FIREWALL=0] [WISESTACK_HOME=/home/<user>/wisestack] bash provision.sh staging|production [deploy-user]
# Safe to rerun. Installs Docker Engine + Compose plugin from Docker's apt repo when Docker
# is missing, adds swap for the image build, creates the deploy user and the restricted
# config directory /etc/wisestack/<env>.
# FIREWALL=1 (default) enables ufw allowing only SSH/HTTP/HTTPS. Use FIREWALL=0 on a shared
# or LAN server whose other services must stay reachable.
# A Docker that was already installed is left as configured (no daemon.json, no restart).
# WISESTACK_HOME=/home/<user>/wisestack keeps config, releases and backups in that one folder
# instead of /etc/wisestack, /opt/wisestack and /var/backups/wisestack. Required with snap Docker,
# which can only reach non-hidden paths under /home.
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
FRESH_DOCKER=0
if ! command -v docker >/dev/null; then
  FRESH_DOCKER=1
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Rotate container logs so stdout logging can't fill the disk. Only on a fresh install:
# restarting an existing Docker would stop the containers already running on this host.
if [ "$FRESH_DOCKER" = 1 ] && [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "log-driver": "local",\n  "log-opts": { "max-size": "20m", "max-file": "5" }\n}\n' > /etc/docker/daemon.json
  systemctl restart docker
fi
if [ "$FRESH_DOCKER" = 1 ]; then
  systemctl enable --now docker
elif command -v snap >/dev/null && snap list docker >/dev/null 2>&1; then
  # Snap Docker runs as snap.docker.dockerd and can only bind-mount from non-hidden paths under /home.
  echo "Docker is the snap package: it can only reach non-hidden paths under /home."
  [ -n "${WISESTACK_HOME:-}" ] || { echo "Rerun with WISESTACK_HOME=/home/$DEPLOY_USER/wisestack." >&2; exit 1; }
fi

if [ "${FIREWALL:-1}" = 1 ]; then
  echo "== firewall (22, 80, 443)"
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
  # Docker-published ports bypass ufw; compose.yaml publishes only the gateway's 80/443.
else
  echo "== firewall skipped (FIREWALL=0)"
fi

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
if [ -n "${WISESTACK_HOME:-}" ]; then
  case "$WISESTACK_HOME" in /home/*) ;; *) echo "WISESTACK_HOME must be under /home." >&2; exit 1 ;; esac
  CONFIG_DIR="$WISESTACK_HOME/$ENVIRONMENT/config"
  install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$WISESTACK_HOME" "$WISESTACK_HOME/$ENVIRONMENT" "$WISESTACK_HOME/backups"
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$CONFIG_DIR"
else
  CONFIG_DIR="/etc/wisestack/$ENVIRONMENT"
  install -d -m 750 -o root -g "$DEPLOY_USER" /etc/wisestack
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$CONFIG_DIR"
  install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/opt/wisestack/$ENVIRONMENT" /var/backups/wisestack
fi

echo
echo "Done. Docker: $(docker --version)"
echo "Compose: $(docker compose version --short 2>/dev/null || echo missing) (need 2.30 or newer)"
echo "LAN addresses: $(hostname -I 2>/dev/null || true)"
echo "Public IP (for the Atlas IP access list): $(curl -fsS4 --max-time 5 https://api.ipify.org || echo unknown)"
echo "Next: copy deploy/vps/env/*.example into $CONFIG_DIR (drop .example), fill them in, chmod 600,"
echo "then as $DEPLOY_USER run: check-env.sh $ENVIRONMENT, then release.sh $ENVIRONMENT <git-ref>. See deploy/vps/README.md."
