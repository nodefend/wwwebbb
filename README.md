# Nếp Notes — Hướng dẫn chạy và chấm bài

Môn 503073 · Nếp Notes là ứng dụng ghi chú cá nhân và cộng tác. Bản nộp chạy bằng Docker Compose trên máy chấm với PHP 8.3, MySQL 8 và dịch vụ WebSocket Node.js 22.

## 1. Chuẩn bị

- Cài và mở **Docker Desktop** trên Windows hoặc macOS. Trên Linux, dùng **Docker Engine** kèm **Docker Compose V2**. Kiểm tra bằng `docker version` và `docker compose version`.
- Kết nối Internet trong lần build đầu để tải image và thư viện. Docker build cài các thành phần cần thiết.
- Giải nén ZIP. Mở PowerShell hoặc terminal ở thư mục gốc có `README.txt` và `source/`. Chạy toàn bộ lệnh Docker bên dưới **từ thư mục `source/`**.

## 2. Tạo cấu hình local

**Windows PowerShell**

```powershell
cd source
if (-not (Test-Path .env.review)) {
    $nepWsSecret = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    (Get-Content .env.compose.example) -replace '^WS_SHARED_SECRET=.*$', "WS_SHARED_SECRET=$nepWsSecret" |
        Set-Content -Encoding ascii .env.review
}
```

**macOS / Linux**

```bash
cd source
if [ ! -f .env.review ]; then
  nep_ws_secret=$(openssl rand -hex 32)
  sed "s/^WS_SHARED_SECRET=.*/WS_SHARED_SECRET=$nep_ws_secret/" .env.compose.example > .env.review
fi
```

Giữ `APP_ENV=local` và `MAIL_DRIVER=log` để chấm trên máy. File `.env.review` được tạo riêng trên từng máy. Các giá trị trong file mẫu dành cho Docker local.

## 3. Build, chạy và nạp dữ liệu chấm

Dùng cùng khối lệnh trên PowerShell, macOS và Linux.

```text
docker compose -p nep-notes-cham --env-file .env.review up -d --build --wait
docker compose -p nep-notes-cham --env-file .env.review ps
docker compose -p nep-notes-cham --env-file .env.review exec -T --user www-data app php tests/check.php
docker compose -p nep-notes-cham --env-file .env.review exec -T --user www-data app php tests/seed-demo.php
```

- MySQL tự nạp `source/database/schema.sql` khi khởi tạo volume mới. Đợi ba dịch vụ `app`, `db` và `realtime` chạy. Kiểm tra thấy **Database: OK** và **Storage writable: YES**. Các dòng SMTP có thể hiện **NO** trong chế độ log.
- Chạy lệnh tạo dữ liệu demo **một lần trên cơ sở dữ liệu mới, trước khi tự đăng ký**. Kết quả mong đợi là 3 tài khoản, 4 ghi chú, 2 nhãn và 2 quyền chia sẻ. Nếu đã tạo bộ dữ liệu demo ở lần chạy trước, dùng lại bộ đó. Script từ chối ghi vào cơ sở dữ liệu đã có tài khoản.
- **Đăng nhập tại** [http://localhost:8080/login.php](http://localhost:8080/login.php). **Kiểm tra WebSocket tại** [http://localhost:3001/health](http://localhost:3001/health).
- Bản chấm dùng Docker Compose và URL local. Thầy cô đăng nhập bằng tài khoản ứng dụng bên dưới. Mục đăng nhập máy chủ qua SSH không áp dụng cho bản này.

## 4. Tài khoản và dữ liệu chấm

**Mật khẩu đăng nhập chung** · `NepDemo503073!`

- **`chu-notes@example.test`** · Chủ ghi chú. Có ghi chú ghim, ghi chú khóa, ghi chú ngoại tuyến và ghi chú dành để thử xóa.
- **`cong-tac@example.test`** · Có quyền **Can edit** đối với ghi chú **Kế hoạch nhóm**.
- **`chi-xem@example.test`** · Có quyền **View only** đối với ghi chú **Kế hoạch nhóm**.

Trong tài khoản chủ ghi chú, thẻ **Locked note** khi mở đúng mật khẩu sẽ hiện tiêu đề **Góc riêng**.

**Mật khẩu ghi chú Góc riêng** · `KhoaGhiChu503073!`

Đây là dữ liệu giả lập dành cho máy chấm. Bộ tài khoản demo đã xác minh. Để chấm đăng ký và kích hoạt, hãy tạo một tài khoản thử riêng theo mục 6.

## 5. Các luồng kiểm tra nhanh

- **Ghi chú và nhãn** · Đăng nhập bằng tài khoản chủ. Chuyển Grid/List, tìm **Kế hoạch nhóm**, lọc nhãn **Dự án**. Tạo ghi chú mới, nhập nội dung, đính kèm ảnh, tải lại sau khi báo **All changes saved**. Dùng **Ghi chú thử xóa** cho hộp thoại xác nhận.
- **Hồ sơ và tùy chọn** · Vào **My profile** để đổi tên và ảnh. Vào **Settings** để đổi Light/Dark, cỡ chữ và màu ghi chú mới.
- **Mật khẩu ghi chú** · Mở thẻ khóa bằng mật khẩu ghi chú ở mục 4. Để thử bật, đổi hoặc tắt khóa, dùng một ghi chú mới. Đổi hoặc tắt khóa yêu cầu mật khẩu ghi chú hiện tại.
- **Chia sẻ và cộng tác** · Mở các tài khoản ở hồ sơ trình duyệt khác nhau. Bên chủ mở **Kế hoạch nhóm** rồi bấm **Share note** để xem hoặc sửa quyền. Bên nhận mở **Shared notes** để xem người gửi, thời điểm và quyền. Hai tài khoản có quyền sửa cùng mở ghi chú và gõ ở hai phần khác nhau để xem cập nhật trực tiếp.
- **Ngoại tuyến** · Khi còn online, mở **Sổ tay ngoại tuyến** bằng tài khoản chủ. Chuyển tab sang **Offline** trong DevTools, sửa nội dung và đợi báo lưu trên thiết bị. Tải lại để đọc dữ liệu đã lưu. Chuyển lại **Online** và kiểm tra bản sửa đã tự đồng bộ.
- **Responsive** · Mở workspace ở 1440 px, 768 px và 390 px. Kiểm tra menu, thanh công cụ và editor.

Danh sách đầy đủ các phép thử nằm trong [source/TEST_CASES.txt](source/TEST_CASES.txt).

## 6. Thử email xác minh và đặt lại mật khẩu

**Hộp thư thử local.** Docker mặc định dùng `MAIL_DRIVER=log`. Để tạo và đọc thư thử, gửi yêu cầu từ địa chỉ loopback **bên trong container PHP**. Các thao tác mở link và lưu mật khẩu thực hiện trên trình duyệt máy chấm. Mở shell bằng lệnh sau.

```text
docker compose -p nep-notes-cham --env-file .env.review exec --user www-data app sh
```

Trong shell đó, chạy khối lệnh **đăng ký và đọc thư xác minh** ở mục **KIỂM THỬ EMAIL TRÊN DOCKER → A. Hộp thư thử local** của [source/README.txt](source/README.txt), bước 2. Ghép đường dẫn `/verify-email.php?token=…` được in ra với `http://localhost:8080` rồi mở trong trình duyệt. Tiếp tục chạy khối lệnh ở bước 3 để tạo link đặt lại mật khẩu và mở link đó trong trình duyệt. Mỗi link chỉ dùng một lần. Gõ `exit` để trở về terminal trên máy.

**Email thật, nếu cần.** Dùng `source/.env.smtp.example` và xem mục B của [source/README.txt](source/README.txt). Khi chuyển sang cấu hình SMTP, giữ cùng tên dự án `nep-notes-cham`, các cổng và giá trị kết nối đã dùng. Các thông tin đăng nhập SMTP thật được điền riêng trên máy chạy. Hướng dẫn triển khai public HTTPS nằm trong [source/DEPLOY.md](source/DEPLOY.md).

## 7. Dừng, mở lại và xử lý lỗi

```text
docker compose -p nep-notes-cham --env-file .env.review stop
docker compose -p nep-notes-cham --env-file .env.review up -d --wait
docker compose -p nep-notes-cham --env-file .env.review logs --tail 80 app db realtime
```

- `stop` giữ dữ liệu MySQL và ảnh đã tải lên. Tùy chọn `down -v` xóa các volume của dự án.
- **Lỗi không tìm thấy `.env.review`** · Mở terminal tại `source/` và tạo lại file theo mục 2.
- **Cổng đã được dùng** · Sửa `APP_PORT` cùng `APP_URL` hoặc `WS_PORT` cùng `WS_PUBLIC_URL` trong `.env.review`. Ví dụ `APP_PORT=8086` đi cùng `APP_URL=http://localhost:8086`. Dùng các URL mới khi kiểm tra.
- **Đã có dữ liệu và muốn bộ demo mới** · Dừng stack đang dùng các cổng đó. Chọn tên dự án Compose mới, chẳng hạn `nep-notes-cham-2`, và dùng tên đó trong mọi lệnh. Compose tạo volume riêng cho dự án mới.
- **MySQL không healthy** · Xem mục `db` trong log. Khi dùng lại volume từ phiên bản cũ, xem hướng dẫn migration trong [source/README.txt](source/README.txt). Bản giải nén mới với volume mới dùng schema đã đi kèm.

## 8. Điểm mở rộng có thể xem thêm

- **Live preview** trong Preferences cho phép xem thử giao diện sáng/tối, cỡ chữ và màu giấy trước khi lưu.
- **Giới hạn nhập sai mật khẩu ghi chú** theo từng tài khoản và từng ghi chú. Sau 5 lần sai trong 15 phút, phải chờ 15 phút kể từ lần sai thứ năm.
- **Xử lý sửa chồng nhau** khi cộng tác hoặc đồng bộ lại. Ứng dụng cảnh báo và giữ bản sửa cục bộ để người dùng kiểm tra.
