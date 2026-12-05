# Đưa Nếp Notes lên mạng (VPS Ubuntu + Docker Compose)

## Cần có
1. VPS Ubuntu có IP công khai (ví dụ máy ảo Azure for Students), nên từ 2 GB RAM.
2. Tên miền (hoặc DNS name label của Azure) trỏ về IP đó.
3. Mở cổng TCP 80 và 443. Cổng 22 để SSH.
4. Docker Engine và Compose V2: https://docs.docker.com/engine/install/ubuntu/
5. Tài khoản SMTP (Gmail + mật khẩu ứng dụng, hoặc Brevo).

## Chạy
    cd source
    sudo bash deploy.sh      # lần 1: tạo .env.prod
    sudo nano .env.prod      # điền SITE_DOMAIN và SMTP
    sudo bash deploy.sh      # lần 2: build, chạy, kiểm tra

## Cập nhật code
    git pull && sudo bash deploy.sh

## Sao lưu
    sudo bash backup.sh

## Lưu ý
- Không đưa .env.prod lên Git hoặc vào file nộp bài.
- Không chạy `docker compose down -v` (xóa toàn bộ dữ liệu).
- Database tạo từ trước bản này: chạy database/migrations/002-note-password-attempts.sql.
