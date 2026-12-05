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
$avatarUrl = null;
if (!empty($u['avatar_filename'])) {
    $avatarVersion = substr(hash('sha256', $u['avatar_filename']), 0, 12);
    $avatarUrl = '/avatar.php?id=' . (int)$u['id'] . '&v=' . $avatarVersion;
}

$hasProfileLeaf = is_file(__DIR__ . '/assets/img/profile-rain-leaf.png');
$matchaPath = __DIR__ . '/assets/img/matcha-note-icons.webp';
$matchaSize = is_file($matchaPath) ? @getimagesize($matchaPath) : false;
$lockRatio = $matchaSize && $matchaSize[2] === IMAGETYPE_WEBP
    ? $matchaSize[0] / (2 * $matchaSize[1])
    : 0;
$hasMatchaLock = $lockRatio >= .9 && $lockRatio <= 1.1;

app_shell_start($u, 'profile', 'My profile');
?>
<link rel="stylesheet" href="/assets/css/profile-notebook.css?v=2">

<div class="page-wrap profile-notebook" id="profileNotebook">
    <header class="profile-notebook-heading">
        <div>
            <h1 class="page-title">My profile</h1>
            <p class="page-description">View and update your personal information.</p>
        </div>
        <?php if ($hasProfileLeaf): ?>
            <img class="profile-notebook-leaf" src="/assets/img/profile-rain-leaf.png" alt="">
        <?php endif; ?>
    </header>

    <?php error_box($error); ?>

    <form id="profileNotebookForm" class="profile-sheet" method="post" enctype="multipart/form-data">
        <?= csrf_field() ?>

        <div class="profile-photo-column">
            <figure class="profile-polaroid">
                <div class="profile-photo-square">
                    <div class="profile-photo-current" id="profilePhotoCurrent">
                        <?php if ($avatarUrl): ?>
                            <img src="<?= e($avatarUrl) ?>" alt="Profile avatar">
                        <?php else: ?>
                            <?= avatar_markup($u, 'profile-photo-initial') ?>
                        <?php endif; ?>
                    </div>
                    <img id="profilePhotoPreview" alt="Selected profile photo preview" hidden>
                </div>
                <figcaption><?= e($u['display_name']) ?></figcaption>
            </figure>

            <label class="profile-notebook-button profile-photo-trigger">
                <span id="profilePhotoLabel">Change photo</span>
                <input
                    id="profileAvatar"
                    name="avatar"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-labelledby="profilePhotoLabel"
                    aria-describedby="profilePhotoRules profilePhotoError"
                >
            </label>
            <p class="profile-photo-hint" id="profilePhotoRules">JPG, PNG or WebP · up to 3 MB</p>
            <p class="profile-photo-status" id="profilePhotoStatus" role="status"></p>
            <p class="profile-photo-error" id="profilePhotoError" role="alert"></p>
        </div>

        <div class="profile-fields">
            <div class="profile-field">
                <label for="profileDisplayName">Display name</label>
                <input id="profileDisplayName" name="name" value="<?= e($u['display_name']) ?>" maxlength="80" required>
            </div>

            <div class="profile-field">
                <label for="profileEmail">Email address</label>
                <div class="profile-email-field">
                    <input id="profileEmail" type="email" value="<?= e($u['email']) ?>" aria-describedby="profileEmailHint" disabled>
                    <span class="profile-email-lock" aria-hidden="true"><?= icon('lock', 17) ?></span>
                </div>
                <p id="profileEmailHint">This email address cannot be changed here.</p>
            </div>

            <button id="profileSave" class="profile-notebook-button profile-save" type="submit">Save changes</button>
        </div>
    </form>

    <a class="profile-password-link" href="/change-password.php">
        <?php if ($hasMatchaLock): ?>
            <span class="profile-matcha-lock" style="--profile-lock-ratio: <?= e((string)$lockRatio) ?>" aria-hidden="true"></span>
        <?php else: ?>
            <?= icon('lock', 20) ?>
        <?php endif; ?>
        <span>Change account password</span>
    </a>
</div>
<script src="/assets/js/profile-notebook.js?v=1" defer></script>
<?php app_shell_end(); ?>
