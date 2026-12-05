<?php
require_once __DIR__ . '/bootstrap.php';

function send_note_share_email(string $email, string $name, string $sender, string $link): bool {
    $subject = 'A note was shared with you - Nep Notes';
    $text = "Hi {$name},\n\n{$sender} shared a note with you on Nếp Notes.\n\n"
        . "Sign in with this email address to access the note in Shared notes:\n{$link}\n\nNep Notes";
    return deliver_mail($email, $subject, $text, fn() => MailTemplate::renderShare($name, $sender, $link));
}

function note_image_limits(): array {
    $bytes = static function (string $setting): int {
        if (!preg_match('/^(\d+)\s*([KMG]?)$/i', trim((string)ini_get($setting)), $parts)) return 0;
        $scale = ['' => 1, 'K' => 1024, 'M' => 1024 ** 2, 'G' => 1024 ** 3];
        return (int)$parts[1] * $scale[strtoupper($parts[2])];
    };
    $request = $bytes('post_max_size');
    $batch = $request > 0 ? min(20 * 1024 ** 2, max(0, $request - 65536)) : 20 * 1024 ** 2;
    $file = $bytes('upload_max_filesize');
    return [
        'count' => 10,
        'file_bytes' => min($batch, $file > 0 ? $file : 5 * 1024 ** 2, 5 * 1024 ** 2),
        'batch_bytes' => $batch,
        'request_bytes' => $request,
    ];
}

function note_rights(int $noteId, int $userId): ?array {
    $s = db()->prepare('SELECT n.*,u.display_name AS owner_name,u.email AS owner_email, s.permission AS shared_permission, s.created_at AS shared_at
        FROM notes n JOIN users u ON u.id=n.owner_id
        LEFT JOIN note_shares s ON s.note_id=n.id AND s.user_id=?
        WHERE n.id=? LIMIT 1');
    $s->execute([$userId, $noteId]);
    $n = $s->fetch();
    if (!$n) return null;
    if ((int)$n['owner_id'] === $userId) $n['permission'] = 'owner';
    elseif ($n['shared_permission']) $n['permission'] = $n['shared_permission'];
    else return null;
    return $n;
}
function is_note_unlocked(array $note): bool {
    if ($note['locked_hash'] === null) return true;
    $id = (int)$note['id'];
    $entry = $_SESSION['unlocked_notes'][$id] ?? null;
    return is_array($entry) && (int)($entry['until'] ?? 0) > time()
        && hash_equals((string)($entry['hash'] ?? ''), hash('sha256', (string)$note['locked_hash']));
}
function must_note(int $id, int $uid, string $right = 'view', bool $requireUnlock = true): array {
    $n = note_rights($id, $uid);
    if (!$n) respond(['error' => 'Note not found or access denied.'], 404);
    if ($right === 'owner' && $n['permission'] !== 'owner') respond(['error' => 'Only the owner can do this.'], 403);
    if ($right === 'edit' && !in_array($n['permission'], ['edit','owner'], true)) respond(['error' => 'You only have view permission.'], 403);
    if ($requireUnlock && !is_note_unlocked($n)) respond(['error' => 'This note is locked. Enter the password first.', 'locked' => true], 423);
    return $n;
}

function lock_note_password_rows(PDO $db, int $id, int $uid): ?string {
    // Keep the account-before-note order for all password operations.
    $account = $db->prepare('SELECT id FROM users WHERE id=? FOR UPDATE');
    $account->execute([$uid]);
    $account->closeCursor();

    $note = $db->prepare('SELECT locked_hash FROM notes WHERE id=? FOR UPDATE');
    $note->execute([$id]);
    $row = $note->fetch();
    $note->closeCursor();
    if (!$row) respond(['error' => 'Note not found or access denied.'], 404);
    return $row['locked_hash'];
}

// The caller holds the note row lock. Commit failed attempts before returning an error.
function require_note_password(PDO $db, int $id, int $uid, string $password, string $hash, string $incorrectMessage): void {
    $maxFailures = 5;
    $windowSeconds = 900;
    $lookup = $db->prepare('SELECT failed_attempts, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), expires_at) AS seconds_left
        FROM note_password_attempts WHERE note_id=? AND user_id=?');
    $lookup->execute([$id, $uid]);
    $attempt = $lookup->fetch();
    $secondsLeft = max(0, (int)($attempt['seconds_left'] ?? 0));
    $failures = $secondsLeft > 0 ? (int)$attempt['failed_attempts'] : 0;

    if ($failures >= $maxFailures) {
        $db->commit();
        note_password_wait($secondsLeft);
    }
    if (password_verify($password, $hash)) {
        if ($attempt) {
            $db->prepare('DELETE FROM note_password_attempts WHERE note_id=? AND user_id=?')->execute([$id, $uid]);
        }
        return;
    }

    $failures++;
    $secondsLeft = $failures === 1 || $failures === $maxFailures ? $windowSeconds : $secondsLeft;
    $save = $db->prepare('INSERT INTO note_password_attempts (note_id, user_id, failed_attempts, expires_at)
        VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))
        ON DUPLICATE KEY UPDATE failed_attempts=?, expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND)');
    $save->execute([$id, $uid, $failures, $secondsLeft, $failures, $secondsLeft]);
    $db->commit();
    if ($failures === $maxFailures) note_password_wait($secondsLeft);
    respond(['error' => $incorrectMessage], 403);
}

function note_password_wait(int $seconds): never {
    $minutes = (int)ceil($seconds / 60);
    $unit = $minutes === 1 ? 'minute' : 'minutes';
    header('Retry-After: ' . $seconds);
    respond([
        'error' => "Too many incorrect note password attempts. Try again in {$minutes} {$unit}.",
        'code' => 'note_password_rate_limited',
        'retry_after' => $seconds,
    ], 429);
}

function note_preview(array $n, bool $includeProtectedContent = false): array {
    $locked = $n['locked_hash'] !== null;
    $open = is_note_unlocked($n);
    $showContent = !$locked || ($includeProtectedContent && $open);
    return [
        'id' => (int)$n['id'],
        'title' => $showContent ? $n['title'] : 'Locked note',
        'content' => $showContent ? $n['content'] : '',
        'color' => $n['color'],
        'locked' => $locked,
        'unlocked' => $open,
        'pinned' => $n['pinned_at'] !== null,
        'updated_at' => $n['updated_at'],
        'created_at' => $n['created_at'],
        'version' => (int)$n['version'],
        'permission' => $n['permission'],
        'owner_name' => $n['owner_name'],
        'owner_email' => $n['owner_email'],
        'shared_at' => $n['shared_at'],
        'image_count' => (int)($n['image_count'] ?? 0),
        'share_count' => (int)($n['share_count'] ?? 0),
        'labels' => [],
    ];
}
function get_labels(int $userId, int $noteId): array {
    $q = db()->prepare('SELECT l.id,l.name FROM labels l INNER JOIN note_labels nl ON nl.label_id=l.id WHERE nl.note_id=? AND l.user_id=? ORDER BY l.name');
    $q->execute([$noteId, $userId]);
    return $q->fetchAll();
}
function note_detail(array $n): array {
    $output = note_preview($n, includeProtectedContent: true);
    $q = db()->prepare('SELECT id FROM note_images WHERE note_id=? ORDER BY id');
    $q->execute([$n['id']]);
    $output['images'] = array_map(fn($x) => ['id' => (int)$x['id'], 'url' => '/note-image.php?id=' . $x['id']], $q->fetchAll());
    if ($n['permission'] === 'owner') {
        $s = db()->prepare('SELECT s.id,s.permission,s.created_at,u.email,u.display_name FROM note_shares s JOIN users u ON u.id=s.user_id WHERE s.note_id=? ORDER BY s.created_at');
        $s->execute([$n['id']]);
        $output['shares'] = $s->fetchAll();
        $output['labels'] = get_labels((int)$n['owner_id'], (int)$n['id']);
    } else $output['shares'] = [];
    return $output;
}
function realtime_event(array $payload): void {
    $url = trim((string)env_value('WS_INTERNAL_URL', ''));
    $secret = (string)env_value('WS_SHARED_SECRET', '');
    if ($url === '' || $secret === '') return;
    $context = stream_context_create(['http' => [
        'method' => 'POST', 'timeout' => 1.2, 'ignore_errors' => true,
        'header' => "Content-Type: application/json\r\nX-Internal-Secret: {$secret}\r\n",
        'content' => json_encode($payload),
    ]]);
    @file_get_contents(rtrim($url, '/') . '/event', false, $context);
}
