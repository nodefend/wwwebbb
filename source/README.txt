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
   tài khoản thử để kiểm tra chia sẻ và tạo dữ liệu minh họa. Xem phần
   bên dưới để chọn cách kiểm thử xác minh email và đặt lại mật khẩu.
   URL kiểm tra WebSocket cục bộ mặc định là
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

KIỂM THỬ EMAIL TRÊN DOCKER
-------------------------
Docker Compose đã chạy PHP và MySQL. Trên máy chấm, mở giao diện tại
http://localhost:8080/ hoặc APP_URL đã cấu hình. Hai chế độ dưới đây dùng
cùng tên dự án Compose, cổng và volume dữ liệu. Lệnh chạy sau chọn chế độ
email hiện tại.

A. Hộp thư thử local, không cần tài khoản Gmail

1. Từ thư mục source, kiểm tra .env.review có APP_ENV=local,
   MAIL_DRIVER=log và chạy:

   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml up -d --wait
   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml exec -T app php tests/check.php

   Kết quả mong đợi — Database: OK, Storage writable: YES, Mail driver: log.
   Các mục SMTP có thể hiện NO. Hộp thư thử chỉ nhận yêu cầu từ loopback
   bên trong container PHP. Nếu đăng ký từ trình duyệt qua cổng Docker,
   có thể tạo được tài khoản nhưng thư xác minh thử không được ghi.

2. Mở shell trong container PHP:

   docker compose -p nep-notes-503073 --env-file .env.review -f compose.yaml -f ../setup/compose.schema.yaml exec --user www-data app sh

   Kết quả mong đợi — dấu nhắc trong container (thường là $). Dán các lệnh
   shell dưới đây vào đó để đăng ký tài khoản thử và đọc thư của phiên đó.
   Cookie được lưu riêng cho phép thử. Dùng địa chỉ .test cho chế độ local.

   cookie=$(mktemp)
   email="test-local-$(date +%s)@example.test"
   csrf=$(curl -fsS -c "$cookie" http://127.0.0.1/register.php | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -n 1)
   curl -fsS -b "$cookie" -c "$cookie" -o /dev/null -w 'Dang ky HTTP %{http_code}\n' \
     --data-urlencode "csrf=$csrf" --data-urlencode "email=$email" \
     --data-urlencode 'name=Test Local' --data-urlencode 'password=TestLocal503073!' \
     --data-urlencode 'confirm_password=TestLocal503073!' http://127.0.0.1/register.php
   printf 'Email thu: %s\n' "$email"
   curl -fsS -b "$cookie" http://127.0.0.1/dev-inbox.php | grep -oE '/verify-email\.php\?token=[a-f0-9]{64}' | head -n 1

   Kết quả mong đợi — HTTP 302, một địa chỉ .test và một đường dẫn bắt đầu
   bằng /verify-email.php?token=. Ghép APP_URL vào trước đường dẫn rồi mở
   bằng trình duyệt trên máy chấm. Với cổng mặc định, thêm
   http://localhost:8080 vào trước. Website hiện “Email verified
   successfully”. Đăng nhập bằng địa chỉ vừa in và TestLocal503073! nếu
   được yêu cầu. Trang ghi chú sẽ hết cảnh báo “Email not verified”.

3. Để thử quên mật khẩu, vẫn trong shell trên, tạo một phiên riêng để gửi
   yêu cầu và đọc thư đặt lại:

   reset_cookie=$(mktemp)
   csrf=$(curl -fsS -c "$reset_cookie" http://127.0.0.1/forgot-password.php | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -n 1)
   curl -fsS -b "$reset_cookie" -c "$reset_cookie" -o /dev/null -w 'Quen mat khau HTTP %{http_code}\n' \
     --data-urlencode "csrf=$csrf" --data-urlencode "email=$email" http://127.0.0.1/forgot-password.php
   curl -fsS -b "$reset_cookie" http://127.0.0.1/dev-inbox.php | grep -oE '/reset-password\.php\?token=[a-f0-9]{64}' | head -n 1

   Kết quả mong đợi — HTTP 200 và đường dẫn /reset-password.php?token=.
   Ghép APP_URL vào trước đường dẫn, mở trong cửa sổ ẩn danh và đặt mật
   khẩu mới. Website đưa về trang đăng nhập. Mật khẩu mới đăng nhập được.
   Kết thúc phép thử bằng rm -f "$cookie" "$reset_cookie", rồi gõ exit để
   quay về PowerShell. Mỗi link chỉ dùng một lần.

B. Xác minh bằng email thật qua Gmail SMTP

1. Từ thư mục source, sao chép .env.review thành .env.smtp-review. Trong
   PowerShell có thể dùng Copy-Item .env.review .env.smtp-review. Nếu file
   đã tồn tại thì mở file sẵn có. Giữ các thiết lập MySQL, cổng và
   WS_SHARED_SECRET từ cấu hình đang chạy. Sửa các dòng email sau:

   MAIL_DRIVER=smtp
   MAIL_FROM=sender@example.com
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=sender@example.com
   SMTP_PASSWORD=
   SMTP_ENCRYPTION=tls

   Thay sender@example.com bằng cùng một Gmail dùng để gửi ở cả hai dòng.
   Điền mật khẩu ứng dụng của Gmail đó vào SMTP_PASSWORD, bỏ dấu cách
   phân nhóm. Gmail yêu cầu bật Xác minh 2 bước để tạo mật khẩu ứng dụng.
   Giữ .env.review, .env.smtp-review và mật khẩu thật trên máy chấm.

2. Từ source, chạy bản SMTP và kiểm tra:

   docker compose -p nep-notes-503073 --env-file .env.smtp-review -f compose.yaml -f ../setup/compose.schema.yaml up -d --wait
   docker compose -p nep-notes-503073 --env-file .env.smtp-review -f compose.yaml -f ../setup/compose.schema.yaml exec -T app php tests/check.php

   Kết quả mong đợi — Mail driver: smtp; SMTP host set, SMTP sender set và
   SMTP password set đều YES. Database tiếp tục dùng volume hiện có.

3. Mở APP_URL trong trình duyệt. Đăng ký bằng địa chỉ nhận thư thật hoặc
   bấm Resend email trên tài khoản chưa xác minh. Kiểm tra cả Inbox và Spam.
   Mở thư Verify your email, bấm link và tải lại trang ghi chú nếu cần.
   Sau đó đăng xuất, dùng Forgot password? và mở thư Reset your password.

   Để thử email chia sẻ, chia sẻ ghi chú với một tài khoản khác đã đăng ký.
   Người nhận nhận thư “A note was shared with you - Nep Notes” kèm liên kết
   Shared notes. Khi SMTP báo lỗi, quyền chia sẻ và thông báo trong ứng dụng
   vẫn được lưu. Giao diện báo những email không gửi được.

   Kết quả mong đợi — cảnh báo xác minh biến mất sau khi mở link kích hoạt.
   Đặt lại mật khẩu xong, website yêu cầu tự đăng nhập bằng mật khẩu mới.
   APP_URL mặc định localhost chỉ mở được trên máy đang chạy Docker.
   Khi thử nhận link từ thiết bị khác, dùng APP_URL mà thiết bị đó truy cập
   được. Nếu gửi thất bại, kiểm tra log app ngay sau khi bấm gửi:

   docker compose -p nep-notes-503073 --env-file .env.smtp-review -f compose.yaml -f ../setup/compose.schema.yaml logs --since 5m --tail 60 app

Quay về hộp thư thử bằng lệnh up ở mục A. Gói bắt đầu với database trống
và chỉ chứa cấu hình mẫu. Giữ link có token và mật khẩu ngoài bản nộp.

HOÀN THIỆN TRƯỚC KHI NỘP
-----------------------
Đặt tên thư mục và ZIP theo id1_fullname1_id2_fullname2. Dùng mẫu Rubrik.docx
giảng viên phát để tự đánh giá 28 mục. Thêm demo.mp4 tối thiểu 1080p với mọi
thành viên, demo theo thứ tự rubric, cùng tài khoản chấm và dữ liệu mẫu phù
hợp môi trường chấm. Chỉ nộp qua e-learning. Bản duyệt Compose này không
chứng minh điểm triển khai công khai HTTPS của ID 28.
