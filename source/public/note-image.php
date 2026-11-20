<?php
require dirname(__DIR__) . '/app/notes.php';
$u = require_login();
$id = filter_input(INPUT_GET,'id',FILTER_VALIDATE_INT) ?: 0;
$q = db()->prepare('SELECT id,note_id,filename,mime FROM note_images WHERE id=?');
$q->execute([$id]);
$image = $q->fetch();
if (!$image) { http_response_code(404); exit; }
$n = note_rights((int)$image['note_id'],(int)$u['id']);
if (!$n || !is_note_unlocked($n)) { http_response_code(403); exit; }
$file = ROOT . '/storage/uploads/' . basename($image['filename']);
if (!is_file($file)) { http_response_code(404); exit; }
header('Content-Type: ' . $image['mime']);
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store');
readfile($file);
