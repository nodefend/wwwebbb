<?php
require dirname(__DIR__) . '/app/notes.php';
$u = require_login();
$shared = ($_GET['view'] ?? '') === 'shared';
$imageLimits = note_image_limits();
app_shell_start($u, $shared ? 'shared' : 'notes', $shared ? 'Shared notes' : 'My notes');
?>
<link rel="stylesheet" href="/assets/css/matcha-icons.css?v=1">
<div class="page-wrap note-home lake-workspace" id="notesApp" data-user-id="<?= (int)$u['id'] ?>" data-view="<?= $shared ? 'shared' : 'mine' ?>"
     data-max-images="<?= $imageLimits['count'] ?>" data-max-image-bytes="<?= $imageLimits['file_bytes'] ?>"
     data-max-image-batch-bytes="<?= $imageLimits['batch_bytes'] ?>">
    <div class="notes-header desk-header">
        <div class="desk-heading">
            <h1 class="page-title"><?= $shared ? 'Shared with me' : 'All notes' ?></h1>
            <?php if (!$shared): ?>
            <button class="btn btn-primary new-note-btn" id="newNoteBtn" type="button">
                <?= icon('plus',20) ?> New note
                <span class="lake-ripple" aria-hidden="true"></span>
            </button>
            <?php endif; ?>
        </div>
        <div class="desk-illustration" aria-hidden="true"></div>
    </div>

    <div class="notice-strip" id="notifications" hidden></div>
    <div class="notebook-toolbar">
        <label class="search-field"><?= icon('search',19) ?><input id="searchNotes" type="search" placeholder="Search notes by title or content" autocomplete="off" aria-label="Search notes"></label>
        <div class="toolbar-right">
            <?php if (!$shared): ?>
            <button type="button" id="labelFilter" class="btn btn-soft btn-labels" aria-haspopup="dialog">All labels</button>
            <button class="btn btn-soft btn-labels" id="manageLabels" type="button">Manage labels</button>
            <?php endif; ?>
            <div class="view-toggle" role="group" aria-label="Choose display mode">
                <button class="toggle-icon active" id="gridBtn" type="button" aria-label="Grid view" aria-pressed="true"><?= icon('grid',18) ?></button>
                <button class="toggle-icon" id="listBtn" type="button" aria-label="List view" aria-pressed="false"><?= icon('list',19) ?></button>
            </div>
        </div>
    </div>
    <div id="offlineMessage" class="offline-message" hidden>You are offline. Showing the notes saved on this device.</div>
    <div id="notesSection" class="notes-grid" aria-live="polite"></div>
    <div id="noMatchingNotes" class="empty-notes" hidden>
        <div class="empty-art" aria-hidden="true"><?= icon('search', 28) ?></div>
        <h2>No matching notes</h2>
        <p>Try a different search or clear your filters.</p>
        <button class="btn btn-soft" type="button" id="clearNoteFilters">Clear filters</button>
    </div>
    <div id="emptyNotes" class="empty-notes" hidden>
        <div class="empty-art"><?= icon('note', 28) ?></div>
        <h2>No notes yet</h2>
        <p><?= $shared ? 'When someone shares a note with you, it will appear here.' : 'Create your first note to get started.' ?></p>
        <?php if (!$shared): ?><button class="btn btn-primary" type="button" id="emptyNewBtn">Create note</button><?php endif; ?>
    </div>
</div>

<div class="modal-backdrop" id="editorModal" hidden>
  <section class="editor-panel" role="dialog" aria-modal="true" aria-labelledby="editorHeading">
    <div class="editor-top"><span class="editor-caption" id="editorHeading">NOTE</span><span id="saveIndicator" class="save-indicator" role="status">Ready</span><button class="close-btn" id="closeEditor" type="button" aria-label="Close editor">×</button></div>
    <div class="editor-main"><input id="editorTitle" class="editor-title" placeholder="Title" maxlength="250" aria-label="Note title"><textarea id="editorContent" class="editor-content" placeholder="Write a note..." aria-label="Note content"></textarea><div id="editorImages" class="editor-images"></div></div>
    <div class="editor-footer">
        <div class="editor-actions">
            <label class="editor-icon-btn" title="Attach images">
            <span class="matcha-icon matcha-icon--add" aria-hidden="true"></span>
            <input
                type="file"
                id="imageInput"
                aria-label="Attach images"
                multiple
                accept="image/png,image/jpeg,image/gif,image/webp"
                hidden
            >
            </label>
          <button class="editor-icon-btn" title="Pin note" aria-label="Toggle note pin" id="pinEditor" type="button"><?= icon('pin',18) ?></button>
          <button class="editor-icon-btn" title="Labels" aria-label="Labels for this note" id="labelEditor" type="button">#</button>
          <button class="editor-icon-btn" title="Lock note" aria-label="Note password settings" id="lockEditor" type="button"><?= icon('lock',18) ?></button>
          <button class="editor-icon-btn" title="Share note" aria-label="Share note" id="shareEditor" type="button">↗</button>
          <button class="editor-icon-btn danger-action" title="Delete note" aria-label="Delete note" id="deleteEditor" type="button">×</button>
        </div>
        <span id="noteUpdated" class="editor-timestamp"></span>
    </div>
  </section>
</div>

<div class="modal-backdrop" id="dialogModal" hidden>
  <section class="small-dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle">
      <div class="dialog-top"><h2 id="dialogTitle">Dialog</h2><button class="close-btn" id="closeDialog" aria-label="Close dialog">×</button></div>
      <div id="dialogBody"></div>
  </section>
</div>
<div class="toast" id="toast" aria-live="polite"></div>
<script src="/assets/js/offline-store.js" defer></script>
<script src="/assets/js/notes.js" defer></script>
<?php if (!$shared): ?>
<script src="/assets/js/workspace-lake.js?v=1" defer></script>
<?php endif; ?>
<script src="/assets/js/matcha-icons.js?v=1" defer></script>
<?php app_shell_end(); ?>

