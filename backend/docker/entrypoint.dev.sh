#!/bin/sh
# Entrypoint de desenvolvimento da API: gera o Prisma Client, aplica migrations,
# roda a seed idempotente e então executa o comando recebido (padrão: start:dev).
# Defina DB_SETUP=false para pular migrations/seed (ex.: rodar testes sem banco).
set -eu

echo "[entrypoint] Gerando Prisma Client..."
npx prisma generate

if [ "${DB_SETUP:-true}" = "true" ]; then
  echo "[entrypoint] Aplicando migrations..."
  npx prisma migrate deploy

  echo "[entrypoint] Executando seed idempotente..."
  npm run prisma:seed
fi

exec "$@"
