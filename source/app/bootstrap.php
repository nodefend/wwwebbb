<?php
declare(strict_types=1);

const ROOT = __DIR__ . '/..';

function env_value(string $key, ?string $default = null): ?string {
    static $values = null;
    if ($values === null) {
        $values = [];
        $path = ROOT . '/.env';
        if (is_file($path)) {
            foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;
                [$name, $value] = explode('=', $line, 2);
                $values[trim($name)] = trim(trim($value), "\"'");
            }
        }
    }
    return getenv($key) ?: ($values[$key] ?? $default);
}

function is_local_mail_preview(): bool {
    return env_value('APP_ENV', 'production') === 'local'
        && strtolower((string)env_value('MAIL_DRIVER', 'smtp')) === 'log'
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
}

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
date_default_timezone_set('UTC');

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_name('nep_session');
    ini_set('session.use_strict_mode', '1');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => '/', 'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Lax'
    ]);
    session_start();
}

function db(): PDO {
    static $connection = null;
    if ($connection) return $connection;
    $host = env_value('DB_HOST', '127.0.0.1');
    $port = env_value('DB_PORT', '3306');
    $dbname = env_value('DB_NAME', 'nep_notes');
    $dsn = "mysql:host={$host};port={$port};dbname={$dbname};charset=utf8mb4";
    try {
        $connection = new PDO($dsn, env_value('DB_USER', 'root'), env_value('DB_PASSWORD', ''), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $e) {
        error_log('Database connection: ' . $e->getMessage());
        http_response_code(503);
        exit('Cannot connect to the database. Please check the README and .env settings.');
    }
    return $connection;
}

function e(?string $text): string {
    return htmlspecialchars((string)$text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
function url(string $path = ''): string { return '/' . ltrim($path, '/'); }
function redirect(string $path): never { header('Location: ' . url($path)); exit; }
function csrf_token(): string { return $_SESSION['csrf_token'] ??= bin2hex(random_bytes(32)); }
function csrf_field(): string { return '<input type="hidden" name="csrf" value="' . e(csrf_token()) . '">'; }
function validate_csrf(bool $json = false): void {
    $token = $_POST['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (!is_string($token) || !hash_equals(csrf_token(), $token)) {
        $message = 'Session expired. Please refresh the page and try again.';
        if ($json) respond(['error' => $message, 'code' => 'csrf_invalid'], 403);
        http_response_code(403);
        exit($message);
    }
}
function is_post(): bool { return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST'; }
function flash(string $type, string $message): void { $_SESSION['flash'][] = compact('type', 'message'); }
function take_flash(): array { $value = $_SESSION['flash'] ?? []; unset($_SESSION['flash']); return $value; }
function user(): ?array {
    $id = $_SESSION['user_id'] ?? null;
    if (!$id) return null;
    $s = db()->prepare('SELECT id,email,display_name,password_hash,email_verified_at,avatar_filename,avatar_mime,created_at FROM users WHERE id=? LIMIT 1');
    $s->execute([(int)$id]);
    $row = $s->fetch();
    if (!$row) unset($_SESSION['user_id']);
    return $row ?: null;
}
function require_login(): array {
    $u = user();
    if (!$u) redirect('login.php');
    return $u;
}
function api_user(): array {
    $u = user();
    if (!$u) respond(['error' => 'Please log in again.'], 401);
    return $u;
}
function respond(array $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function post_string(string $name): string { return trim((string)($_POST[$name] ?? '')); }
function text_len(string $str): int { return function_exists('mb_strlen') ? mb_strlen($str, 'UTF-8') : strlen($str); }
function valid_password(string $password): bool { return strlen($password) >= 8 && strlen($password) <= 72; }
function login_user(int $id): void {
    session_regenerate_id(true);
    $_SESSION['user_id'] = $id;
    $_SESSION['unlocked_notes'] = [];
    unset($_SESSION['csrf_token']);
}
function logout_user(): void {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
}
function user_prefs(int $userId): array {
    $stmt = db()->prepare('SELECT theme,font_size,note_color FROM user_preferences WHERE user_id=?');
    $stmt->execute([$userId]);
    $prefs = $stmt->fetch() ?: ['theme' => 'light', 'font_size' => 'medium', 'note_color' => 'paper-ivory'];
    if (!is_note_color((string)$prefs['note_color'])) $prefs['note_color'] = 'paper-ivory';
    return $prefs;
}

/** The palette is shared by Settings and the note creation API. */
function note_color_options(): array {
    return [
        'paper-ivory' => ['name' => 'Trắng ngà giấy sách', 'hex' => '#FAF8F5'],
        'warm-cream' => ['name' => 'Kem sữa ấm', 'hex' => '#F7F3E8'],
        'butter-yellow' => ['name' => 'Vàng bơ nhạt', 'hex' => '#FDF6E3'],
        'cool-porcelain' => ['name' => 'Trắng sứ lạnh', 'hex' => '#F4F6F8'],
        'sand-beige' => ['name' => 'Be cát nhạt', 'hex' => '#EFECE6'],
        'graphite' => ['name' => 'Than chì chuẩn', 'hex' => '#1E1E1E'],
        'soft-black' => ['name' => 'Đen xám dịu', 'hex' => '#242526'],
        'midnight-blue' => ['name' => 'Xanh đen bóng đêm', 'hex' => '#1A202C'],
        'dark-moss' => ['name' => 'Xanh rêu tối', 'hex' => '#1B2624'],
        'coffee' => ['name' => 'Nâu cà phê tối', 'hex' => '#231F1E'],
        'mint-fog' => ['name' => 'Xanh bạc hà nhạt', 'hex' => '#EBF2EE'],
        'misty-blue' => ['name' => 'Xanh dương sương mù', 'hex' => '#EBF1F6'],
        'dusty-rose' => ['name' => 'Hồng phấn đất', 'hex' => '#F6ECEB'],
        'lavender-mist' => ['name' => 'Tím oải hương nhạt', 'hex' => '#F1EEF6'],
        'cement' => ['name' => 'Xám xi măng nhạt', 'hex' => '#E5E5E0'],
    ];
}

function is_note_color(string $color): bool {
    return array_key_exists($color, note_color_options());
}

/*
 * Earlier local installations stored colors as an ENUM. Convert those two
 * columns without deleting accounts or notes, then map old palette names to
 * their nearest colors in the current palette.
 */
function ensure_note_color_storage(): void {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    $columns = [
        ['user_preferences', 'note_color'],
        ['notes', 'color'],
    ];
    $legacyColors = [
        'cream' => 'paper-ivory', 'peach' => 'dusty-rose', 'rose' => 'dusty-rose',
        'butter' => 'butter-yellow', 'sage' => 'mint-fog', 'mint' => 'mint-fog',
        'blue' => 'misty-blue', 'aqua' => 'misty-blue', 'lilac' => 'lavender-mist',
        'lavender' => 'lavender-mist', 'coral' => 'dusty-rose', 'slate' => 'cement',
    ];
    foreach ($columns as [$table, $column]) {
        $query = db()->prepare('SELECT DATA_TYPE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
        $query->execute([$table, $column]);
        $info = $query->fetch();
        if ($info && ($info['DATA_TYPE'] !== 'varchar' || $info['COLUMN_DEFAULT'] !== 'paper-ivory')) {
            db()->exec("ALTER TABLE `{$table}` MODIFY `{$column}` VARCHAR(24) NOT NULL DEFAULT 'paper-ivory'");
        }
        $update = db()->prepare("UPDATE `{$table}` SET `{$column}`=? WHERE `{$column}`=?");
        foreach ($legacyColors as $old => $new) {
            $update->execute([$new, $old]);
        }
    }
}
function layout_head(string $title, ?array $currentUser = null): void {
    $prefs = $currentUser ? user_prefs((int)$currentUser['id']) : ['theme' => 'light', 'font_size' => 'medium'];
    $flashMessages = take_flash();
    ?>
<!doctype html>
<html lang="en" data-theme="<?= e($prefs['theme']) ?>" data-font="<?= e($prefs['font_size']) ?>">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f8f9fb">
    <meta name="referrer" content="strict-origin-when-cross-origin">
    <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
    <title><?= e($title) ?> | Nep Notes</title>
    <link rel="icon" type="image/svg+xml" href="/assets/img/favicon.svg">
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="apple-touch-icon" href="/assets/img/icon-192.png">
    <link rel="stylesheet" href="/assets/css/style.css">
    <script src="/assets/js/app.js" defer></script>
</head>
<body>
<?php foreach ($flashMessages as $message): ?>
<div class="flash flash-<?= e($message['type']) ?>" role="status"><?= e($message['message']) ?></div>
<?php endforeach; ?>
<?php
}
function layout_foot(): void { echo '</body></html>'; }
function icon(string $name, int $size = 20): string {
    $paths = [
        'note' => '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
        'menu' => '<path d="M4 7h16M4 12h16M4 17h16"/>',
        'settings' => '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
        'profile' => '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        'logout' => '<path d="M9 4H5v16h4M14 7l5 5-5 5M19 12H9"/>',
        'lock' => '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
        'plus' => '<path d="M12 5v14M5 12h14"/>',
        'grid' => '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
        'list' => '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
        'search' => '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
        'share' => '<circle cx="18" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="18" cy="19" r="2"/><path d="m7 11 9-5M7 13l9 5"/>',
        'pin' => '<path d="m9 3 6 0-1 7 4 4v2H6v-2l4-4-1-7ZM12 16v6"/>',
        'check' => '<path d="m5 12 4 4L19 6"/>',
        'mail' => '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
        'arrow-right' => '<path d="M5 12h14m-6-6 6 6-6 6"/>',
        'sun' => '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19m0-14-1.5 1.5M6.5 17.5 5 19"/>',
    ];
    return '<svg aria-hidden="true" width="' . $size . '" height="' . $size . '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' . ($paths[$name] ?? $paths['note']) . '</svg>';
}
function avatar_markup(array $u, string $class): string {
    if (!empty($u['avatar_filename'])) {
        return '<span class="' . e($class) . '"><img src="/avatar.php?id=' . (int)$u['id'] . '" alt="Account avatar" class="avatar-photo"></span>';
    }
    $initial = function_exists('mb_substr')
        ? mb_strtoupper(mb_substr($u['display_name'],0,1,'UTF-8'),'UTF-8')
        : strtoupper(substr($u['display_name'],0,1));
    return '<span class="' . e($class) . '">' . e($initial) . '</span>';
}
function sidebar(array $u, string $active = 'notes'): void {
    $initial = function_exists('mb_substr') ? mb_strtoupper(mb_substr($u['display_name'], 0, 1)) : strtoupper(substr($u['display_name'], 0, 1));
    ?>
<aside class="sidebar" id="sidebar">
    <a class="brand" href="/"><span class="brand-symbol" aria-hidden="true">N</span><span>Nếp <em>Notes</em></span></a>
    <div class="sidebar-label">WORKSPACE</div>
    <nav class="side-nav" aria-label="Main menu">
        <a class="nav-link <?= $active === 'notes' ? 'active' : '' ?>" href="/"><?= icon('note') ?><span>My notes</span></a>
        <a class="nav-link <?= $active === 'shared' ? 'active' : '' ?>" href="/?view=shared"><?= icon('share') ?><span>Shared notes</span></a>
        <a class="nav-link <?= $active === 'profile' ? 'active' : '' ?>" href="/profile.php"><?= icon('profile') ?><span>My profile</span></a>
        <a class="nav-link <?= $active === 'settings' ? 'active' : '' ?>" href="/settings.php"><?= icon('settings') ?><span>Settings</span></a>
    </nav>
    <?php if (is_local_mail_preview()): ?>
    <div class="sidebar-label dev-tools-label">LOCAL TESTING</div>
    <nav class="side-nav" aria-label="Local testing">
        <a class="nav-link" href="/dev-inbox.php"><?= icon('mail') ?><span>Test inbox</span></a>
    </nav>
    <?php endif; ?>
    <div class="sidebar-bottom">
        <div class="sidebar-user">
            <?= avatar_markup($u, 'avatar avatar-small') ?><span class="sidebar-user-text"><strong><?= e($u['display_name']) ?></strong><small><?= e($u['email']) ?></small></span>
            <form action="/logout.php" method="post"><?= csrf_field() ?><button aria-label="Logout" title="Logout" class="icon-btn" type="submit"><?= icon('logout', 19) ?></button></form>
        </div>
    </div>
</aside>
<?php
}
function app_shell_start(array $u, string $active, string $title): void {
    layout_head($title, $u);
    echo '<div class="app-shell">';
    sidebar($u, $active);
    echo '<main class="main-content"><header class="topbar"><button class="mobile-menu icon-btn" id="mobileMenu" aria-label="Open menu">' . icon('menu') . '</button><span class="topbar-copy">Workspace</span><div class="topbar-right"><span class="today-date">' . e(date('l, F j')) . '</span><span class="topbar-dot"></span>' . avatar_markup($u, 'topbar-avatar') . '</div></header>';
    if (!$u['email_verified_at']) {
        $localMail = is_local_mail_preview();
        $devLink = $localMail ? '<a class="verify-open-test" href="/dev-inbox.php">Open test inbox ' . icon('arrow-right', 15) . '</a>' : '';
        $description = $localMail ? 'Your verification link is ready in the test inbox.' : 'Check your inbox for the verification email. You can still use your notes.';
        echo '<div class="verify-banner"><span>' . icon('mail', 20) . '</span><div><strong>Email not verified.</strong> ' . $description . '</div><div class="verify-actions">' . $devLink . '<form action="/resend-activation.php" method="post">' . csrf_field() . '<button class="text-button" type="submit">Resend email</button></form></div></div>';
    }
}
function app_shell_end(): void { echo '</main></div>'; layout_foot(); }
function new_token(int $userId, string $table, int $minutes): string {
    $raw = bin2hex(random_bytes(32));
    $hash = hash('sha256', $raw);
    db()->prepare("DELETE FROM {$table} WHERE user_id=?")->execute([$userId]);
    db()->prepare("INSERT INTO {$table} (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL {$minutes} MINUTE))")
        ->execute([$userId, $hash]);
    return $raw;
}
function find_valid_token(string $raw, string $table): ?array {
    if (!preg_match('/^[a-f0-9]{64}$/', $raw)) return null;
    $stmt = db()->prepare("SELECT id,user_id FROM {$table} WHERE token_hash=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() LIMIT 1");
    $stmt->execute([hash('sha256', $raw)]);
    return $stmt->fetch() ?: null;
}
function send_link_email(string $email, string $name, string $purpose, ?string $link): bool {
    if ($link === null) return false;
    $subject = $purpose === 'activate' ? 'Verify your email - Nep Notes' : 'Reset your password - Nep Notes';
    $message = $purpose === 'activate' ? 'Please verify your email to complete the setup.' : 'You requested a password reset.';
    $text = "Hi {$name},\n\n{$message}\n\n{$link}\n\nIf you did not request this, ignore the email.\n\nNep Notes";
    $mode = strtolower((string)env_value('MAIL_DRIVER', 'log'));
    if ($mode === 'log') {
        $folder = ROOT . '/storage/mail';
        if (!is_dir($folder) && !mkdir($folder, 0700, true) && !is_dir($folder)) return false;
        $file = $folder . '/' . date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.txt';
        if (!is_local_mail_preview()) return false;
        $saved = file_put_contents($file, "TO: {$email}\nSUBJECT: {$subject}\n\n{$text}\n", LOCK_EX);
        if ($saved !== false) {
            @chmod($file, 0600);
            $_SESSION['local_test_mail_files'] ??= [];
            $_SESSION['local_test_mail_files'][] = basename($file);
            $_SESSION['local_test_mail_files'] = array_slice(array_values(array_unique($_SESSION['local_test_mail_files'])), -60);
        }
        return $saved !== false;
    }
    if ($mode === 'smtp') {
        try {
            require_once ROOT . '/app/SmtpMailer.php';
            require_once ROOT . '/app/MailTemplate.php';
            return SmtpMailer::send($email, $subject, $text, MailTemplate::render($name, $purpose, $link));
        } catch (Throwable $e) {
            error_log('SMTP mail error: ' . $e->getMessage());
        }
    }
    return false;
}
function absolute_url(string $file, string $token): ?string {
    $base = rtrim(trim((string)env_value('APP_URL', '')), '/');
    $parts = parse_url($base);
    if (!filter_var($base, FILTER_VALIDATE_URL) || !$parts ||
        !in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true) ||
        empty($parts['host']) || isset($parts['user']) || isset($parts['pass']) ||
        isset($parts['query']) || isset($parts['fragment']) || !empty($parts['path'])) {
        error_log('APP_URL must be an HTTP or HTTPS origin for account email links.');
        return null;
    }
    return $base . url($file) . '?token=' . urlencode($token);
}
function auth_start(string $title, string $subtitle): void {
    layout_head($title);
    ?>
<div class="auth-layout">
    <section class="auth-art">
        <a class="brand brand-auth" href="/"><span class="brand-symbol">N</span><span>Nếp <em>Notes</em></span></a>
        <div class="art-content">
            <h2>Every note<br>in one place.</h2>
            <p>A simple space to write things down and find them later.</p>
            <div class="auth-preview" aria-hidden="true">
                <div class="auth-preview-head">My notes <span>Recently edited</span></div>
                <div class="auth-preview-row"><span class="auth-preview-icon">≡</span><div><strong>Project outline</strong><small>Plan, research and next steps</small></div></div>
                <div class="auth-preview-row"><span class="auth-preview-icon">≡</span><div><strong>Meeting notes</strong><small>Ideas from today's discussion</small></div></div>
                <div class="auth-preview-row"><span class="auth-preview-icon">≡</span><div><strong>Reading list</strong><small>Things to come back to</small></div></div>
            </div>
        </div>
        <div class="art-footer">A simpler way to keep notes.</div>
    </section>
    <section class="auth-form-side">
        <div class="auth-card"><div class="small-heading">NẾP NOTES / ACCOUNT</div><h1><?= e($title) ?></h1><p class="auth-subtitle"><?= e($subtitle) ?></p>
<?php
}
function auth_end(): void { echo '</div><div class="auth-footnote">Nếp Notes · Your personal workspace</div></section></div>'; layout_foot(); }
function error_box(?string $error): void { if ($error) echo '<div role="alert" class="form-alert">' . e($error) . '</div>'; }
