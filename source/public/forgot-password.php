<?php
require dirname(__DIR__) . '/app/bootstrap.php';
require dirname(__DIR__) . '/app/auth-book.php';

$success = false;
$error = null;

if (is_post()) {
    validate_csrf();
    $email = strtolower(post_string('email'));

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $error = 'Please enter a valid email address.';
    } else {
        $q = db()->prepare('SELECT id,display_name,email FROM users WHERE email=?');
        $q->execute([$email]);
        $u = $q->fetch();

        if ($u) {
            $token = new_token((int)$u['id'], 'password_reset_tokens', 30);
            send_link_email($u['email'], $u['display_name'], 'reset', absolute_url('reset-password.php', $token));
        }

        $success = true;
    }
}

auth_book_start('Forgot password?', 'No worries. We’ll help you get back in.');
error_box($error);
?>

<?php if ($success): ?>
    <div class="gentle-message">
        If an account exists for that email, a reset link has been prepared.
        <?= is_local_mail_preview() ? 'Open the test inbox below to reset your password.' : 'Please check your inbox.' ?>
    </div>
    <div class="login-result-links">
        <?php if (is_local_mail_preview()): ?>
            <a class="btn btn-soft btn-block" href="/dev-inbox.php">Open test inbox <span aria-hidden="true">↗</span></a>
        <?php endif; ?>
        <a class="btn btn-primary btn-block" href="/login.php">Back to log in</a>
    </div>
<?php else: ?>
    <form method="post" class="form-stack">
        <?= csrf_field() ?>
        <label>
            Email address
            <input name="email" type="email" autocomplete="email" required placeholder="you@example.com">
        </label>
        <button class="btn btn-primary btn-block" type="submit">Send reset link <span aria-hidden="true">↗</span></button>
    </form>
    <p class="form-bottom"><a href="/login.php">← Back to log in</a></p>
<?php endif; ?>

<?php auth_book_end(); ?>