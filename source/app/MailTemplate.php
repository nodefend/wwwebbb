<?php
declare(strict_types=1);

final class MailTemplate {
    public static function render(string $name, string $purpose, string $link): string {
        $isActivation = $purpose === 'activate';
        $title = $isActivation ? 'Verify your email address' : 'Reset your password';
        $subtitle = $isActivation
            ? 'Confirm your email to finish setting up your Nếp Notes account.'
            : 'Use the button below to choose a new password for your account.';
        $action = $isActivation ? 'Verify email' : 'Reset password';
        $expiry = $isActivation ? 'This link expires in 24 hours.' : 'This link expires in 30 minutes.';
        return self::layout($name, $title, $subtitle, $action, $link, $expiry . ' If you did not request this, you can ignore this email.');
    }

    public static function renderShare(string $name, string $sender, string $link): string {
        $sender = htmlspecialchars($sender, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        return self::layout(
            $name,
            'A note was shared with you',
            $sender . ' shared a note with you on Nếp Notes.',
            'Open shared notes',
            $link,
            'Sign in with this email address to access the note in Shared notes.'
        );
    }

    private static function layout(string $name, string $title, string $subtitle, string $action, string $link, string $footer): string {
        $name = htmlspecialchars($name, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $safeLink = htmlspecialchars($link, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        return '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
            . '<body style="margin:0;padding:36px 14px;background:#f6f7f9;color:#222c3a;font-family:Arial,Helvetica,sans-serif">'
            . '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;background:#fff;border:1px solid #e6e9ed;border-radius:12px">'
            . '<tr><td style="padding:30px 35px 18px;font-size:21px;font-weight:bold;color:#222c3a">Nếp Notes</td></tr>'
            . '<tr><td style="padding:0 35px 32px">'
            . '<h1 style="font-size:27px;line-height:1.25;margin:18px 0;color:#222c3a">' . $title . '</h1>'
            . '<p style="font-size:15px;line-height:1.7;margin:0 0 16px">Hi ' . $name . ',</p>'
            . '<p style="font-size:15px;line-height:1.7;margin:0 0 28px">' . $subtitle . '</p>'
            . '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#243041" style="border-radius:7px">'
            . '<a href="' . $safeLink . '" style="display:inline-block;color:#fff;text-decoration:none;font-size:15px;font-weight:bold;padding:15px 24px">' . $action . '</a>'
            . '</td></tr></table>'
            . '<p style="font-size:13px;color:#677384;line-height:1.6;margin:28px 0 8px">' . $footer . '</p>'
            . '<p style="font-size:12px;color:#687789;line-height:1.6;margin:18px 0 5px">If the button does not work, copy this link into your browser:</p>'
            . '<p style="overflow-wrap:anywhere;word-break:break-word;font-size:12px;line-height:1.6;margin:0;color:#536171"><a style="color:#32435c" href="' . $safeLink . '">' . $safeLink . '</a></p>'
            . '</td></tr></table><p style="text-align:center;margin:21px auto;font-size:12px;color:#83909e">Nếp Notes · Your personal workspace</p></body></html>';
    }
}
