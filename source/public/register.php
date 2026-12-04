<?php
require dirname(__DIR__) . '/app/bootstrap.php';
require dirname(__DIR__) . '/app/auth-book.php';

if (user()) redirect('index.php');
$error = null; $name = ''; $email = '';
if (is_post()) {
    validate_csrf();
    $name = post_string('name');
    $email = strtolower(post_string('email'));
    $password = (string)($_POST['password'] ?? '');
    $confirm = (string)($_POST['confirm_password'] ?? '');
    if (!$name || text_len($name) > 80 || !filter_var($email, FILTER_VALIDATE_EMAIL)) $error = 'Please enter your name and a valid email.';
    elseif (!valid_password($password)) $error = 'Password must be 8–72 bytes long.';
    elseif ($password !== $confirm) $error = 'The two passwords do not match.';
    else {
        $q = db()->prepare('SELECT id FROM users WHERE email=?');
        $q->execute([$email]);
        if ($q->fetch()) $error = 'This email is already registered.';
        else {
            try {
                db()->beginTransaction();
                $q = db()->prepare('INSERT INTO users (email,display_name,password_hash) VALUES (?,?,?)');
                $q->execute([$email, $name, password_hash($password, PASSWORD_BCRYPT)]);
                $id = (int)db()->lastInsertId();
                db()->prepare('INSERT INTO user_preferences (user_id) VALUES (?)')->execute([$id]);
                db()->commit();
                login_user($id);
                $token = new_token($id, 'activation_tokens', 1440);
                $sent = send_link_email($email, $name, 'activate', absolute_url('verify-email.php', $token));
                $localMail = strtolower((string)env_value('MAIL_DRIVER','log')) === 'log';
                flash($sent ? 'success' : 'warning', $sent
                    ? ($localMail ? 'Account created. Open the test inbox to verify your email.' : 'Account created. Check your inbox to verify your email.')
                    : 'Account created. Verification email was not sent. Check your mail configuration.');
                redirect('index.php');
            } catch (PDOException $e) {
                if (db()->inTransaction()) db()->rollBack();
                error_log('Registration: ' . $e->getMessage());
                $error = 'Could not create account. Please try again.';
            }
        }
    }
}

auth_book_start('Create an account', 'Enter your details to create an account.');
error_box($error);
?>
<form method="post" class="form-stack">
    <?= csrf_field() ?>
    <label>Display name <input type="text" name="name" maxlength="80" autocomplete="name" required value="<?= e($name) ?>" placeholder="Your name"></label>
    <label>Email address <input type="email" name="email" autocomplete="email" required value="<?= e($email) ?>" placeholder="you@example.com"></label>
    <label>Password <input type="password" name="password" minlength="8" maxlength="72" autocomplete="new-password" required placeholder="At least 8 characters"></label>
    <label>Confirm password <input type="password" name="confirm_password" minlength="8" maxlength="72" autocomplete="new-password" required placeholder="Enter your password again"></label>
    <button type="submit" class="btn btn-primary btn-block">Create account <span aria-hidden="true">↗</span></button>
</form>
<p class="form-bottom">Already have an account? <a href="/login.php">Log in</a></p>
<?php auth_book_end(); ?>