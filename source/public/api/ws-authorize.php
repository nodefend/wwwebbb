<?php
require dirname(__DIR__,2) . '/app/notes.php';
$secret = (string)env_value('WS_SHARED_SECRET','');
$header = (string)($_SERVER['HTTP_X_INTERNAL_SECRET'] ?? '');
if ($secret === '' || !hash_equals($secret,$header)) respond(['allowed'=>false],403);
$userId = (int)($_GET['user_id'] ?? 0);
$noteId = (int)($_GET['note_id'] ?? 0);
$n = $noteId && $userId ? note_rights($noteId,$userId) : null;
$expectedFingerprint = hash('sha256', (string)($n['locked_hash'] ?? ''));
$fingerprint = (string)($_GET['lock_fp'] ?? '');
$allowed = $n && hash_equals($expectedFingerprint, $fingerprint);
respond([
    'allowed' => $allowed,
    'can_edit' => $allowed && in_array($n['permission'], ['owner', 'edit'], true)
]);

