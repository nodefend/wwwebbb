<?php
require dirname(__DIR__) . '/app/bootstrap.php';
$u = require_login();
$prefs = user_prefs((int)$u['id']);
$noteColors = note_color_options();
$selectedColor = $noteColors[$prefs['note_color']] ?? $noteColors['paper-ivory'];
if (is_post()) {
    validate_csrf();
    $theme = post_string('theme'); $size = post_string('font_size'); $color = post_string('note_color');
    if (!in_array($theme,['light','dark'],true) || !in_array($size,['small','medium','large'],true) || !is_note_color($color)) {
        flash('warning', 'Invalid preference.');
    } else {
        ensure_note_color_storage();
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
        <div class="setting-section"><h2>Default note color</h2><p>Choose a color for new notes. Hover a color to see its name.</p>
            <div class="color-picker" id="noteColorPicker">
            <div class="color-options" role="radiogroup" aria-label="Default note color">
                <?php foreach ($noteColors as $color => $details): ?>
                    <label class="color-choice" title="<?= e($details['name']) ?> · <?= e($details['hex']) ?>">
                        <input type="radio" name="note_color" value="<?= e($color) ?>" data-color-name="<?= e($details['name']) ?>" data-color-hex="<?= e($details['hex']) ?>" aria-label="<?= e($details['name']) ?>, <?= e($details['hex']) ?>" <?= $prefs['note_color'] === $color ? 'checked' : '' ?>>
                        <span class="color-dot note-<?= e($color) ?>" aria-hidden="true"></span>
                    </label>
                <?php endforeach; ?>
            </div>
            <p class="color-picker-status" aria-live="polite">
                <span id="colorStatusPrefix">Đang chọn:</span>
                <span class="color-status-swatch color-dot note-<?= e($prefs['note_color']) ?>" id="defaultColorPreview" aria-hidden="true"></span>
                <strong id="defaultColorName"><?= e($selectedColor['name']) ?></strong>
                <code id="defaultColorHex"><?= e($selectedColor['hex']) ?></code>
            </p>
            </div>
        </div>
        <button class="btn btn-primary" type="submit">Save preferences <span>↗</span></button>
    </form>
</div>
<?php app_shell_end(); ?>
