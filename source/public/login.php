<?php
require dirname(__DIR__) . '/app/bootstrap.php';
require dirname(__DIR__) . '/app/auth-book.php';

if (user()) redirect('index.php');

$error = null;
$email = '';

if (is_post()) {
    validate_csrf();
    $email = strtolower(post_string('email'));
    $pass = (string)($_POST['password'] ?? '');

    $q = db()->prepare('SELECT id,password_hash FROM users WHERE email=? LIMIT 1');
    $q->execute([$email]);
    $row = $q->fetch();

    $key = 'failed_login_' . hash('sha256', $email);
    if (($_SESSION[$key]['at'] ?? 0) > time() - 900 && ($_SESSION[$key]['count'] ?? 0) >= 8) {
        $error = 'Too many attempts. Please try again later.';
    } elseif ($row && password_verify($pass, $row['password_hash'])) {
        unset($_SESSION[$key]);
        login_user((int)$row['id']);
        redirect('index.php');
    } else {
        if (($_SESSION[$key]['at'] ?? 0) < time() - 900) {
            $_SESSION[$key] = ['at' => time(), 'count' => 0];
        }
        $_SESSION[$key]['count']++;
        $error = 'Invalid email or password.';
    }
}

auth_book_start('Welcome back', 'Sign in to your account to continue.', true);
error_box($error);

if (isset($_GET['reset'])) {
    echo '<div class="gentle-message">Password updated. Please log in with your new password.</div>';
}
?>

<form method="post" class="form-stack">
    <?= csrf_field() ?>

    <label>
        Email address
        <input
            type="email"
            name="email"
            autocomplete="email"
            value="<?= e($email) ?>"
            required
            placeholder="you@example.com"
        >
    </label>

    <div class="login-password-field">
        <label for="login-password">Password</label>
        <div class="login-password-control">
            <input
                id="login-password"
                type="password"
                name="password"
                autocomplete="current-password"
                required
                placeholder="Your password"
            >
            <button
                class="login-password-toggle"
                type="button"
                aria-controls="login-password"
                aria-label="Show password"
                title="Show password"
                hidden
            >
                <span class="login-flashlight-image" aria-hidden="true"></span>
            </button>
        </div>
    </div>

    <button type="submit" class="btn btn-primary btn-block">
        Log in <span aria-hidden="true">↗</span>
    </button>

    <div class="align-right">
        <a class="minor-link" href="/forgot-password.php">Forgot password?</a>
    </div>
</form>

<p class="form-bottom">
    New around here? <a class="login-register-link" href="/register.php">Create an account</a>
</p>

<?php auth_book_end(true); ?>