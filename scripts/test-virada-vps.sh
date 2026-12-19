#!/usr/bin/env bash
# Testes do apps/infra/virada-vps.sh (PET-69): monta um falso /opt e um falso /etc/nginx,
# roda --aplicar duas vezes seguidas e confere estado igual e backup não sobrescrito,
# depois --reverter e --help. Roda local com `pnpm run test:virada`.
set -u
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
VIRADA="$SCRIPT_DIR/../apps/infra/virada-vps.sh"
CONF_REPO="$SCRIPT_DIR/../apps/infra/nginx/nginx-petsystem-api.conf"
COMPOSE_REPO="$SCRIPT_DIR/../apps/infra/compose/compose.yaml"
fails=0
base=""

passa() { echo "ok - $1"; }
falha() { echo "FALHOU - $1"; fails=$((fails + 1)); }

igual() { # $1 esperado; $2 obtido; $3 descrição
  if [ "$1" = "$2" ]; then passa "$3"; else falha "$3 (esperado: $1; obtido: $2)"; fi
}
existe() { # $1 caminho; $2 descrição
  if [ -e "$1" ]; then passa "$2"; else falha "$2 (não existe: $1)"; fi
}
nao_existe() { # $1 caminho; $2 descrição
  if [ ! -e "$1" ]; then passa "$2"; else falha "$2 (existe: $1)"; fi
}

# Monta a estrutura da VPS ANTES da virada: repositório em $base/opt/pet-system com os
# arquivos nos caminhos antigos (deploy/) e um link do nginx apontando para lá.
monta() {
  limpa
  base=$(mktemp -d)
  local root="$base/opt/pet-system" ng="$base/etc/nginx/sites-enabled"
  mkdir -p "$root/deploy" "$root/apps/infra/nginx" "$root/apps/infra/compose" "$ng" "$root/.git/info"
  git -C "$root" init -q 2>/dev/null || true
  cp "$CONF_REPO" "$root/deploy/nginx-petsystem-api.conf"
  cp "$CONF_REPO" "$root/apps/infra/nginx/nginx-petsystem-api.conf"
  cp "$COMPOSE_REPO" "$root/deploy/compose.yaml"
  cp "$COMPOSE_REPO" "$root/apps/infra/compose/compose.yaml"
  printf 'POSTGRES_PASSWORD=senha-falsa-de-teste\n' > "$root/deploy/.env"
  ln -s "$root/deploy/nginx-petsystem-api.conf" "$ng/petsystem-api.conf"
}

limpa() {
  if [ -n "$base" ]; then rm -rf "$base"; fi
  base=""
}

roda() { # roda a virada contra o falso /opt; $@ = opções
  VIRADA_VPS_ROOT="$base/opt/pet-system" VIRADA_NGINX_DIR="$base/etc/nginx" bash "$VIRADA" "$@"
}

snapshot() { # estado observável: nomes e tipos, sem conteúdo de .env
  ( cd "$base" && find . -path ./opt/pet-system/.git -prune -o -printf '%y %p\n' | sort )
}

t_help() {
  local saida
  if saida=$(roda --help 2>&1); then
    if printf '%s' "$saida" | grep -q -- '--aplicar'; then
      passa "--help lista as opções"
    else
      falha "--help não cita --aplicar (saída: $saida)"
    fi
  else
    falha "--help sai com erro (saída: $saida)"
  fi
}

t_check() {
  monta
  local saida
  if roda --check > /dev/null 2>&1; then
    passa "--check roda sem erro"
  else
    falha "--check roda sem erro (saída: $saida)"
  fi
  nao_existe "$base/opt/pet-system/apps/infra/compose/.env" "--check não criou .env"
}

t_aplicar_duas_vezes() {
  monta
  local root="$base/opt/pet-system"
  local ng_link="$base/etc/nginx/sites-enabled/petsystem-api.conf"
  roda --aplicar > /dev/null 2>&1
  igual "$root/apps/infra/nginx/nginx-petsystem-api.conf" "$(readlink "$ng_link")" \
    "1ª passada: link do nginx reapontado para apps/infra"
  existe "$root/apps/infra/compose/.env" "1ª passada: .env copiado para apps/infra/compose"
  igual "POSTGRES_PASSWORD=senha-falsa-de-teste" "$(cat "$root/deploy/.env")" \
    "1ª passada: .env original intacto"
  existe "$root/.backup-virada-PET-69/manifesta.tsv" "1ª passada: backup criado com manifesta"
  if grep -qx '.backup-virada-PET-69/' "$root/.git/info/exclude"; then
    passa "1ª passada: backup fora do git (.git/info/exclude)"
  else
    falha "1ª passada: backup fora do git (.git/info/exclude)"
  fi

  printf 'marca\n' > "$root/.backup-virada-PET-69/marca-do-teste"
  local antes depois
  antes=$(snapshot)
  roda --aplicar > /dev/null 2>&1
  depois=$(snapshot)
  igual "$antes" "$depois" "2ª passada: mesmo estado (nada mudou)"
  existe "$root/.backup-virada-PET-69/marca-do-teste" "2ª passada: backup não sobrescrito"
  igual "$root/apps/infra/nginx/nginx-petsystem-api.conf" "$(readlink "$ng_link")" \
    "2ª passada: link continua no caminho novo"
}

t_reverter() {
  monta
  local root="$base/opt/pet-system"
  local ng_link="$base/etc/nginx/sites-enabled/petsystem-api.conf"
  roda --aplicar > /dev/null 2>&1
  roda --reverter > /dev/null 2>&1
  igual "$root/deploy/nginx-petsystem-api.conf" "$(readlink "$ng_link")" \
    "--reverter: link do nginx de volta ao caminho antigo"
  nao_existe "$root/apps/infra/compose/.env" "--reverter: removeu o .env que a virada criou"
  existe "$root/deploy/.env" "--reverter: .env original intacto"
}

t_aplicar_sem_pull() {
  limpa
  base=$(mktemp -d)
  local root="$base/opt/pet-system"
  mkdir -p "$root/deploy"
  cp "$CONF_REPO" "$root/deploy/nginx-petsystem-api.conf"
  local saida
  if roda --aplicar > /dev/null 2>&1; then
    falha "--aplicar sem apps/infra no repositório deveria falhar"
  else
    saida=$(roda --aplicar 2>&1)
    if printf '%s' "$saida" | grep -qi 'git pull'; then
      passa "--aplicar sem pull aborta pedindo git pull"
    else
      falha "--aplicar sem pull aborta com mensagem de git pull (saída: $saida)"
    fi
  fi
}

t_help
t_check
t_aplicar_duas_vezes
t_reverter
t_aplicar_sem_pull

limpa
if [ "$fails" -ne 0 ]; then
  echo "FALHOU: $fails caso(s)."
  exit 1
fi
echo "OK: todos os casos passaram."