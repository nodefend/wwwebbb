<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$u = require_login();
$error = null;
if (is_post()) {
    validate_csrf();
    $name = post_string('name');
    if (!$name || text_len($name) > 80) $error = 'Your display name should be 1–80 characters.';
    else {
        $filename = null; $mime = null;
        if (isset($_FILES['avatar']) && $_FILES['avatar']['error'] !== UPLOAD_ERR_NO_FILE) {
            $f = $_FILES['avatar'];
            if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 3*1024*1024) $error = 'Avatar must be an image smaller than 3 MB.';
            else {
                $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
                $types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
                if (!isset($types[$mime]) || !@getimagesize($f['tmp_name'])) $error = 'Choose a valid JPG, PNG or WebP image.';
                else {
                    $filename = bin2hex(random_bytes(16)) . '.' . $types[$mime];
                    if (!move_uploaded_file($f['tmp_name'], ROOT . '/storage/uploads/' . $filename)) $error = 'Avatar could not be uploaded.';
                }
            }
        }
        if (!$error) {
            if ($filename) {
                db()->prepare('UPDATE users SET display_name=?,avatar_filename=?,avatar_mime=? WHERE id=?')
                    ->execute([$name,$filename,$mime,$u['id']]);
                if ($u['avatar_filename']) @unlink(ROOT . '/storage/uploads/' . basename($u['avatar_filename']));
            } else db()->prepare('UPDATE users SET display_name=? WHERE id=?')->execute([$name,$u['id']]);
            flash('success', 'Profile updated.'); redirect('profile.php');
        }
    }
}
app_shell_start($u, 'profile', 'My profile');
?>
<div class="page-wrap narrow-page">
    <span class="eyebrow">ACCOUNT</span>
    <h1 class="page-title">My profile</h1>
    <p class="page-description">View and update your personal information.</p>
    <?php error_box($error); ?>
    <section class="panel settings-panel">
        <div class="profile-hero"><div class="profile-big-avatar"><?php if ($u['avatar_filename']): ?><img src="/avatar.php?id=<?= (int)$u['id'] ?>" alt="Profile avatar"><?php else: ?><?= e(strtoupper(substr($u['display_name'],0,1))) ?><?php endif; ?></div><div><strong><?= e($u['display_name']) ?></strong><p>Personal account</p></div></div>
        <form method="post" enctype="multipart/form-data" class="form-stack">
            <?= csrf_field() ?>
            <label>Display name<input name="name" required maxlength="80" value="<?= e($u['display_name']) ?>"></label>
            <label>Email address<input value="<?= e($u['email']) ?>" disabled><small>This email address cannot be changed here.</small></label>
            <label>Update avatar <input type="file" name="avatar" accept="image/png,image/jpeg,image/webp"><small>JPG, PNG or WebP • up to 3 MB</small></label>
            <button class="btn btn-primary" type="submit">Save changes <span>↗</span></button>
        </form>
    </section>
    <div class="text-link-row"><a href="/change-password.php"><?= icon('lock', 17) ?> Change account password</a></div>
</div>
<?php app_shell_end(); ?>
