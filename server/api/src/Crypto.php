<?php
declare(strict_types=1);

namespace MindAtelier;

final class Crypto
{
    private const CIPHER = 'aes-256-gcm';

    public static function encrypt(string $plain): string
    {
        $key = self::deriveKey();
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, self::CIPHER, $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if (!is_string($cipher)) {
            throw new \RuntimeException('暗号化に失敗しました。');
        }
        return base64_encode($iv . $tag . $cipher);
    }

    public static function decrypt(string $encoded): ?string
    {
        if ($encoded === '') {
            return null;
        }
        $raw = base64_decode($encoded, true);
        if (!is_string($raw) || strlen($raw) < 29) {
            return null;
        }
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $cipher = substr($raw, 28);
        $plain = openssl_decrypt($cipher, self::CIPHER, self::deriveKey(), OPENSSL_RAW_DATA, $iv, $tag);
        return is_string($plain) ? $plain : null;
    }

    private static function deriveKey(): string
    {
        $cfg = Config::load();
        $appKey = (string) ($cfg['app_key'] ?? '');
        if ($appKey === '') {
            throw new \RuntimeException('app_key is not initialized');
        }
        return hash('sha256', $appKey, true);
    }
}
