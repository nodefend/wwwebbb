NẾP NOTES — BẢN DUYỆT 503073
============================
PHP 8.3, MySQL 8, Node 22 WebSocket, Service Worker, IndexedDB.
Nền đối chiếu GitHub main: da05ad4e27dcbdce5698f601127402d4f5b572b7.

CHẠY BẰNG DOCKER COMPOSE V2
--------------------------
1. Mở terminal trong thư mục source.
2. Sao chép .env.compose.example thành .env.review (cp trên macOS/Linux,
   Copy-Item trên PowerShell). Điền WS_SHARED_SECRET bằng chuỗi ngẫu nhiên
   riêng cho máy thử, có thể dùng openssl rand -hex 32. Giá trị database
   trong tệp mẫu chỉ dành cho local. Không đưa .env.review vào bài nộp.
   Cổng mặc định 8080 và 3001. Nếu cổng bận, chỉnh đồng thời APP_PORT,
   APP_URL, WS_PORT và WS_PUBLIC_URL. Giữ APP_ENV=local và MAIL_DRIVER=log.
3. Chạy các lệnh sau từ source:

   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml up -d --build --wait

   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml exec -T --user www-data app php tests/check.php

4. Mở APP_URL đã cấu hình, mặc định http://localhost:8080/. Đăng ký hai
   tài khoản thử bằng địa chỉ example.test để kiểm tra chia sẻ và tạo
   dữ liệu minh họa. URL kiểm tra WebSocket cục bộ mặc định là
   http://localhost:3001/health. Không cần Composer hay npm cài trên host.
5. Để dừng, dùng cùng lệnh Compose ở bước 3 và thay 'up -d --build --wait'
   bằng 'stop'. MySQL và tệp tải lên nằm trong volume của dự án Compose.

VÌ SAO CÓ TỆP TRONG SETUP
------------------------
File SQL upstream có văn bản đường dẫn chen giữa hai khối SQL.
setup/schema.sql chứa schema đầy đủ, gồm kiểu DATETIME(6) cho pinned_at
và bảng đếm số lần thử mật khẩu ghi chú. Override dùng file này khi
khởi tạo MySQL trên volume mới.

Với volume MySQL đã có, chạy migration sau từ thư mục source trước khi
chạy phiên bản mới của app. Migration giữ nguyên ghi chú và mật khẩu.

   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"' < database/migrations/002-note-password-attempts.sql

Nếu chạy MySQL ngoài Docker, nhập cùng file migration vào database ứng dụng.
Mở khóa, đổi và tắt khóa dùng chung bộ đếm theo tài khoản và ghi chú. Nếu
sai 5 lần trong 15 phút, tài khoản phải chờ 15 phút kể từ lần sai thứ năm.

Nếu máy build dùng proxy TLS của tổ chức, đặt biến NEP_NOTES_PROXY_CA
thành đường dẫn tới chứng chỉ CA PEM tin cậy và thêm
'-f ../setup/compose.proxy.yaml' trước 'up' trong lệnh trên. Tệp này
dùng tính năng BuildKit secret của Dockerfile để xác thực TLS khi npm ci.
Máy không dùng proxy TLS không cần tệp override này.

EMAIL VÀ DỮ LIỆU CHẤM
---------------------
Ứng dụng dùng hộp thư log chỉ cho HTTP loopback bên trong container PHP.
Các request từ trình duyệt host qua Docker port mapping thường không đáp
ứng điều kiện này. Muốn demo email thật, dùng cấu hình SMTP riêng dựa vào
source/.env.smtp.example và APP_URL phù hợp; điền thông tin bí mật ngoài ZIP.
Gói này bắt đầu với database trống, không chứa credential hay tài khoản thật.

HOÀN THIỆN TRƯỚC KHI NỘP
-----------------------
Đặt tên thư mục và ZIP theo id1_fullname1_id2_fullname2. Dùng mẫu Rubrik.docx
giảng viên phát để tự đánh giá 28 mục. Thêm demo.mp4 tối thiểu 1080p với mọi
thành viên, demo theo thứ tự rubric, cùng tài khoản chấm và dữ liệu mẫu phù
hợp môi trường chấm. Chỉ nộp qua e-learning. Bản duyệt Compose này không
chứng minh điểm triển khai công khai HTTPS của ID 28.
