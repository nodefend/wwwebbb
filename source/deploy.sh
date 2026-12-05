#!/usr/bin/env bash
# Chạy trên VPS Ubuntu, trong thư mục source:  bash deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

die() { echo "LỖI: $*" >&2; exit 1; }
get() { grep -E "^$1=" .env.prod | tail -n 1 | cut -d= -f2- | tr -d '\r'; }

command -v docker >/dev/null || die "Chưa cài Docker: https://docs.docker.com/engine/install/ubuntu/"
docker compose version >/dev/null 2>&1 || die "Chưa có Docker Compose V2."
docker info >/dev/null 2>&1 || die "Không gọi được Docker. Thử: sudo bash deploy.sh"
command -v openssl >/dev/null || die "Chưa có openssl."

if [ ! -f .env.prod ]; then
  cp .env.prod.example .env.prod
  chmod 600 .env.prod
  for key in DB_PASSWORD MYSQL_ROOT_PASSWORD WS_SHARED_SECRET; do
    sed -i "s/^$key=.*/$key=$(openssl rand -hex 32)/" .env.prod
  done
  echo "Đã tạo .env.prod. Điền SITE_DOMAIN và phần SMTP (nano .env.prod), rồi chạy lại."
  exit 0
fi

for key in SITE_DOMAIN DB_PASSWORD MYSQL_ROOT_PASSWORD WS_SHARED_SECRET MAIL_FROM SMTP_HOST SMTP_USER SMTP_PASSWORD; do
  [ -n "$(get "$key")" ] || die "Thiếu $key trong .env.prod"
done
domain="$(get SITE_DOMAIN)"
case "$domain" in
  *://*|*/*|*' '*) die "SITE_DOMAIN chỉ được là tên miền, ví dụ notes.example.com" ;;
esac

chmod 644 Caddyfile apache-https.conf
prod=(docker compose -p nep-notes --env-file .env.prod -f compose.yaml -f compose.prod.yaml)

"${prod[@]}" config -q
"${prod[@]}" up -d --build --wait
"${prod[@]}" ps
"${prod[@]}" exec -T --user www-data app php tests/check.php

echo "--- Gửi email thử tới MAIL_FROM"
"${prod[@]}" exec -T --user www-data app php tests/mail-test.php || echo "CẢNH BÁO: email chưa gửi được, kiểm tra phần SMTP."

echo "--- Chờ chứng chỉ HTTPS"
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null --max-time 10 "https://$domain/login.php"; then
    echo "XONG: https://$domain/  (hãy mở thử bằng 4G)"
    exit 0
  fi
  sleep 5
done
"${prod[@]}" logs --tail 40 caddy
die "Chưa mở được https://$domain/. Kiểm tra DNS và cổng 80, 443."
