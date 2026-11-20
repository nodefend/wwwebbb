<?php
require dirname(__DIR__) . '/app/bootstrap.php';
if (!is_post()) { http_response_code(405); exit('Method not allowed'); }
validate_csrf();
logout_user();
header('Clear-Site-Data: "storage"');
redirect('login.php');
