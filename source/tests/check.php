<?php
require dirname(__DIR__) . '/app/bootstrap.php';
echo "Nếp Notes setup check\n";
echo 'PHP: ' . PHP_VERSION . "\n";
echo 'pdo_mysql: ' . (extension_loaded('pdo_mysql') ? 'OK' : 'MISSING') . "\n";
echo 'fileinfo: ' . (extension_loaded('fileinfo') ? 'OK' : 'MISSING') . "\n";
echo 'Storage writable: ' . (is_writable(ROOT . '/storage/mail') && is_writable(ROOT . '/storage/uploads') ? 'YES' : 'NO') . "\n";
if (extension_loaded('pdo_mysql')) {
    try {
        $count = db()->query('SELECT COUNT(*) FROM users')->fetchColumn();
        echo "Database: OK ({$count} users)\n";
    } catch (Throwable $e) { echo 'Database: failed. Check .env and schema.sql' . "\n"; }
}
echo 'Password bcrypt: ' . (password_verify('example-pass', password_hash('example-pass', PASSWORD_BCRYPT)) ? 'OK' : 'FAIL') . "\n";
echo 'OpenSSL: ' . (extension_loaded('openssl') ? 'OK' : 'MISSING') . "\n";
echo 'Mail driver: ' . (string)env_value('MAIL_DRIVER', 'log') . "\n";
echo 'SMTP host set: ' . ((string)env_value('SMTP_HOST', '') !== '' ? 'YES' : 'NO') . "\n";
echo 'SMTP sender set: ' . ((string)env_value('SMTP_USER', '') !== '' ? 'YES' : 'NO') . "\n";
echo 'SMTP password set: ' . ((string)env_value('SMTP_PASSWORD', '') !== '' ? 'YES' : 'NO') . "\n";
