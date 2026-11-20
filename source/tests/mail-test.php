<?php
declare(strict_types=1);
require dirname(__DIR__) . '/app/bootstrap.php';
require_once ROOT . '/app/SmtpMailer.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$recipient = trim((string)env_value('SMTP_TEST_TO', env_value('MAIL_FROM', '')));
if (strtolower((string)env_value('MAIL_DRIVER', '')) !== 'smtp' ||
    !filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Configure MAIL_DRIVER=smtp, MAIL_FROM, SMTP_USER and SMTP_PASSWORD in .env first.\n");
    exit(1);
}

try {
    SmtpMailer::send(
        $recipient,
        'Nep Notes - SMTP connection test',
        "Your SMTP mail settings are working.\n\nNep Notes"
    );
    echo "Test email accepted by the SMTP server. Check your inbox and spam folder.\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Mail test failed: ' . $e->getMessage() . "\n");
    exit(1);
}
