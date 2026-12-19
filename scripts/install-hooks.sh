#!/usr/bin/env bash
# Instala os hooks do husky (.husky/) a partir de scripts/husky/, chamada pelo
# script prepare no fim de todo `pnpm install`. O corpo do hook fica versionado
# em scripts/husky/ para revisão no PR; o .husky/ é gerado (como o próprio husky).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

for hook in scripts/husky/*; do
  [ -f "$hook" ] || continue
  name=$(basename "$hook")
  cp "$hook" ".husky/$name"
  chmod +x ".husky/$name"
  echo "hook instalado: .husky/$name"
done