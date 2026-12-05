<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require dirname(__DIR__) . '/app/bootstrap.php';

$host = parse_url((string)env_value('APP_URL', ''), PHP_URL_HOST);
if (
    env_value('APP_ENV') !== 'local'
    || env_value('MAIL_DRIVER') !== 'log'
    || !in_array($host, ['localhost', '127.0.0.1', '[::1]'], true)
) {
    fwrite(STDERR, "Dữ liệu demo chỉ dành cho cấu hình local trong README.\n");
    exit(1);
}

$database = db();
$database->beginTransaction();

try {
    if ($database->query('SELECT id FROM users LIMIT 1 FOR UPDATE')->fetchColumn() !== false) {
        $database->rollBack();
        fwrite(STDERR, "Cơ sở dữ liệu đã có tài khoản. Dữ liệu hiện có được giữ nguyên.\n");
        exit(1);
    }

    $userInsert = $database->prepare(
        'INSERT INTO users (email, display_name, password_hash, email_verified_at) VALUES (?, ?, ?, UTC_TIMESTAMP())'
    );
    $accounts = [
        'owner' => ['chu-notes@example.test', 'Demo chủ ghi chú'],
        'editor' => ['cong-tac@example.test', 'Demo cộng tác'],
        'viewer' => ['chi-xem@example.test', 'Demo người xem'],
    ];
    $users = [];
    foreach ($accounts as $role => [$email, $name]) {
        $userInsert->execute([$email, $name, password_hash('NepDemo503073!', PASSWORD_BCRYPT)]);
        $users[$role] = (int)$database->lastInsertId();
    }

    $noteInsert = $database->prepare(
        'INSERT INTO notes (owner_id, title, content, color, pinned_at, locked_hash) VALUES (?, ?, ?, ?, ?, ?)'
    );
    $noteInsert->execute([
        $users['owner'], 'Kế hoạch nhóm', "Đầu đoạn: mục tiêu của nhóm.\nCuối đoạn: việc cần làm.",
        'mint-fog', gmdate('Y-m-d H:i:s'), null,
    ]);
    $sharedNote = (int)$database->lastInsertId();

    $noteInsert->execute([
        $users['owner'], 'Góc riêng', 'Nội dung mẫu để thử khóa ghi chú.',
        'dark-moss', null, password_hash('KhoaGhiChu503073!', PASSWORD_BCRYPT),
    ]);
    $noteInsert->execute([
        $users['owner'], 'Sổ tay ngoại tuyến', 'Mở ghi chú lúc có mạng trước khi thử chỉnh sửa ngoại tuyến.',
        'paper-ivory', null, null,
    ]);
    $offlineNote = (int)$database->lastInsertId();
    $noteInsert->execute([
        $users['owner'], 'Ghi chú thử xóa', 'Ghi chú này dành để kiểm tra hộp thoại xác nhận xóa.',
        'paper-ivory', null, null,
    ]);

    $labelInsert = $database->prepare('INSERT INTO labels (user_id, name) VALUES (?, ?)');
    $linkInsert = $database->prepare('INSERT INTO note_labels (note_id, label_id) VALUES (?, ?)');
    $labelInsert->execute([$users['owner'], 'Dự án']);
    $linkInsert->execute([$sharedNote, (int)$database->lastInsertId()]);
    $labelInsert->execute([$users['owner'], 'Thử nghiệm']);
    $linkInsert->execute([$offlineNote, (int)$database->lastInsertId()]);

    $shareInsert = $database->prepare('INSERT INTO note_shares (note_id, user_id, permission) VALUES (?, ?, ?)');
    $shareInsert->execute([$sharedNote, $users['editor'], 'edit']);
    $shareInsert->execute([$sharedNote, $users['viewer'], 'view']);

    $database->commit();
    echo "Đã tạo 3 tài khoản, 4 ghi chú, 2 nhãn và 2 quyền chia sẻ demo.\n";
} catch (Throwable $error) {
    if ($database->inTransaction()) {
        $database->rollBack();
    }
    fwrite(STDERR, "Tạo dữ liệu demo thất bại. Kiểm tra kết nối MySQL và schema.\n");
    error_log('Seed demo: ' . $error->getMessage());
    exit(1);
}
