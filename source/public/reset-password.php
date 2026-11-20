<?php
require dirname(__DIR__) . '/app/bootstrap.php';
header('Referrer-Policy: no-referrer');
$raw = (string)($_POST['token'] ?? $_GET['token'] ?? '');
$token = find_valid_token($raw, 'password_reset_tokens');
$error = null;
if (is_post()) {
    validate_csrf();
    $pass = (string)($_POST['password'] ?? '');
    $confirm = (string)($_POST['confirm_password'] ?? '');
    if (!$token) $error = 'This link is invalid or expired. Request a new one.';
    elseif (!valid_password($pass)) $error = 'Password must be 8–72 bytes long.';
    elseif ($pass !== $confirm) $error = 'The two passwords do not match.';
    else {
        db()->beginTransaction();
        $q = db()->prepare('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE id=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP()');
        $q->execute([$token['id']]);
        if ($q->rowCount() === 1) {
            db()->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($pass, PASSWORD_BCRYPT), (int)$token['user_id']]);
            db()->commit();
            logout_user();
            redirect('login.php?reset=1');
        }
        db()->rollBack();
        $error = 'This link has already been used.';
    }
}
auth_start('Set a new password', 'Choose a new password for your account.');
error_box($error);
if (!$token): ?>
<div class="gentle-message">This reset link is invalid, expired or has already been used.</div>
<a class="btn btn-primary btn-block" href="/forgot-password.php">Request a new link</a>
<?php else: ?>
<form method="post" class="form-stack">
    <?= csrf_field() ?><input type="hidden" name="token" value="<?= e($raw) ?>">
    <label>New password <input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
    <label>Confirm password <input type="password" name="confirm_password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
    <button class="btn btn-primary btn-block" type="submit">Update password <span>↗</span></button>
</form>
<?php endif; auth_end(); ?>
