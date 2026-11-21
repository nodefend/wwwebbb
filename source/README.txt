NẾP NOTES | WEB NOTE MANAGEMENT
================================

Giới thiệu
Ứng dụng ghi chú bằng PHP, JavaScript và MySQL, có đăng ký/đăng nhập, xác minh tài khoản, khôi phục mật khẩu, ghi chú, nhãn, khóa, chia sẻ, giao diện responsive và các mô-đun realtime/offline.

CHẠY THỬ NHANH TRÊN WINDOWS / XAMPP
1. Mở XAMPP và bật MySQL. Bật Apache nếu cần phpMyAdmin.
2. Nếu đây là lần đầu, mở http://localhost/phpmyadmin/ và import database/schema.sql vào MySQL. Nếu đã có nep_notes thì đừng xóa hoặc import lại dữ liệu.
3. Chạy source/START_LOCAL.bat hoặc mở terminal trong source và nhập:
   C:\xampp\php\php.exe -S localhost:8000 -t public
4. Truy cập http://localhost:8000/register.php để đăng ký hoặc /login.php để đăng nhập.
5. START_LOCAL.bat tạo .env từ .env.example nếu chưa có. Nếu chạy PHP thủ công, tự sao chép .env.example thành .env và kiểm tra APP_URL. Với APP_ENV=local và MAIL_DRIVER=log, website có nút Open test inbox để bạn kiểm thử xác minh ngay trên trình duyệt.
6. Trong All notes, bấm Open test inbox rồi Verify account. Nút Resend email tạo thư thử mới khi cần. Trang thử nghiệm này không có trong bản sử dụng thật.

CHẠY BẰNG DOCKER COMPOSE V2
1. Trong thư mục source, sao chép .env.compose.example thành .env nếu chưa có.
   Nếu trước đó dùng XAMPP, giữ cấu hình cũ và dùng thêm một file môi trường
   riêng cho Compose với lệnh docker compose --env-file <file> ở các bước sau.
2. Điền WS_SHARED_SECRET bằng một chuỗi ngẫu nhiên, ví dụ tạo bằng
   openssl rand -hex 32. Với bản chạy mới, giữ cổng 8080 và 3001 hoặc chỉnh đồng
   thời APP_PORT, WS_PORT, APP_URL và WS_PUBLIC_URL trong file môi trường.
3. Chạy docker compose up -d --build --wait. MySQL tạo schema tự động với volume mới.
4. Chạy docker compose exec -T --user www-data app php tests/check.php và kiểm tra
   Database: OK, pdo_mysql: OK, Storage writable: YES. Mở APP_URL để dùng ứng dụng.
5. Hộp thư log yêu cầu HTTP từ loopback bên trong container PHP. Để giảng
   viên kiểm thử email qua trình duyệt trên host, hãy cấu hình SMTP bằng các biến
   trong .env. Khi deploy HTTPS, đặt APP_ENV=production, MAIL_DRIVER=smtp,
   APP_URL theo domain công khai và WS_PUBLIC_URL theo endpoint wss:// mà proxy
   hỗ trợ Upgrade. Cấu hình reverse proxy đến các cổng loopback của Compose.
6. Với database đã tạo trước đây, chạy database/migrations/001-pin-precision.sql
   một lần trên database nep_notes để ghi thời điểm ghim đến phần lẻ giây.
   Giữ volume và mật khẩu MySQL tương ứng với cấu hình ban đầu.
7. Dùng docker compose stop khi cần dừng. Khi môi trường build có proxy TLS riêng,
   dùng Compose override khai báo realtime.build.secrets chứa npm_ca, với
   secrets.npm_ca.file trỏ tới tệp CA PEM tin cậy của môi trường build.

CÁCH KHÁCH HÀNG SỬ DỤNG WEBSITE THẬT
1. Mở URL website công khai; đăng ký bằng email, tên hiển thị và mật khẩu.
2. Được tự đăng nhập; có thể sử dụng ghi chú ngay cả trước khi xác minh.
3. Mở hộp thư cá nhân, nhấn nút Verify email trong thư Nếp Notes.
4. Quay lại website; cảnh báo chưa xác minh tự biến mất khi tải lại.
5. Không nhận được email? Bấm Resend email ngay trên thanh cảnh báo. Không phải tạo tài khoản gửi thư, không phải dùng VS Code.
6. Quên mật khẩu? Bấm Forgot password, nhận thư khôi phục và đăng nhập lại sau khi đặt mật khẩu mới.

EMAIL THẬT - NGƯỜI QUẢN TRỊ THIẾT LẬP MỘT LẦN
- Không thể gửi email thật từ máy người dùng bằng một file ZIP hoàn toàn không cấu hình. Website cần máy chủ gửi thư hợp lệ, do người triển khai chuẩn bị một lần. Người dùng bình thường KHÔNG cần thiết lập dịch vụ email.
- Nếp Notes hỗ trợ SMTP chuẩn, không phụ thuộc một thương hiệu cụ thể. Có thể dùng SMTP của hosting, SMTP2GO hoặc bất kỳ dịch vụ SMTP phù hợp.
- Nếu dùng SMTP2GO: đăng ký tại https://www.smtp2go.com/, xác minh sender trong Sending > Verified Senders, tạo tài khoản gửi tại Sending > SMTP Users, lấy SMTP username/password. Đây là công việc quản trị một lần, không phải bước đăng ký của từng khách hàng. Một số địa chỉ hoặc domain có thể không đủ điều kiện xác minh người gửi.
- Trong source/.env, đặt APP_ENV=production, MAIL_DRIVER=smtp, APP_URL=https://ten-mien-that, MAIL_FROM=dia-chi-da-xac-minh, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_ENCRYPTION theo dịch vụ gửi thư. Mẫu: .env.smtp.example.
- Dùng SMTP2GO với SMTP_HOST=mail.smtp2go.com, SMTP_PORT=587, SMTP_ENCRYPTION=tls. Với nhà cung cấp khác, lấy cấu hình tương ứng từ trang hướng dẫn của họ.
- Không nhập mật khẩu thật vào file .env.example, không đưa .env vào ZIP nộp, không chụp màn hình chứa mật khẩu.
- APP_URL phải là địa chỉ website thật khi dùng qua internet. Link localhost không hoạt động trên máy người khác.
- Sau khi SMTP được thiết lập, khách có thể đăng ký bằng các email hợp lệ và tự nhận thư xác minh. Việc email được chuyển đến Inbox vẫn tùy thuộc chính sách chống spam và trạng thái dịch vụ.

QUAN TRỌNG KHI NỘP ĐỒ ÁN
- SMTP test inbox chỉ dùng kiểm thử local; để chứng minh gửi email đúng đề phải bật SMTP thật và nhận được thư trong một hộp thư thực tế.
- Bản code cần triển khai lên hosting có HTTPS và MySQL nếu muốn cho người dùng bên ngoài truy cập; localhost chỉ có tác dụng trên máy chạy server.
- Đây là source tích hợp; cần chạy kiểm thử thực tế chức năng gửi email, các tác vụ ghi chú, chia sẻ, WebSocket và offline trước khi coi là bản nộp hoàn chỉnh.
- Các token kích hoạt/khôi phục mật khẩu có thời hạn, được lưu dưới dạng hash. Resend email giới hạn theo phiên, link đã dùng không có hiệu lực lần hai.

THƯ MỤC
public/       Trang web, API và giao diện
app/          Logic PHP, gửi email
storage/      File test email và ảnh (để ngoài public)
database/     Cấu trúc MySQL
websocket/    Server realtime
preview/      Ảnh giao diện mẫu nằm ngoài source

HỖ TRỢ
- Database refused: bật MySQL, kiểm tra DB_PORT trong .env.
- Port 8000 đã dùng: đóng server PHP cũ trước khi chạy lại.
- Resend chưa gửi: kiểm tra tài khoản người gửi đã được xác minh, SMTP_HOST, SMTP_USER, SMTP_PASSWORD; kiểm tra log của dịch vụ.
- Không thấy Test inbox: chỉ xuất hiện trên localhost khi APP_ENV=local và MAIL_DRIVER=log.
