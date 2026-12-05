<?php
require dirname(__DIR__, 2) . '/app/notes.php';
$u = api_user();
$uid = (int)$u['id'];
$action = (string)($_POST['action'] ?? $_GET['action'] ?? 'list');
if (is_post()) {
    if (!$_POST && !$_FILES && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
        $requestLimit = note_image_limits()['request_bytes'];
        if ($requestLimit > 0 && (int)$_SERVER['CONTENT_LENGTH'] > $requestLimit) {
            respond(['error' => 'This upload is too large. Select smaller images or split the batch.'], 413);
        }
    }
    validate_csrf(true);
}
elseif (!in_array($action, ['list', 'read', 'labels', 'notifications', 'share_list', 'ws_token'], true)) respond(['error' => 'Method not allowed.'], 405);
$id = (int)($_POST['id'] ?? $_GET['id'] ?? 0);

switch ($action) {
case 'list':
    $view = (string)($_GET['view'] ?? 'mine');
    $query = trim((string)($_GET['q'] ?? ''));
    $labelQuery = $_GET['labels'] ?? $_GET['label'] ?? '';
    $selectedLabels = is_string($labelQuery)
        ? array_unique(array_filter(array_map('intval', explode(',', $labelQuery))))
        : [];
    if ($view === 'shared') {
        $s = db()->prepare('SELECT n.*,u.display_name owner_name,u.email owner_email,s.permission shared_permission,s.created_at shared_at,
            (SELECT COUNT(*) FROM note_images i WHERE i.note_id=n.id) image_count,
            (SELECT COUNT(*) FROM note_shares x WHERE x.note_id=n.id) share_count
            FROM notes n INNER JOIN note_shares s ON s.note_id=n.id AND s.user_id=? INNER JOIN users u ON u.id=n.owner_id
            ORDER BY (n.pinned_at IS NOT NULL) DESC,n.pinned_at DESC,n.updated_at DESC,n.id DESC');
        $s->execute([$uid]);
    } else {
        $s = db()->prepare('SELECT n.*,u.display_name owner_name,u.email owner_email,NULL shared_permission,NULL shared_at,
            (SELECT COUNT(*) FROM note_images i WHERE i.note_id=n.id) image_count,
            (SELECT COUNT(*) FROM note_shares x WHERE x.note_id=n.id) share_count
            FROM notes n JOIN users u ON u.id=n.owner_id WHERE n.owner_id=?
            ORDER BY (n.pinned_at IS NOT NULL) DESC,n.pinned_at DESC,n.updated_at DESC,n.id DESC');
        $s->execute([$uid]);
    }
    $rows = $s->fetchAll();
    $labelsByNote = [];
    if ($rows && $view !== 'shared') {
        $ids = array_map(fn($row) => (int)$row['id'], $rows);
        $slots = implode(',', array_fill(0, count($ids), '?'));
        $tags = db()->prepare("SELECT nl.note_id,l.id,l.name FROM note_labels nl
            JOIN labels l ON l.id=nl.label_id WHERE nl.note_id IN ($slots) AND l.user_id=? ORDER BY l.name");
        $tags->execute([...$ids, $uid]);
        foreach ($tags->fetchAll() as $tag) {
            $labelsByNote[(int)$tag['note_id']][] = ['id' => (int)$tag['id'], 'name' => $tag['name']];
        }
    }
    $notes = [];
    foreach ($rows as $n) {
        $n['permission'] = $view === 'shared' ? $n['shared_permission'] : 'owner';
        $preview = note_preview($n);
        $preview['labels'] = $labelsByNote[(int)$n['id']] ?? [];
        if (array_diff($selectedLabels, array_column($preview['labels'], 'id'))) continue;
        if ($query !== '') {
            if (!$preview['unlocked']) continue;
            $hasText = fn($text) => function_exists('mb_stripos')
                ? mb_stripos($text, $query, 0, 'UTF-8') !== false
                : stripos($text, $query) !== false;
            if (!$hasText($preview['title']) && !$hasText($preview['content'])) continue;
        }
        $notes[] = $preview;
    }
    respond(['notes' => $notes, 'view' => $view]);

case 'read':
    $n = must_note($id, $uid);
    respond(['note' => note_detail($n)]);

case 'create':
    $title = $_POST['title'] ?? '';
    $content = $_POST['content'] ?? '';
    if (!is_string($title) || !is_string($content)) respond(['error' => 'Invalid note fields.'], 422);
    if (preg_match('/^\s*$/u', $title) && preg_match('/^\s*$/u', $content)) {
        respond(['error' => 'Enter a title or some content.'], 422);
    }
    if (text_len($title) > 250 || strlen($content) > 1024*1024) respond(['error' => 'Note is too long.'], 422);
    $prefs = user_prefs($uid);
    ensure_note_color_storage();
    $q = db()->prepare('INSERT INTO notes (owner_id,title,content,color) VALUES (?,?,?,?)');
    $q->execute([$uid,$title,$content,$prefs['note_color']]);
    $created = (int)db()->lastInsertId();
    respond(['id' => $created, 'version' => 1], 201);

case 'save':
    $n = must_note($id,$uid,'edit');
    $title = (string)($_POST['title'] ?? ''); $content = (string)($_POST['content'] ?? '');
    $version = (int)($_POST['version'] ?? 0);
    if (text_len($title) > 250 || strlen($content) > 1024*1024) respond(['error' => 'Note is too long.'], 422);
    $q = db()->prepare('UPDATE notes SET title=?,content=?,version=version+1,updated_at=UTC_TIMESTAMP() WHERE id=? AND version=?');
    $q->execute([$title,$content,$id,$version]);
    if ($q->rowCount() !== 1) respond(['error' => 'This note was changed elsewhere. Copy your edits before refreshing.', 'conflict' => true], 409);
    realtime_event(['type'=>'note_updated','note_id'=>$id,'by'=>$uid,'version'=>$version+1]);
    respond(['ok'=>true,'version'=>$version+1]);

case 'delete':
    must_note($id,$uid,'owner');
    $q = db()->prepare('SELECT filename FROM note_images WHERE note_id=?'); $q->execute([$id]);
    $files = $q->fetchAll();
    db()->prepare('DELETE FROM notes WHERE id=?')->execute([$id]);
    foreach ($files as $f) @unlink(ROOT . '/storage/uploads/' . basename($f['filename']));
    realtime_event(['type'=>'note_deleted','note_id'=>$id]);
    respond(['ok'=>true]);

case 'pin':
    $n = must_note($id,$uid,'owner');
    $target = $_POST['pinned'] ?? ($n['pinned_at'] === null ? '1' : '0');
    if (!in_array($target, ['0', '1'], true)) respond(['error' => 'Invalid pin state.'], 422);
    $q = db()->prepare('UPDATE notes SET pinned_at=IF(? = 1, COALESCE(pinned_at, UTC_TIMESTAMP(6)), NULL), updated_at=updated_at WHERE id=?');
    $q->execute([(int)$target, $id]);
    respond(['ok' => true, 'pinned' => $target === '1']);

case 'labels':
    $q = db()->prepare('SELECT id,name FROM labels WHERE user_id=? ORDER BY name');
    $q->execute([$uid]);
    respond(['labels'=>$q->fetchAll()]);
case 'label_create':
    $name = post_string('name');
    if ($name === '' || text_len($name)>70) respond(['error'=>'Label must be 1–70 characters.'], 422);
    try { db()->prepare('INSERT INTO labels (user_id,name) VALUES (?,?)')->execute([$uid,$name]); }
    catch (PDOException $e) { respond(['error'=>'This label already exists.'], 409); }
    respond(['ok'=>true]);
case 'label_rename':
    $labelId = (int)($_POST['label_id'] ?? 0); $name = post_string('name');
    if ($name === '' || text_len($name)>70) respond(['error'=>'Invalid label name.'], 422);
    try { db()->prepare('UPDATE labels SET name=? WHERE id=? AND user_id=?')->execute([$name,$labelId,$uid]); }
    catch (PDOException $e) { respond(['error'=>'Label name already exists.'], 409); }
    respond(['ok'=>true]);
case 'label_delete':
    db()->prepare('DELETE FROM labels WHERE id=? AND user_id=?')->execute([(int)($_POST['label_id'] ?? 0),$uid]);
    respond(['ok'=>true]);
case 'label_attach':
    must_note($id,$uid,'owner');
    $labelId = (int)($_POST['label_id'] ?? 0);
    $q = db()->prepare('SELECT id FROM labels WHERE id=? AND user_id=?'); $q->execute([$labelId,$uid]);
    if (!$q->fetch()) respond(['error'=>'Label not found.'], 404);
    if (($_POST['attach'] ?? '1') === '1') db()->prepare('INSERT IGNORE INTO note_labels (note_id,label_id) VALUES (?,?)')->execute([$id,$labelId]);
    else db()->prepare('DELETE FROM note_labels WHERE note_id=? AND label_id=?')->execute([$id,$labelId]);
    respond(['ok'=>true]);

case 'lock':
    $mode = post_string('mode'); $old = (string)($_POST['old_password'] ?? '');
    $new = (string)($_POST['password'] ?? ''); $confirm = (string)($_POST['confirm'] ?? '');
    if (!in_array($mode,['enable','change','disable'],true)) respond(['error'=>'Invalid action.'], 422);
    if ($mode !== 'disable' && (!valid_password($new) || $new !== $confirm || str_contains($new, "\0"))) {
        respond(['error'=>'Enter the new password twice (8–72 bytes).'], 422);
    }
    must_note($id, $uid, 'owner', false);
    $db = db();
    $db->beginTransaction();
    try {
        $currentHash = lock_note_password_rows($db, $id, $uid);
        if ($mode === 'enable' && $currentHash !== null) {
            $db->rollBack();
            respond(['error'=>'Note is already locked.'], 409);
        }
        if ($mode !== 'enable') {
            if ($currentHash === null) {
                $db->rollBack();
                respond(['error'=>'Incorrect current note password.'], 403);
            }
            require_note_password($db, $id, $uid, $old, $currentHash, 'Incorrect current note password.');
        }

        $hash = null;
        if ($mode !== 'disable') {
            $others = $db->prepare('SELECT locked_hash FROM notes WHERE owner_id=? AND id<>? AND locked_hash IS NOT NULL');
            $others->execute([$uid, $id]);
            foreach ($others->fetchAll(PDO::FETCH_COLUMN) as $otherHash) {
                if (password_verify($new, $otherHash)) {
                    $db->rollBack();
                    respond(['error'=>'This password is already used by another note. Choose a different password.'], 422);
                }
            }
            $hash = password_hash($new, PASSWORD_BCRYPT);
        }

        $update = $db->prepare('UPDATE notes SET locked_hash=?,version=version+1 WHERE id=? AND owner_id=?');
        $update->execute([$hash, $id, $uid]);
        if ($update->rowCount() !== 1) {
            $db->rollBack();
            respond(['error'=>'Note not found or access denied.'], 404);
        }
        $db->prepare('DELETE FROM note_password_attempts WHERE note_id=?')->execute([$id]);
        $db->commit();
    } catch (PDOException $error) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('Note password update: ' . $error->getMessage());
        respond(['error'=>'Could not update the note password. Please try again.'], 500);
    }
    unset($_SESSION['unlocked_notes'][$id]);
    realtime_event(['type'=>'note_access_changed','note_id'=>$id]);
    respond(['ok'=>true]);
case 'unlock':
    must_note($id, $uid, 'view', false);
    $db = db();
    $db->beginTransaction();
    try {
        $hash = lock_note_password_rows($db, $id, $uid);
        must_note($id, $uid, 'view', false);
        if ($hash !== null) {
            require_note_password($db, $id, $uid, (string)($_POST['password'] ?? ''), $hash, 'Incorrect note password.');
        }
        $db->commit();
    } catch (PDOException $error) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('Note unlock: ' . $error->getMessage());
        respond(['error'=>'Could not unlock the note. Please try again.'], 500);
    }
    if ($hash !== null) {
        $_SESSION['unlocked_notes'][$id] = ['hash' => hash('sha256',$hash), 'until' => time()+600];
    }
    respond(['ok'=>true]);

case 'images_upload':
    must_note($id,$uid,'edit');
    if (!isset($_FILES['images'])) respond(['error'=>'No images selected.'],422);
    $files = $_FILES['images'];
    $limits = note_image_limits();
    if (!is_array($files['name']) || count($files['name']) > $limits['count']) {
        respond(['error' => 'Select up to ' . $limits['count'] . ' images.'], 422);
    }
    if (array_sum($files['size']) > $limits['batch_bytes']) {
        respond(['error' => 'The selected images are too large together. Split them into smaller batches.'], 413);
    }
    $uploaded = [];
    $rejected = [];
    $types = ['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif'];
    foreach ($files['name'] as $i => $name) {
        $error = $files['error'][$i];
        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE || $files['size'][$i] > $limits['file_bytes']) {
            $rejected[] = ['name' => $name, 'reason' => 'Image is too large.'];
            continue;
        }
        if ($error !== UPLOAD_ERR_OK) {
            $rejected[] = ['name' => $name, 'reason' => 'Upload did not complete.'];
            continue;
        }
        $tmp = $files['tmp_name'][$i]; $mime = (new finfo(FILEINFO_MIME_TYPE))->file($tmp);
        if (!isset($types[$mime]) || !@getimagesize($tmp)) {
            $rejected[] = ['name' => $name, 'reason' => 'Invalid image.'];
            continue;
        }
        $filename = bin2hex(random_bytes(16)) . '.' . $types[$mime];
        $path = ROOT . '/storage/uploads/' . $filename;
        if (!move_uploaded_file($tmp, $path)) {
            $rejected[] = ['name' => $name, 'reason' => 'Could not store the image.'];
            continue;
        }
        try {
            db()->prepare('INSERT INTO note_images (note_id,filename,mime) VALUES (?,?,?)')->execute([$id,$filename,$mime]);
            $uploaded[] = (int)db()->lastInsertId();
        } catch (PDOException $e) {
            @unlink($path);
            error_log('Note image insert: ' . $e->getMessage());
            $rejected[] = ['name' => $name, 'reason' => 'Could not attach the image.'];
        }
    }
    if (!$uploaded) respond(['error' => 'No images were attached.', 'rejected' => $rejected], 422);
    respond(['ok' => true, 'ids' => $uploaded, 'rejected' => $rejected]);
case 'image_delete':
    $imageId = (int)($_POST['image_id'] ?? 0);
    $q = db()->prepare('SELECT filename,note_id FROM note_images WHERE id=?'); $q->execute([$imageId]);
    $image = $q->fetch();
    if (!$image) respond(['error'=>'Image not found.'],404);
    must_note((int)$image['note_id'],$uid,'edit');
    db()->prepare('DELETE FROM note_images WHERE id=?')->execute([$imageId]);
    @unlink(ROOT . '/storage/uploads/' . basename($image['filename']));
    respond(['ok'=>true]);

case 'share_list':
    $n = must_note($id,$uid,'owner');
    respond(['shares'=>note_detail($n)['shares']]);
case 'share_add':
    must_note($id, $uid, 'owner');
    $permission = post_string('permission');
    if (!in_array($permission, ['view', 'edit'], true)) respond(['error' => 'Invalid permission.'], 422);

    $addresses = $_POST['emails'] ?? $_POST['email'] ?? '';
    if (!is_string($addresses)) respond(['error' => 'Enter valid email addresses.'], 422);
    $emails = array_unique(array_map(
        static fn(string $email): string => strtolower(trim($email)),
        explode(',', $addresses)
    ));

    $lookup = db()->prepare('SELECT id,email,display_name FROM users WHERE email=?');
    $recipients = [];
    foreach ($emails as $email) {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Enter valid email addresses.'], 422);
        $lookup->execute([$email]);
        $recipient = $lookup->fetch();
        if (!$recipient || (int)$recipient['id'] === $uid) {
            respond(['error' => 'Each address must belong to another registered user.'], 422);
        }
        $recipients[(int)$recipient['id']] = $recipient;
    }
    ksort($recipients, SORT_NUMERIC);
    $db = db();
    $share = $db->prepare('INSERT INTO note_shares (note_id,user_id,permission) VALUES (?,?,?)');
    $notify = $db->prepare('INSERT INTO notifications (user_id,message) VALUES (?,?)');
    $db->beginTransaction();
    try {
        foreach (array_keys($recipients) as $recipientId) {
            $share->execute([$id, $recipientId, $permission]);
            $notify->execute([$recipientId, $u['display_name'] . ' shared a note with you.']);
        }
        $db->commit();
    } catch (PDOException $error) {
        $db->rollBack();
        if ((int)($error->errorInfo[1] ?? 0) === 1062) {
            respond(['error' => 'This note is already shared with one of the recipients. Change their permission instead.'], 409);
        }
        error_log('Note sharing: ' . $error->getMessage());
        respond(['error' => 'Could not share this note. Please try again.'], 500);
    }
    realtime_event(['type' => 'shares_changed', 'note_id' => $id]);
    $link = absolute_url('?view=shared');
    $sender = $u['display_name'];
    $emailFailed = 0;
    foreach ($recipients as $recipient) {
        if ($link === null || !send_note_share_email($recipient['email'], $recipient['display_name'], $sender, $link)) {
            $emailFailed++;
        }
    }
    respond(['ok' => true, 'count' => count($recipients), 'email_failed' => $emailFailed]);
case 'share_update':
case 'share_revoke':
    must_note($id,$uid,'owner');
    $shareId = (int)($_POST['share_id'] ?? 0);
    $q = db()->prepare('SELECT user_id FROM note_shares WHERE id=? AND note_id=?'); $q->execute([$shareId,$id]);
    $share = $q->fetch();
    if (!$share) respond(['error'=>'Share not found.'],404);
    if ($action === 'share_revoke') db()->prepare('DELETE FROM note_shares WHERE id=?')->execute([$shareId]);
    else {
        $p = post_string('permission');
        if (!in_array($p,['view','edit'],true)) respond(['error'=>'Invalid permission.'],422);
        db()->prepare('UPDATE note_shares SET permission=? WHERE id=?')->execute([$p,$shareId]);
    }
    realtime_event(['type'=>'revoke_user','note_id'=>$id,'user_id'=>(int)$share['user_id']]);
    respond(['ok'=>true]);
case 'notifications':
    $q = db()->prepare('SELECT id,message,created_at FROM notifications WHERE user_id=? AND is_read=0 ORDER BY created_at DESC LIMIT 10');
    $q->execute([$uid]);
    respond(['notifications'=>$q->fetchAll()]);
case 'notifications_read':
    db()->prepare('UPDATE notifications SET is_read=1 WHERE user_id=?')->execute([$uid]);
    respond(['ok'=>true]);

case 'ws_token':
    $n = must_note($id,$uid,'view');
    $secret = (string)env_value('WS_SHARED_SECRET','');
    $public = (string)env_value('WS_PUBLIC_URL','');
    if ($secret === '' || $public === '') respond(['enabled'=>false]);
    $expires = time() + 50;
    if ($n['locked_hash'] !== null) {
        $expires = min($expires, (int)$_SESSION['unlocked_notes'][$id]['until']);
    }
    $data = rtrim(strtr(base64_encode(json_encode([
        'user_id'=>$uid, 'note_id'=>$id, 'expires'=>$expires,
        'lock_fp'=>hash('sha256',(string)$n['locked_hash'])
    ])),'+/','-_'),'=');
    $sig = hash_hmac('sha256',$data,$secret);
    respond(['enabled'=>true,'url'=>$public,'token'=>$data.'.'.$sig]);

default:
    respond(['error'=>'Unknown action.'],404);
}
