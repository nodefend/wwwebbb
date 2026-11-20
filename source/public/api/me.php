<?php
require dirname(__DIR__, 2) . '/app/bootstrap.php';
$u = api_user();
respond(['user' => [
    'id' => (int)$u['id'], 'email' => $u['email'], 'display_name' => $u['display_name'],
    'email_verified' => (bool)$u['email_verified_at'], 'avatar_url' => $u['avatar_filename'] ? url('avatar.php?id=' . $u['id']) : null,
    'preferences' => user_prefs((int)$u['id'])
]]);
