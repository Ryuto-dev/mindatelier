<?php
declare(strict_types=1);

namespace MindAtelier;

use PDO;

final class AccessControl
{
    public const RANKS = [
        'observer' => 1,
        'viewer' => 2,
        'commenter' => 3,
        'editor' => 4,
        'owner' => 5,
    ];

    public static function hasRank(string $actual, string $required): bool
    {
        return (self::RANKS[$actual] ?? 0) >= (self::RANKS[$required] ?? 99);
    }

    public static function clientIp(): string
    {
        return (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    }

    public static function checkRateLimit(PDO $pdo, string $bucketKey, int $maxAttempts, int $windowSec): void
    {
        $now = time();
        $stmt = $pdo->prepare('SELECT attempts, reset_at FROM rate_limits WHERE bucket_key = ?');
        $stmt->execute([$bucketKey]);
        $row = $stmt->fetch();

        if (!is_array($row) || (int) $row['reset_at'] <= $now) {
            $pdo->prepare('INSERT OR REPLACE INTO rate_limits (bucket_key, attempts, reset_at) VALUES (?, 1, ?)')
                ->execute([$bucketKey, $now + $windowSec]);
            return;
        }

        $attempts = (int) $row['attempts'] + 1;
        if ($attempts > $maxAttempts) {
            Http::error('試行回数が上限に達しました。しばらく待ってから再試行してください。', 429);
        }

        $pdo->prepare('UPDATE rate_limits SET attempts = ? WHERE bucket_key = ?')
            ->execute([$attempts, $bucketKey]);
    }

    public static function clearRateLimit(PDO $pdo, string $bucketKey): void
    {
        $pdo->prepare('DELETE FROM rate_limits WHERE bucket_key = ?')->execute([$bucketKey]);
    }

    public static function providedSharePassword(?string $explicit = null): ?string
    {
        if ($explicit !== null && $explicit !== '') {
            return $explicit;
        }
        $hdr = $_SERVER['HTTP_X_SHARE_PASSWORD'] ?? '';
        if (is_string($hdr) && $hdr !== '') {
            return $hdr;
        }
        return null;
    }

    /**
     * @return array{permission: string, map: array<string, mixed>, share: ?array<string, mixed>}
     */
    public static function resolveMapAccess(
        PDO $pdo,
        string $mapId,
        ?array $user,
        ?string $shareToken = null,
        ?string $sharePassword = null
    ): array {
        $stmt = $pdo->prepare('SELECT * FROM maps WHERE id = ? AND deleted_at IS NULL');
        $stmt->execute([$mapId]);
        $map = $stmt->fetch();
        if (!is_array($map)) {
            Http::error('プロジェクトが見つかりません。', 404);
        }

        if ($user !== null && (string) $map['owner_id'] === (string) $user['id']) {
            return [
                'permission' => 'owner',
                'map' => $map,
                'share' => null,
            ];
        }

        if ($shareToken !== null && $shareToken !== '') {
            $resolved = self::resolveByToken($pdo, $shareToken, $sharePassword);
            if ((string) $resolved['map']['id'] === $mapId) {
                return $resolved;
            }
        }

        Http::error('アクセス権限がありません。', 403);
    }

    /**
     * @return array{permission: string, map: array<string, mixed>, share: array<string, mixed>}
     */
    public static function resolveByToken(
        PDO $pdo,
        string $token,
        ?string $password = null
    ): array {
        $stmt = $pdo->prepare('SELECT * FROM map_shares WHERE token = ?');
        $stmt->execute([$token]);
        $share = $stmt->fetch();

        if (!is_array($share) || ((int) $share['is_active']) !== 1) {
            Http::error('この共有リンクは無効または失効しています。', 404);
        }

        if ($share['expires_at'] !== null && (int) $share['expires_at'] < time()) {
            Http::error('この共有リンクは有効期限切れです。', 410);
        }

        $mapStmt = $pdo->prepare('SELECT * FROM maps WHERE id = ? AND deleted_at IS NULL');
        $mapStmt->execute([(string) $share['map_id']]);
        $map = $mapStmt->fetch();
        if (!is_array($map)) {
            Http::error('対象プロジェクトが見つかりません。', 404);
        }

        $passHash = $share['password_hash'] ?? null;
        if (is_string($passHash) && $passHash !== '') {
            Auth::startSession();
            $unlockedMap = $_SESSION['unlocked_shares'] ?? [];
            $sessionHash = is_array($unlockedMap) ? ($unlockedMap[$token] ?? null) : null;
            $provided = self::providedSharePassword($password);

            if ($sessionHash === $passHash) {
                // Already unlocked in current session with matching hash
            } elseif ($provided !== null) {
                $bucket = 'share_pw:' . hash('sha256', $token . '|' . self::clientIp());
                self::checkRateLimit($pdo, $bucket, 12, 300);
                if (!password_verify($provided, $passHash)) {
                    Http::error('パスワードが正しくありません。', 401, ['passwordRequired' => true]);
                }
                self::clearRateLimit($pdo, $bucket);
                if (!is_array($_SESSION['unlocked_shares'] ?? null)) {
                    $_SESSION['unlocked_shares'] = [];
                }
                $_SESSION['unlocked_shares'][$token] = $passHash;
            } else {
                Http::error('このリンクの閲覧にはパスワードが必要です。', 401, ['passwordRequired' => true]);
            }
        }

        $perm = (string) ($share['permission'] ?? 'viewer');
        if (!isset(self::RANKS[$perm]) || $perm === 'owner') {
            $perm = 'viewer';
        }

        return [
            'permission' => $perm,
            'map' => $map,
            'share' => $share,
        ];
    }
}
