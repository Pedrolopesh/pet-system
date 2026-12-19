#!/usr/bin/env bash
# Higiene do repositório (PET-68): barra dado sensível versionado.
# Roda local (pnpm run hygiene / pnpm verify). Falha (exit 1) se achar algo.
#
# Duas famílias de regra:
#   1. Nomes de arquivo: .env (liberando .env.example e .env.production), chaves
#      (.pem, .p12, id_rsa, id_ed25519, credentials), dumps/backups (.sql, .sqlite,
#      .dump), exportações (.csv, .xlsx) e prints (screenshot/captura/print).
#   2. Conteúdo: CPF com dígito verificador válido (com ou sem máscara) e telefone
#      por extenso no formato (48) 99999-1111. Telefone de 11 dígitos sem máscara
#      NÃO é barrado (o repo tem números de teste legítimos nesse formato).
#
# Linhas com o marcador scan-allow são ignoradas, igual ao scripts/security-scan.sh.
# Este script e seus testes se auto-excluem (como security-scan.sh), porque carregam
# os próprios padrões de busca. pnpm-lock.yaml fica fora da varredura de conteúdo:
# é artefato gerado (hashes base64) e o gitleaks do CI cobre o histórico.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0

self_exclude='^scripts/(check-hygiene|check-hygiene\.test)\.sh$'
files=$(git ls-files | grep -v -E "$self_exclude")

if [ -z "$files" ]; then
  echo "OK: nada versionado para conferir."
  exit 0
fi

scan_files() {
  # ecoa "arquivo:linha:conteúdo" para o padrão dado; pulando linhas scan-allow
  # shellcheck disable=SC2086
  # -H força o nome do arquivo mesmo com um arquivo só (o parse abaixo é arquivo:linha:conteúdo)
  echo "$files" | grep -v -E '^pnpm-lock\.yaml$' | xargs grep -HnIE "$1" 2>/dev/null | grep -v "scan-allow" || true
}

echo "==> Arquivos com nome de dado sensível"
# Exceções de .sql: as migrations do Prisma e o initdb do Docker são SQL de
# infraestrutura versionado por desenho (não são dump nem backup de dado de cliente).
name_hits=$(echo "$files" | grep -iE '(^|/)\.env(\.[^/]*)?$|\.(pem|p12)$|id_rsa|id_ed25519|credentials|\.(sql|sqlite|dump|csv|xlsx)$|(^|/)(screenshots?|capturas?|prints?)(/|$)|(^|/)[^/]*(screenshot|captura|print)[^/]*\.(png|jpe?g|jpeg|gif|webp)$' | grep -v -E '\.env\.(example|production)$' | grep -v -E '^apps/api/prisma/migrations/[^/]+/migration\.sql$|^apps/infra/docker-initdb/[^/]+\.sql$')
if [ -n "$name_hits" ]; then
  echo "$name_hits"
  echo "   -> arquivo com nome de dado sensível versionado. Tire do versionamento (git rm --cached) ou use outro nome."
  fail=1
fi

echo "==> Telefone por extenso no conteúdo"
tel_hits=$(scan_files '\([0-9]{2}\)[[:space:]]*[0-9]{4,5}-[0-9]{4}')
if [ -n "$tel_hits" ]; then
  echo "$tel_hits"
  echo "   -> telefone por extenso (formato (48) 99999-1111). Se for dado falso de teste, marque a linha com scan-allow."
  fail=1
fi

echo "==> CPF com dígito verificador válido no conteúdo"

# Dígito verificador de CPF: soma com pesos 10..2 (9 primeiros) e 11..2 (10 primeiros).
cpf_valido() {
  local c="$1" i soma dv
  [[ "$c" =~ ^[0-9]{11}$ ]] || return 1
  [[ "$c" =~ ^([0-9])\1{10}$ ]] && return 1 # 111... e afins não são CPF
  soma=0
  for ((i = 0; i < 9; i++)); do soma=$((soma + (10 - i) * ${c:i:1})); done
  dv=$((soma % 11)); ((dv < 2)) && dv=0 || dv=$((11 - dv))
  ((dv == ${c:9:1})) || return 1
  soma=0
  for ((i = 0; i < 10; i++)); do soma=$((soma + (11 - i) * ${c:i:1})); done
  dv=$((soma % 11)); ((dv < 2)) && dv=0 || dv=$((11 - dv))
  ((dv == ${c:10:1})) || return 1
  return 0
}

# Percorre a linha encontrando candidatos a CPF: 11 dígitos com separadores opcionais
# ou 11 dígitos secos. Rejeita candidatos colados em sequência maior de dígitos
# (ex.: wa.me/55 + 11 dígitos) e valida cada candidato pelos dígitos verificadores.
tem_cpf_valido() {
  local line="$1" n=${#1} pos=0 cand resto dig
  local mask_re='^[0-9]{3}[.-][0-9]{3}[.-][0-9]{3}[.-]?[0-9]{2}'
  while ((pos < n)); do
    resto="${line:$pos}"
    if [[ "$resto" =~ $mask_re ]]; then
      cand="${BASH_REMATCH[0]}"
      resto="${line:$((pos + ${#cand}))}"
    elif [[ "$resto" =~ ^[0-9]{11} ]]; then
      cand="${resto:0:11}"
      resto="${line:$((pos + 11))}"
    else
      pos=$((pos + 1))
      continue
    fi
    # limites: sem dígito antes nem depois do candidato
    if ((pos > 0)) && [[ "${line:pos-1:1}" == [0-9] ]]; then pos=$((pos + 1)); continue; fi
    if [[ -n "$resto" && "$resto" == [0-9]* ]]; then pos=$((pos + 1)); continue; fi
    dig="${cand//[.-]/}"
    if cpf_valido "$dig"; then return 0; fi
    pos=$((pos + ${#cand}))
  done
  return 1
}

cpf_candidates=$(scan_files '[0-9]{3}[.-][0-9]{3}[.-][0-9]{3}|(^|[^0-9])[0-9]{11}')
if [ -n "$cpf_candidates" ]; then
  cpf_bad=""
  while IFS=: read -r _cfile _cln _content; do
    if tem_cpf_valido "$_content"; then
      cpf_bad="${cpf_bad}${_cfile}:${_cln}: CPF válido no conteúdo (use scan-allow se for dado falso)
"
    fi
  done <<< "$cpf_candidates"
  if [ -n "$cpf_bad" ]; then
    echo "$cpf_bad"
    fail=1
  fi
fi

if [ "$fail" -ne 0 ]; then
  echo "FALHOU: revise os itens acima antes de abrir o PR."
  exit 1
fi
echo "OK: nada de dado sensível versionado."