#!/usr/bin/env bash
# PET-69 — Ajusta a VPS (/opt/pet-system) aos caminhos novos da infra (apps/infra/).
#
# O compose de produção saiu de deploy/compose.yaml para apps/infra/compose/compose.yaml e a
# conf do nginx saiu de deploy/nginx-petsystem-api.conf para apps/infra/nginx/nginx-petsystem-api.conf.
# Depois do git pull, todo link do nginx do host que aponta para o caminho antigo quebra; este
# script apontá-los para o novo e leva o .env do compose junto (sem mostrar conteúdo).
#
# Antes de mudar qualquer arquivo ele copia o que precisa para $RAIZ/.backup-virada-PET-69/,
# de fora do git (o script confirma isso na primeira checagem). --reverter traz os originais.
#
# Uso:      virada-vps.sh [--check | --aplicar | --reverter | --help]
# Teste:    VIRADA_VPS_ROOT e VIRADA_NGINX_DIR apontam para uma cópia local da estrutura da VPS
#           (usado no teste com falso /opt; no servidor não precisa de nada).
#
# A virada na VPS é só feita pelo Pedro, na janela combinada, antes de qualquer deploy da main.
set -euo pipefail

RAIZ_PADRAO=/opt/pet-system
NGINX_PADRAO=/etc/nginx
RAIZ="${VIRADA_VPS_ROOT:-$RAIZ_PADRAO}"
NGINX_DIR="${VIRADA_NGINX_DIR:-$NGINX_PADRAO}"
BACKUP="$RAIZ/.backup-virada-PET-69"
MANIFEST="$BACKUP/manifesta.tsv"

NOVO_CONF="apps/infra/nginx/nginx-petsystem-api.conf"
NOVO_COMPOSE="apps/infra/compose/compose.yaml"
NOVO_ENV="apps/infra/compose/.env"
ANTIGO_CONF="deploy/nginx-petsystem-api.conf"
ANTIGO_ENV="deploy/.env"

log() { printf '%s\n' "$*"; }

ajuda() {
  cat <<'FIM'
Ajusta a VPS (/opt/pet-system) aos caminhos novos da infra (apps/infra/).

  --check    Mostra o estado: caminhos novos no repositório, links do nginx que
             ainda apontam para o caminho antigo e situação do backup. Não muda nada.
  --aplicar  Faz a virada: cria o backup (só na primeira vez, nunca sobrescreve),
             reaponta os links do nginx do host e copia o .env do compose de produção
             para apps/infra/compose/.env (conteúdo não é lido nem mostrado).
  --reverter Desfaz a virada: devolve cada link ao caminho antigo e remove o .env
             que o script criou, usando o manifesto do backup.
  --help     Esta ajuda.

Onde ele mexe: apenas links do nginx e o arquivo .env do compose de produção.
Banco, volumes e certificados não são tocados. Quem roda é o Pedro, na janela
combinada, antes de qualquer deploy da main.

Variáveis (só para teste com cópia local da estrutura da VPS):
  VIRADA_VPS_ROOT  pasta do repositório na VPS (padrão /opt/pet-system)
  VIRADA_NGINX_DIR pasta do nginx do host  (padrão /etc/nginx)
FIM
}

# Links do nginx do host (e subpastas) cujo alvo é um caminho dado, absoluto ou relativo.
links_para() {
  local alvo_alvo="$1" link alvo canon
  [ -d "$NGINX_DIR" ] || return 0
  while IFS= read -r link; do
    alvo=$(readlink "$link" || true)
    [ -n "$alvo" ] || continue
    canon=$(realpath -m -- "$alvo" 2>/dev/null || printf '%s' "$alvo")
    if [ "$canon" = "$alvo_alvo" ]; then
      printf '%s\n' "$link"
    fi
  done < <(find "$NGINX_DIR" -type l 2>/dev/null)
}

estado_repo() {
  # 0 = caminhos novos presentes; 1 = ainda nos caminhos antigos
  if [ -f "$RAIZ/$NOVO_CONF" ] && [ -f "$RAIZ/$NOVO_COMPOSE" ]; then
    return 0
  fi
  return 1
}

checar() {
  local novos=0
  if [ ! -d "$RAIZ" ]; then
    log "ERRO: $RAIZ não existe."
    return 1
  fi
  if estado_repo; then
    novos=1
    log "repositório: caminhos novos presentes ($NOVO_CONF, $NOVO_COMPOSE)."
  else
    log "repositório: AINDA nos caminhos antigos (apps/infra incompleto). Faça git pull em $RAIZ antes de aplicar."
  fi
  local antigos
  antigos=$(links_para "$RAIZ/$ANTIGO_CONF")
  if [ -n "$antigos" ]; then
    log "nginx: links apontando para o caminho antigo (precisam de --aplicar):"
    printf '%s\n' "$antigos" | sed 's/^/  /'
  else
    log "nginx: nenhum link apontando para o caminho antigo."
  fi
  local novas
  novas=$(links_para "$RAIZ/$NOVO_CONF")
  if [ -n "$novas" ]; then
    log "nginx: links já no caminho novo:"
    printf '%s\n' "$novas" | sed 's/^/  /'
  fi
  if [ -e "$RAIZ/$ANTIGO_ENV" ]; then
    log ".env do compose: presente em $ANTIGO_ENV (a virada copia para $NOVO_ENV)."
  fi
  if [ -d "$BACKUP" ]; then
    log "backup: $BACKUP já existe (a virada já rodou; reaplicar não o sobrescreve)."
  else
    log "backup: ainda não existe."
  fi
  if [ "$novos" -eq 1 ]; then
    log "estado: pronto para --aplicar (ou nada a fazer se os links já estão novos)."
  fi
  return 0
}

# Garante que a pasta de backup fica de fora do git (entra no .git/info/exclude, que não
# é versionado). Roda só na primeira vez; depois é no-op.
fora_do_git() {
  local git_dir="$RAIZ/.git"
  [ -d "$git_dir" ] || return 0
  if grep -qx '.backup-virada-PET-69/' "$git_dir/info/exclude" 2>/dev/null; then
    return 0
  fi
  printf '.backup-virada-PET-69/\n' >> "$git_dir/info/exclude"
  log "backup: pasta adicionada ao .git/info/exclude (de fora do git)."
}

criar_backup() {
  if [ -d "$BACKUP" ]; then
    log "backup: já existe em $BACKUP; preservado (não sobrescrito)."
    return 0
  fi
  mkdir -p "$BACKUP"
  : > "$MANIFEST"
  log "backup: criado $BACKUP com manifesta.tsv."
  fora_do_git
}

registrar() {
  # acrescenta uma linha ao manifesta (tab como separador)
  printf '%s\t%s\t%s\n' "$1" "$2" "$3" >> "$MANIFEST"
}

aplicar() {
  if ! estado_repo; then
    log "ERRO: o repositório em $RAIZ ainda não tem apps/infra completo."
    log "      Faça git pull na main (ou o commit do PET-69) antes de aplicar."
    return 1
  fi
  criar_backup

  local mudou=0 link
  local antigos
  antigos=$(links_para "$RAIZ/$ANTIGO_CONF")
  if [ -n "$antigos" ]; then
    while IFS= read -r link; do
      ln -sfn "$RAIZ/$NOVO_CONF" "$link"
      registrar link "$link" "$RAIZ/$ANTIGO_CONF"
      log "nginx: $link -> $RAIZ/$NOVO_CONF"
      mudou=1
    done <<< "$antigos"
  else
    log "nginx: nada a reapontar."
  fi

  if [ -f "$RAIZ/$ANTIGO_ENV" ] && [ ! -e "$RAIZ/$NOVO_ENV" ]; then
    # cópia, sem ler nem mostrar o conteúdo; o original fica onde está
    umask 077
    cp -p "$RAIZ/$ANTIGO_ENV" "$RAIZ/$NOVO_ENV"
    umask 022
    registrar env-novo "$RAIZ/$NOVO_ENV" "criado pela virada"
    log ".env: copiado de $ANTIGO_ENV para $NOVO_ENV (conteúdo intacto)."
    mudou=1
  elif [ -e "$RAIZ/$NOVO_ENV" ]; then
    log ".env: já existe em $NOVO_ENV; não tocado."
  fi

  # sobras do caminho antigo no repositório: só relatório, nada é apagado
  if [ -d "$RAIZ/deploy" ]; then
    log "atenção: $RAIZ/deploy ainda existe (provavelmente .env não rastreado). Nada foi apagado."
  fi

  if [ "$mudou" -eq 1 ]; then
    log "virada aplicada. Reinicie o nginx do host (nginx -t antes) se os links foram reapontados."
  else
    log "virada: nada mudou (estado já estava correto)."
  fi
  return 0
}

reverter() {
  if [ ! -f "$MANIFEST" ]; then
    log "ERRO: sem backup em $BACKUP; nada a reverter."
    return 1
  fi
  local tipo destino valor
  # manifesta na ordem inversa (mais recente primeiro)
  while IFS=$'\t' read -r tipo destino valor; do
    [ -n "$tipo" ] || continue
    case "$tipo" in
      link)
        ln -sfn "$valor" "$destino"
        log "revertido: $destino -> $valor"
        ;;
      env-novo)
        if [ -e "$destino" ]; then
          rm "$destino"
          log "revertido: $destino removido (foi criado pela virada)."
        fi
        ;;
    esac
  done < <(tac "$MANIFEST")
  log "reversão feita. Se algum caminho antigo não existir mais no repositório, refaça o git checkout antes."
  return 0
}

modo="${1:---help}"
case "$modo" in
  --check)   checar ;;
  --aplicar) aplicar ;;
  --reverter) reverter ;;
  --help|-h) ajuda ;;
  *) log "Opção desconhecida: $modo"; ajuda; exit 2 ;;
esac