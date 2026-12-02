#!/usr/bin/env bash
# Executado NO SERVIDOR (via SSH) pelo workflow supabase-deploy.
# Aplica, em ordem, os arquivos .sql de $MIGRATIONS_DIR que ainda não foram
# registrados em effectus.applied_migrations. Cada arquivo roda numa transação:
# se falhar, nada daquele arquivo é aplicado e o workflow para.
set -euo pipefail

: "${DB_CONTAINER:?DB_CONTAINER não definido}"
: "${MIGRATIONS_DIR:?MIGRATIONS_DIR não definido}"

run_sql() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"
}

run_sql -c "create schema if not exists effectus;
create table if not exists effectus.applied_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);"

shopt -s nullglob
files=("$MIGRATIONS_DIR"/*.sql)
if [ ${#files[@]} -eq 0 ]; then
  echo "Nenhuma migration encontrada."
  exit 0
fi

for file in $(printf '%s\n' "${files[@]}" | sort); do
  name=$(basename "$file")
  if [[ ! "$name" =~ ^[0-9A-Za-z_.-]+$ ]]; then
    echo "Nome de arquivo inválido: $name" >&2
    exit 1
  fi
  applied=$(run_sql -tA -c "select 1 from effectus.applied_migrations where name = '$name'")
  if [ "$applied" = "1" ]; then
    echo "= já aplicada: $name"
    continue
  fi
  echo "+ aplicando: $name"
  {
    echo "begin;"
    cat "$file"
    echo ";"
    echo "insert into effectus.applied_migrations (name) values ('$name');"
    echo "commit;"
  } | run_sql
done

echo "Migrations em dia."
