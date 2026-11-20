<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$raw = (string)($_GET['token'] ?? '');
$token = find_valid_token($raw, 'activation_tokens');
if ($token) {
    db()->beginTransaction();
    db()->prepare('UPDATE users SET email_verified_at=COALESCE(email_verified_at,UTC_TIMESTAMP()) WHERE id=?')->execute([(int)$token['user_id']]);
    db()->prepare('UPDATE activation_tokens SET used_at=UTC_TIMESTAMP() WHERE id=?')->execute([(int)$token['id']]);
    db()->commit();
    flash('success', 'Email verified successfully. Thanks for confirming!');
} else flash('warning', 'This verification link is invalid, expired or already used.');
redirect(user() ? 'index.php' : 'login.php');
