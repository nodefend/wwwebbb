<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$u = require_login();
$prefs = user_prefs((int)$u['id']);
if (is_post()) {
    validate_csrf();
    $theme = post_string('theme'); $size = post_string('font_size'); $color = post_string('note_color');
    if (!in_array($theme,['light','dark'],true) || !in_array($size,['small','medium','large'],true) || !in_array($color,['cream','peach','sage','lilac','blue'],true)) {
        flash('warning', 'Invalid preference.');
    } else {
        db()->prepare('UPDATE user_preferences SET theme=?,font_size=?,note_color=? WHERE user_id=?')->execute([$theme,$size,$color,$u['id']]);
        flash('success', 'Preferences saved.');
    }
    redirect('settings.php');
}
app_shell_start($u, 'settings', 'Preferences');
?>
<div class="page-wrap narrow-page">
    <span class="eyebrow">SETTINGS</span>
    <h1 class="page-title">Preferences</h1>
    <p class="page-description">Customize how your notes look.</p>
    <form method="post" class="panel settings-panel form-stack" id="preferencesForm">
        <?= csrf_field() ?>
        <div class="setting-section"><h2>Appearance</h2><p>Select your preferred theme.</p>
            <div class="theme-grid">
                <label class="choice-card"><input type="radio" name="theme" value="light" <?= $prefs['theme'] === 'light' ? 'checked' : '' ?>><span class="theme-preview theme-light"><i></i><i></i><i></i></span><strong>Light</strong></label>
                <label class="choice-card"><input type="radio" name="theme" value="dark" <?= $prefs['theme'] === 'dark' ? 'checked' : '' ?>><span class="theme-preview theme-dark"><i></i><i></i><i></i></span><strong>Dark</strong></label>
            </div>
        </div>
        <div class="setting-section"><h2>Note text size</h2><p>Choose a note text size.</p>
            <div class="segmented-control">
                <?php foreach (['small'=>'Small','medium'=>'Medium','large'=>'Large'] as $val=>$label): ?>
                <label><input type="radio" name="font_size" value="<?= e($val) ?>" <?= $prefs['font_size'] === $val ? 'checked' : '' ?>><span><?= e($label) ?></span></label>
                <?php endforeach; ?>
            </div>
        </div>
        <div class="setting-section"><h2>Default note color</h2><p>Choose a default note color.</p>
            <div class="color-options">
                <?php foreach (['cream','peach','sage','lilac','blue'] as $color): ?>
                    <label title="<?= ucfirst($color) ?>"><input type="radio" name="note_color" value="<?= $color ?>" <?= $prefs['note_color'] === $color ? 'checked' : '' ?>><span class="color-dot note-<?= $color ?>"></span></label>
                <?php endforeach; ?>
            </div>
        </div>
        <button class="btn btn-primary" type="submit">Save preferences <span>↗</span></button>
    </form>
</div>
<?php app_shell_end(); ?>
