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
$imageDir = __DIR__ . '/assets/img/';
$hasLeafShadow = is_file($imageDir . 'leaf-shadow.png');

app_shell_start($u, 'settings', 'Preferences');
?>
<link rel="stylesheet" href="/assets/css/paper-preferences.css?v=1">

<div id="paperPreferences" class="page-wrap paper-preferences">
    <header class="prefs-heading">
        <h1 class="page-title">Preferences</h1>
        <p class="page-description">Customize how your notes look.</p>
        <button id="paperPreviewToggle" class="prefs-preview-toggle" type="button" aria-controls="paperPreview" aria-expanded="true" hidden>Preview</button>
    </header>

    <div class="prefs-sheet">
        <aside id="paperPreview" class="prefs-preview" aria-labelledby="paperPreviewHeading">
            <h2 id="paperPreviewHeading">Live preview</h2>
            <p>See your changes before saving.</p>
            <div id="paperPreviewStage" class="prefs-preview-stage<?= $hasLeafShadow ? ' has-leaf-shadow' : '' ?>" data-preview-theme="<?= e($prefs['theme']) ?>">
                <article
                    id="paperPreviewNote"
                    class="prefs-preview-note note-<?= e($prefs['note_color']) ?>"
                    data-preview-font="<?= e($prefs['font_size']) ?>"
                    data-preview-color="<?= e($prefs['note_color']) ?>"
                    style="--prefs-swatch: <?= e($selectedColor['hex']) ?>;"
                >
                    <h3>A quiet morning</h3>
                    <p class="prefs-sample-text">Open the window. Make a cup of tea. Write down one thing worth keeping.</p>
                </article>
            </div>
        </aside>

        <form id="paperPreferencesForm" class="prefs-controls" method="post">
            <?= csrf_field() ?>

            <fieldset class="prefs-group">
                <legend>Appearance</legend>
                <div class="prefs-themes">
                    <?php foreach (['light' => 'Light', 'dark' => 'Dark'] as $value => $label): ?>
                        <label class="prefs-choice">
                            <input class="prefs-radio" type="radio" name="theme" value="<?= e($value) ?>" <?= $prefs['theme'] === $value ? 'checked' : '' ?>>
                            <span class="prefs-theme-picture prefs-theme-<?= e($value) ?><?= is_file($imageDir . 'theme-' . $value . '.webp') ? ' has-theme-image' : '' ?>" aria-hidden="true">
                                <span class="prefs-check">✓</span>
                            </span>
                            <span class="prefs-choice-name"><?= e($label) ?></span>
                        </label>
                    <?php endforeach; ?>
                </div>
            </fieldset>

            <fieldset class="prefs-group">
                <legend>Note text size</legend>
                <div class="prefs-sizes">
                    <?php foreach (['small' => 'Small', 'medium' => 'Medium', 'large' => 'Large'] as $value => $label): ?>
                        <label class="prefs-choice">
                            <input class="prefs-radio" type="radio" name="font_size" value="<?= e($value) ?>" <?= $prefs['font_size'] === $value ? 'checked' : '' ?>>
                            <span class="prefs-size-sample" data-sample-font="<?= e($value) ?>" aria-hidden="true">Aa</span>
                            <span class="prefs-choice-name"><?= e($label) ?></span>
                        </label>
                    <?php endforeach; ?>
                </div>
            </fieldset>

            <fieldset class="prefs-group">
                <legend>Default note color</legend>
                <div class="prefs-colors">
                    <?php foreach ($noteColors as $color => $details): ?>
                        <label class="prefs-choice" title="<?= e($details['name']) ?> · <?= e($details['hex']) ?>">
                            <input
                                class="prefs-radio"
                                type="radio"
                                name="note_color"
                                value="<?= e($color) ?>"
                                data-color-name="<?= e($details['name']) ?>"
                                data-color-hex="<?= e($details['hex']) ?>"
                                aria-label="<?= e($details['name'] . ', ' . $details['hex']) ?>"
                                <?= $prefs['note_color'] === $color ? 'checked' : '' ?>
                            >
                            <span class="prefs-swatch" style="--prefs-swatch: <?= e($details['hex']) ?>;" aria-hidden="true">
                                <span class="prefs-check">✓</span>
                            </span>
                        </label>
                    <?php endforeach; ?>
                </div>
                <p class="prefs-color-status" aria-live="polite">
                    <strong id="paperColorName"><?= e($selectedColor['name']) ?></strong>
                    <span> · For new notes</span>
                </p>
            </fieldset>

            <button class="prefs-save" type="submit">Save preferences</button>
        </form>
    </div>
</div>
<script src="/assets/js/paper-preferences.js?v=1" defer></script>
<?php app_shell_end(); ?>
