#!/usr/bin/env bash
# Sao lưu database và tệp tải lên vào ~/nep-notes-backups
set -euo pipefail
cd "$(dirname "$0")"
umask 077
out="$HOME/nep-notes-backups"
mkdir -p "$out"
stamp="$(date +%Y%m%d-%H%M%S)"
prod=(docker compose -p nep-notes --env-file .env.prod -f compose.yaml -f compose.prod.yaml)
"${prod[@]}" exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --no-tablespaces nep_notes' > "$out/db-$stamp.sql"
"${prod[@]}" exec -T app tar -C /var/www/html -czf - storage > "$out/files-$stamp.tar.gz"
echo "Đã lưu vào $out (stamp $stamp)"
