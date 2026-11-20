<?php
require dirname(__DIR__) . '/app/bootstrap.php';

if (!is_local_mail_preview()) {
    http_response_code(404);
    exit('Not found');
}

header('Cache-Control: no-store, private');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

$folder = ROOT . '/storage/mail';
$allowedFiles = $_SESSION['local_test_mail_files'] ?? [];
$files = [];
if (is_array($allowedFiles)) {
    foreach ($allowedFiles as $name) {
        if (!is_string($name) || !preg_match('/^\d{8}_\d{6}_[a-f0-9]{8}\.txt$/', $name)) continue;
        $file = $folder . '/' . $name;
        if (is_file($file)) $files[] = $file;
    }
}
usort($files, static function (string $a, string $b): int {
    return filemtime($b) <=> filemtime($a) ?: strcmp($b, $a);
});
$files = array_slice($files, 0, 40);
$messages = [];
foreach ($files as $file) {
    $filename = basename($file);
    if (!preg_match('/^\d{8}_\d{6}_[a-f0-9]{8}\.txt$/', $filename)) continue;
    $body = file_get_contents($file, false, null, 0, 12000);
    if ($body === false) continue;
    preg_match('/^TO:\s*(.+)$/m', $body, $to);
    preg_match('/^SUBJECT:\s*(.+)$/m', $body, $subject);
    $messages[$filename] = [
        'to' => trim($to[1] ?? ''),
        'subject' => trim($subject[1] ?? 'Email'),
        'body' => $body,
        'date' => date('d/m/Y H:i', (int)filemtime($file)),
    ];
}

$selected = (string)($_GET['mail'] ?? '');
if (!isset($messages[$selected])) {
    $selected = (string)(array_key_first($messages) ?? '');
}
$message = $selected !== '' ? $messages[$selected] : null;
$actionUrl = null;
$actionLabel = null;
if ($message && preg_match('~/(verify-email|reset-password)\.php\?token=([a-f0-9]{64})~', $message['body'], $matches)) {
    $actionUrl = '/' . $matches[1] . '.php?token=' . $matches[2];
    $actionLabel = $matches[1] === 'verify-email' ? 'Verify account' : 'Reset password';
}

$displayBody = $message ? (string)preg_replace('/\ATO:[^\r\n]*\r?\nSUBJECT:[^\r\n]*\r?\n\r?\n/', '', $message['body']) : '';
if ($actionUrl) {
    $displayBody = (string)preg_replace('~https?://[^\s]+/(?:verify-email|reset-password)\.php\?token=[a-f0-9]{64}~', '', $displayBody);
}
$displayBody = trim($displayBody);

layout_head('Local email preview');
?>
<div class="app-shell inbox-shell">
    <aside class="sidebar inbox-sidebar" id="sidebar">
        <a class="brand" href="/"><span class="brand-symbol">N</span><span>Nếp Notes</span></a>
        <div class="sidebar-label">WORKSPACE</div>
        <nav class="side-nav" aria-label="Main menu">
            <a class="nav-link" href="/"><?= icon('note', 20) ?><span>My notes</span></a>
            <a class="nav-link" href="/?view=shared"><?= icon('share', 20) ?><span>Shared notes</span></a>
            <a class="nav-link" href="/profile.php"><?= icon('profile', 20) ?><span>My profile</span></a>
            <a class="nav-link" href="/settings.php"><?= icon('settings', 20) ?><span>Settings</span></a>
        </nav>
        <div class="sidebar-label inbox-dev-label">LOCAL TESTING</div>
        <nav class="side-nav" aria-label="Testing tools"><a class="nav-link active" href="/dev-inbox.php" aria-current="page"><?= icon('mail', 20) ?><span>Test inbox</span></a></nav>
        <div class="sidebar-bottom">
            <div class="inbox-sidebar-status"><span class="inbox-status-dot"></span><span>Local preview mode</span></div>
        </div>
    </aside>
    <main class="main-content inbox-main">
        <header class="topbar">
            <button class="mobile-menu icon-btn" id="mobileMenu" type="button" aria-label="Open menu">☰</button>
            <span class="topbar-copy">Workspace <span class="inbox-breadcrumb">/ Test inbox</span></span>
            <a class="inbox-return" href="/">Back to notes <span aria-hidden="true">↗</span></a>
        </header>
        <div class="page-wrap inbox-page">
            <div class="inbox-hero">
                <div>
                    <span class="eyebrow">LOCAL TESTING</span>
                    <h1 class="page-title">Test inbox</h1>
                    <p class="page-description">Check verification and password reset links here while testing Nếp Notes on your computer.</p>
                </div>
                <span class="inbox-count"><?= count($messages) ?> <?= count($messages) === 1 ? 'message' : 'messages' ?></span>
            </div>
            <div class="inbox-info"><span class="inbox-info-icon"><?= icon('mail', 17) ?></span><span>Only for testing on this computer. Real users receive verification links in their email inbox.</span></div>
            <div class="inbox-panel">
                <aside class="inbox-list" aria-label="Messages">
                    <div class="inbox-list-title"><strong>Test messages</strong><span>Newest first</span></div>
                    <?php if (!$messages): ?>
                        <div class="inbox-no-messages"><?= icon('mail', 27) ?><strong>No test emails yet</strong><p>Register an account or use Resend email to create a test message.</p></div>
                    <?php endif; ?>
                    <?php foreach ($messages as $name => $item): ?>
                        <a class="inbox-item <?= $name === $selected ? 'selected' : '' ?>" href="/dev-inbox.php?mail=<?= rawurlencode($name) ?>" <?= $name === $selected ? 'aria-current="true"' : '' ?>>
                            <span class="inbox-item-icon"><?= icon('mail', 17) ?></span>
                            <span class="inbox-item-content"><strong><?= e($item['subject']) ?></strong><small><?= e($item['to']) ?></small><span><?= e($item['date']) ?></span></span>
                        </a>
                    <?php endforeach; ?>
                </aside>
                <section class="inbox-reader" aria-label="Selected email">
                    <?php if ($message): ?>
                        <div class="inbox-reader-label">MESSAGE PREVIEW</div>
                        <h2><?= e($message['subject']) ?></h2>
                        <div class="inbox-meta"><div class="inbox-sender-avatar">N</div><div><strong>Nếp Notes</strong><span>To: <?= e($message['to']) ?></span></div><time><?= e($message['date']) ?></time></div>
                        <div class="inbox-letter">
                            <div class="inbox-letter-mark">N</div>
                            <div class="inbox-email-text"><?= nl2br(e($displayBody)) ?></div>
                            <?php if ($actionUrl): ?>
                                <a class="btn btn-primary inbox-action" href="<?= e($actionUrl) ?>" rel="noreferrer"><?= e($actionLabel) ?> <span aria-hidden="true">↗</span></a>
                            <?php endif; ?>
                        </div>
                    <?php else: ?>
                        <div class="inbox-empty-reader"><?= icon('mail', 32) ?><strong>Select a test email</strong><p>Messages generated in this browser session will appear here.</p></div>
                    <?php endif; ?>
                </section>
            </div>
            <p class="inbox-footer-note">Test inbox is available only on localhost in local mail mode. The production website sends verification emails through SMTP.</p>
        </div>
    </main>
</div>
<script>
const inboxMenu = document.getElementById('mobileMenu');
const inboxSidebar = document.getElementById('sidebar');
if (inboxMenu && inboxSidebar) {
    inboxMenu.addEventListener('click', () => inboxSidebar.classList.toggle('sidebar-open'));
}
</script>
<?php layout_foot(); ?>
