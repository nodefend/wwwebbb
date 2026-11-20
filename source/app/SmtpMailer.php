<?php
declare(strict_types=1);

final class SmtpMailer {
    public static function send(string $recipient, string $subject, string $body, ?string $html = null): bool {
        $host = trim((string)env_value('SMTP_HOST', 'mail.smtp2go.com'));
        $port = (int)env_value('SMTP_PORT', '587');
        $username = trim((string)env_value('SMTP_USER', ''));
        $password = (string)env_value('SMTP_PASSWORD', '');
        $from = trim((string)env_value('MAIL_FROM', ''));
        $from = $from !== '' ? $from : $username;
        $security = strtolower(trim((string)env_value('SMTP_ENCRYPTION', 'tls')));

        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL) ||
            !filter_var($from, FILTER_VALIDATE_EMAIL) ||
            $host === '' || $port < 1 || $port > 65535 ||
            $username === '' || $password === '' ||
            !in_array($security, ['tls', 'ssl'], true)) {
            throw new RuntimeException('SMTP configuration is incomplete or invalid.');
        }

        $ssl = [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'peer_name' => $host,
            'SNI_enabled' => true,
        ];
        $caFile = trim((string)env_value('SMTP_CA_FILE', ''));
        if ($caFile !== '') $ssl['cafile'] = $caFile;
        $context = stream_context_create(['ssl' => $ssl]);
        $scheme = $security === 'ssl' ? 'ssl' : 'tcp';
        $errno = 0;
        $errstr = '';
        $stream = @stream_socket_client(
            "{$scheme}://{$host}:{$port}", $errno, $errstr, 15,
            STREAM_CLIENT_CONNECT, $context
        );
        if ($stream === false) {
            throw new RuntimeException('Could not connect to SMTP server (connection or TLS error).');
        }

        try {
            stream_set_timeout($stream, 20);
            self::expect($stream, [220]);
            self::command($stream, 'EHLO localhost', [250]);

            if ($security === 'tls') {
                self::command($stream, 'STARTTLS', [220]);
                if (@stream_socket_enable_crypto($stream, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT) !== true) {
                    throw new RuntimeException('Could not establish a verified SMTP TLS connection.');
                }
                self::command($stream, 'EHLO localhost', [250]);
            }

            self::command($stream, 'AUTH LOGIN', [334]);
            self::command($stream, base64_encode($username), [334]);
            self::command($stream, base64_encode($password), [235]);
            self::command($stream, 'MAIL FROM:<' . $from . '>', [250]);
            self::command($stream, 'RCPT TO:<' . $recipient . '>', [250, 251]);
            self::command($stream, 'DATA', [354]);

            $message = self::createMessage($from, $recipient, $subject, $body, $html);
            $message = preg_replace('/^\./m', '..', $message);
            self::write($stream, $message . "\r\n.\r\n");
            self::expect($stream, [250]);
            self::command($stream, 'QUIT', [221]);
            return true;
        } finally {
            fclose($stream);
        }
    }

    public static function createMessage(string $from, string $recipient, string $subject, string $body, ?string $html = null): string {
        $headers = [
            'From: Nep Notes <' . $from . '>',
            'To: <' . $recipient . '>',
            'Date: ' . gmdate('D, d M Y H:i:s') . ' +0000',
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>',
            'Subject: ' . $subject,
            'MIME-Version: 1.0',
        ];
        $encode = static fn(string $value): string => rtrim(chunk_split(base64_encode($value), 76, "\r\n"), "\r\n");
        if ($html === null) {
            $headers[] = 'Content-Type: text/plain; charset=UTF-8';
            $headers[] = 'Content-Transfer-Encoding: base64';
            return implode("\r\n", $headers) . "\r\n\r\n" . $encode($body);
        }
        $boundary = 'nep_' . bin2hex(random_bytes(12));
        $headers[] = 'Content-Type: multipart/alternative; boundary="' . $boundary . '"';
        return implode("\r\n", $headers) . "\r\n\r\n"
            . '--' . $boundary . "\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . $encode($body) . "\r\n"
            . '--' . $boundary . "\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . $encode($html) . "\r\n"
            . '--' . $boundary . '--';
    }

    private static function command($stream, string $line, array $expected): void {
        self::write($stream, $line . "\r\n");
        self::expect($stream, $expected);
    }

    private static function write($stream, string $data): void {
        $length = strlen($data);
        $offset = 0;
        while ($offset < $length) {
            $bytes = @fwrite($stream, substr($data, $offset));
            if ($bytes === false || $bytes === 0) {
                throw new RuntimeException('SMTP connection was interrupted.');
            }
            $offset += $bytes;
        }
    }

    private static function expect($stream, array $expected): void {
        for ($lineNumber = 0; $lineNumber < 100; $lineNumber++) {
            $line = @fgets($stream, 4096);
            if ($line === false || !preg_match('/^([0-9]{3})([ -])/', $line, $match)) {
                throw new RuntimeException('Invalid or timed-out SMTP response.');
            }
            $code = (int)$match[1];
            if ($match[2] === '-') continue;
            if (!in_array($code, $expected, true)) {
                throw new RuntimeException("SMTP server rejected the request (code {$code}).");
            }
            return;
        }
        throw new RuntimeException('SMTP server returned too many response lines.');
    }
}
