#!/usr/bin/env bash
# Testes do scripts/check-hygiene.sh (PET-68): cada caso monta um repositório git
# temporário, versiona um arquivo e espera o código de saída do check.
# Roda no CI (job hygiene) e local com `pnpm run test:hygiene`.
set -u
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$SCRIPT_DIR/check-hygiene.sh"
fails=0
repo=""

passa() { echo "ok - $1"; }
falha() { echo "FALHOU - $1"; fails=$((fails + 1)); }

limpa() { [ -n "$repo" ] && rm -rf "$repo"; repo=""; }

novo_repo() {
  limpa
  repo=$(mktemp -d)
  git -C "$repo" init -q 2>/dev/null || git -C "$repo" init -q
  git -C "$repo" config user.email teste@teste
  git -C "$repo" config user.name teste
}

versiona() { # $1 = caminho do arquivo; conteúdo pelo stdin
  mkdir -p "$repo/$(dirname "$1")"
  cat > "$repo/$1"
  git -C "$repo" add -A
}

espera_ok() { # o check DEVE passar
  local saida
  saida=$(cd "$repo" && bash "$SCRIPT" 2>&1)
  if [ $? -eq 0 ]; then passa "$1"; else falha "$1 (deveria passar; saiu: $saida)"; fi
}

espera_barra() { # o check DEVE reprovar
  local saida
  saida=$(cd "$repo" && bash "$SCRIPT" 2>&1)
  if [ $? -ne 0 ]; then passa "$1"; else falha "$1 (deveria barrar; passou)"; fi
}

# Gera um CPF completo (11 dígitos) com dígitos verificadores corretos a partir de 9 dígitos.
cpf_com_dv() {
  local base=$1 s=0 i dv
  for ((i = 0; i < 9; i++)); do s=$((s + (10 - i) * ${base:i:1})); done
  dv=$((s % 11)); ((dv < 2)) && dv=0 || dv=$((11 - dv))
  base="$base$dv"
  s=0
  for ((i = 0; i < 10; i++)); do s=$((s + (11 - i) * ${base:i:1})); done
  dv=$((s % 11)); ((dv < 2)) && dv=0 || dv=$((11 - dv))
  echo "$base$dv"
}

CPF_VALIDO=$(cpf_com_dv 123456789)            # com DVs corretos
CPF_MASCARA="${CPF_VALIDO:0:3}.${CPF_VALIDO:3:3}.${CPF_VALIDO:6:3}-${CPF_VALIDO:9:2}"
CPF_INVALIDO="${CPF_VALIDO:0:10}$( [ "${CPF_VALIDO:10:1}" = 0 ] && echo 1 || echo 0 )" # troca o último DV

echo "== check-hygiene: casos de aceite =="

novo_repo
versiona src/app.ts <<'EOF'
export const app = 'loja de teste';
EOF
versiona .env.example <<'EOF'
DATABASE_URL=postgres://local:local@127.0.0.1:5432/db
EOF
espera_ok "repo limpo passa (código 0)"

novo_repo
versiona fake.sql <<EOF
INSERT INTO clients (name, cpf, phone) VALUES ('Fulano', '$CPF_MASCARA', '(48) 99999-1111');
EOF
espera_barra "fake.sql com CPF válido e telefone por extenso é barrado"

novo_repo
versiona dados.ts <<EOF
export const cpf = '$CPF_VALIDO';
EOF
espera_barra "CPF válido sem máscara é barrado"

novo_repo
versiona dados.ts <<EOF
export const cpf = '$CPF_INVALIDO';
EOF
espera_ok "CPF com dígito verificador errado passa"

novo_repo
versiona test.ts <<'EOF'
const phone = '48999990000'; // telefone de 11 dígitos sem máscara (caso legítimo do repo)
const wa = 'wa.me/5548999990000';
EOF
espera_ok "telefone de 11 dígitos sem máscara não é barrado"

novo_repo
versiona test.ts <<EOF
const cpf = '$CPF_VALIDO'; // scan-allow: dado falso de teste
const tel = '(48) 99999-1111'; // scan-allow: dado falso de teste
EOF
espera_ok "linha marcada com scan-allow passa"

novo_repo
versiona .env <<'EOF'
DATABASE_URL=postgres://user:senha@host:5432/db
EOF
espera_barra "arquivo .env versionado é barrado"

novo_repo
versiona .env.production <<'EOF'
# exemplo público, valores falsos
DATABASE_URL=postgres://fake:fake@localhost/db
EOF
espera_ok ".env.production passa (permitido)"

novo_repo
versiona backup.dump <<'EOF'
dump descartável
EOF
espera_barra "dump .dump versionado é barrado"

novo_repo
versiona export/clientes.csv <<'EOF'
id,nome
EOF
espera_barra "exportação .csv é barrada"

novo_repo
versiona planilha.xlsx <<'EOF'
x
EOF
espera_barra "exportação .xlsx é barrada"

novo_repo
versiona keys/chave.pem <<'EOF'
-----BEGIN
EOF
espera_barra "chave .pem é barrada"

novo_repo
versiona .ssh/id_rsa <<'EOF'
chave
EOF
espera_barra "id_rsa é barrado"

novo_repo
versiona docs/screenshots/tela.png <<'EOF'
print
EOF
espera_barra "print em screenshots/ é barrado"

novo_repo
versiona docs/logo.png <<'EOF'
imagem do produto
EOF
espera_ok "imagem comum do produto passa"

novo_repo
versiona apps/api/prisma/migrations/20260101000000_init/migration.sql <<'EOF'
CREATE TABLE "lojas" ("id" SERIAL PRIMARY KEY);
EOF
versiona docker/initdb/01-test-db.sql <<'EOF'
CREATE DATABASE IF NOT EXISTS teste;
EOF
espera_ok "SQL de migration do Prisma e initdb passam (exceção de infraestrutura)"

novo_repo
versiona apps/api/prisma/migrations/20260101000000_init/migration.sql <<EOF
INSERT INTO clients VALUES ('$CPF_MASCARA');
EOF
espera_barra "conteúdo sensível dentro de migration também é barrado"

limpa
echo
if [ "$fails" -ne 0 ]; then
  echo "FALHOU: $fails caso(s) de teste do check-hygiene."
  exit 1
fi
echo "OK: todos os casos do check-hygiene passaram."