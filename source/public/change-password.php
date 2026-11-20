<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$u = require_login();
$error = null;
if (is_post()) {
    validate_csrf();
    $old = (string)($_POST['current'] ?? '');
    $new = (string)($_POST['password'] ?? '');
    $confirm = (string)($_POST['confirm'] ?? '');
    if (!password_verify($old, $u['password_hash'])) $error = 'Current password is incorrect.';
    elseif (!valid_password($new)) $error = 'New password must be 8–72 bytes long.';
    elseif ($new !== $confirm) $error = 'New passwords do not match.';
    else {
        db()->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($new, PASSWORD_BCRYPT), $u['id']]);
        session_regenerate_id(true);
        flash('success', 'Password updated successfully.');
        redirect('profile.php');
    }
}
app_shell_start($u,'profile','Change password');
?>
<div class="page-wrap narrow-page">
    <a href="/profile.php" class="minor-link">← Back to profile</a>
    <h1 class="page-title">Change password</h1>
    <p class="page-description">Make sure your notes stay yours.</p>
    <?php error_box($error); ?>
    <section class="panel settings-panel"><form method="post" class="form-stack">
        <?= csrf_field() ?>
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
        <label>Confirm new password<input type="password" name="confirm" autocomplete="new-password" minlength="8" maxlength="72" required></label>
        <button class="btn btn-primary" type="submit">Update password <span>↗</span></button>
    </form></section>
</div>
<?php app_shell_end(); ?>
