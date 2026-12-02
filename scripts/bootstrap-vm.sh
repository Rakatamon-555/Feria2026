#!/usr/bin/env bash
# PIXEL ARCADE — prepara una VM Ubuntu de Oracle Cloud y levanta la app.
#
# Uso (en la VM, como usuario `ubuntu`):
#   curl -fsSL https://raw.githubusercontent.com/Rakatamon-555/Feria2026/master/scripts/bootstrap-vm.sh -o bootstrap.sh
#   bash bootstrap.sh pixel-arcade.duckdns.org
#
# El argumento es el dominio público (SITE_ADDRESS): DuckDNS o <IP>.nip.io.
# Es idempotente: se puede volver a correr para actualizar la app.
set -euo pipefail

SITE_ADDRESS="${1:-${SITE_ADDRESS:-}}"
REPO_URL="${REPO_URL:-https://github.com/Rakatamon-555/Feria2026.git}"
APP_DIR="${APP_DIR:-$HOME/pixel-arcade}"

if [[ -z "$SITE_ADDRESS" ]]; then
  echo "Falta el dominio. Ejemplo:"
  echo "  bash bootstrap.sh pixel-arcade.duckdns.org"
  echo "  bash bootstrap.sh 129.213.45.10.nip.io"
  exit 1
fi

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

# ── 1. Docker ────────────────────────────────────────────────────────────────
if ! command -v docker >/dev/null 2>&1; then
  say "Instalando Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
else
  say "Docker ya está instalado: $(docker --version 2>/dev/null || echo 'requiere re-login')"
fi

# En OCI el sudo es sin contraseña; así funciona incluso si el grupo docker
# todavía no está activo (primer login tras instalar).
DOCKER="sudo docker"
$DOCKER compose version >/dev/null

# ── 2. Firewall interno de la imagen Ubuntu de OCI ───────────────────────────
# Oracle abre los puertos en la Security List, pero la imagen trae iptables
# cerrado: sin esto Caddy nunca obtiene el certificado.
say "Abriendo 80/443 en iptables"
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 6 -p tcp --dport "$port" -j ACCEPT
    echo "    puerto $port abierto"
  else
    echo "    puerto $port ya estaba abierto"
  fi
done
if command -v netfilter-persistent >/dev/null 2>&1; then
  sudo netfilter-persistent save >/dev/null
  echo "    reglas guardadas (sobreviven al reinicio)"
else
  echo "    AVISO: instalá iptables-persistent para que las reglas sobrevivan al reinicio"
fi

# ── 3. Código ────────────────────────────────────────────────────────────────
if [[ -d "$APP_DIR/.git" ]]; then
  say "Actualizando el código en $APP_DIR"
  git -C "$APP_DIR" pull --ff-only
else
  say "Clonando en $APP_DIR"
  git clone "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"

# ── 4. Configuración ─────────────────────────────────────────────────────────
if [[ -f .env ]]; then
  sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=${SITE_ADDRESS}|" .env
else
  cp .env.example .env
  sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=${SITE_ADDRESS}|" .env
fi
sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=${SITE_ADDRESS}|" .env
say "SITE_ADDRESS = ${SITE_ADDRESS}"

mkdir -p data

# ── 5. Arranque ──────────────────────────────────────────────────────────────
say "Construyendo y levantando los contenedores"
$DOCKER compose up -d --build

say "Esperando a que la app responda"
for _ in $(seq 1 40); do
  if curl -fsS "https://${SITE_ADDRESS}/api/health" >/tmp/health.json 2>/dev/null; then
    echo "    $(cat /tmp/health.json)"
    say "Listo: https://${SITE_ADDRESS}"
    exit 0
  fi
  sleep 3
done

say "La app no respondió todavía. Revisá:"
echo "  sudo docker compose ps"
echo "  sudo docker compose logs --tail=50 caddy"
echo "  sudo docker compose logs --tail=50 app"
echo
echo "Causas típicas: el dominio no apunta a esta IP, o los puertos 80/443"
echo "siguen cerrados en la Security List de Oracle (Networking → VCN)."
exit 1
