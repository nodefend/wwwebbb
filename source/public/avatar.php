<?php
require dirname(__DIR__) . '/app/bootstrap.php';
require_login();
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT) ?: 0;
$stmt = db()->prepare('SELECT avatar_filename,avatar_mime FROM users WHERE id=?');
$stmt->execute([$id]);
$avatar = $stmt->fetch();
if (!$avatar || !$avatar['avatar_filename']) { http_response_code(404); exit; }
$path = ROOT . '/storage/uploads/' . basename($avatar['avatar_filename']);
if (!is_file($path)) { http_response_code(404); exit; }
header('Content-Type: ' . $avatar['avatar_mime']);
header('Content-Length: ' . filesize($path));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=3600');
readfile($path);
