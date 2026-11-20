<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$u = require_login();
if (!is_post()) { http_response_code(405); exit; }
validate_csrf();
if ($u['email_verified_at']) {
    flash('success', 'Your email is already verified.');
    redirect('index.php');
}
$lastRequest = (int)($_SESSION['last_activation_resend'] ?? 0);
if ($lastRequest > 0 && time() - $lastRequest < 60) {
    flash('warning', 'Please wait a minute before requesting another verification email.');
    redirect('index.php');
}
$raw = bin2hex(random_bytes(32));
$hash = hash('sha256', $raw);
$insert = db()->prepare('INSERT INTO activation_tokens (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1440 MINUTE))');
$insert->execute([(int)$u['id'], $hash]);
$tokenId = (int)db()->lastInsertId();
$sent = send_link_email($u['email'], $u['display_name'], 'activate', absolute_url('verify-email.php', $raw));
if ($sent) {
    $_SESSION['last_activation_resend'] = time();
    db()->prepare('UPDATE activation_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND id<>? AND used_at IS NULL')
        ->execute([(int)$u['id'], $tokenId]);
} else {
    db()->prepare('DELETE FROM activation_tokens WHERE id=?')->execute([$tokenId]);
}
$localMail = is_local_mail_preview();
flash($sent ? 'success' : 'warning', $sent
    ? ($localMail ? 'Verification link ready. Open the test inbox to verify.' : 'Verification link sent. Please check your inbox.')
    : 'Verification link could not be sent. Check your mail configuration.');
redirect('index.php');
