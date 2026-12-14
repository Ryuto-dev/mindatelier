<?php
declare(strict_types=1);

namespace MindAtelier;

use PDO;

final class Auth
{
    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }

        Config::ensureDataDirectories();
        $sessionsDir = Config::sessionsDir();
        if (is_dir($sessionsDir) && is_writable($sessionsDir)) {
            session_save_path($sessionsDir);
        }

        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (($_SERVER['SERVER_PORT'] ?? '') === '443');

        session_name('MINDATELIER_SID');
        session_set_cookie_params([
            'lifetime' => 60 * 60 * 24 * 14,
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        ini_set('session.use_strict_mode', '1');
        session_start();
    }

    public static function csrfToken(): string
    {
        self::startSession();
        if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    public static function loginUser(string $userId): void
    {
        self::startSession();
        session_regenerate_id(true);
        $_SESSION['user_id'] = $userId;
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    public static function logout(): void
    {
        self::startSession();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 42000,
                'path' => $params['path'] ?? '/',
                'secure' => (bool) ($params['secure'] ?? false),
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
        }
        session_destroy();
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function currentUser(PDO $pdo): ?array
    {
        self::startSession();
        $userId = $_SESSION['user_id'] ?? null;
        if (!is_string($userId) || $userId === '') {
            return null;
        }

        $stmt = $pdo->prepare('SELECT id, email, name, role, avatar_color, preferences_json, created_at FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            unset($_SESSION['user_id']);
            return null;
        }

        return self::formatUser($row);
    }

    /**
     * @return array<string, mixed>
     */
    public static function requireUser(PDO $pdo): array
    {
        $user = self::currentUser($pdo);
        if ($user === null) {
            Http::error('Authentication required', 401);
        }
        return $user;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function formatUser(array $row): array
    {
        $prefs = json_decode((string) ($row['preferences_json'] ?? '{}'), true);
        return [
            'id' => (string) $row['id'],
            'email' => (string) $row['email'],
            'name' => (string) $row['name'],
            'role' => (string) $row['role'],
            'avatarColor' => (string) $row['avatar_color'],
            'preferences' => is_array($prefs) ? $prefs : (object) [],
            'createdAt' => (int) $row['created_at'],
        ];
    }

    public static function hashPassword(string $password): string
    {
        if (defined('PASSWORD_ARGON2ID')) {
            return password_hash($password, PASSWORD_ARGON2ID);
        }
        return password_hash($password, PASSWORD_BCRYPT);
    }

    public static function pickAvatarColor(): string
    {
        $palette = ['#4f46e5', '#0284c7', '#059669', '#d97706', '#e11d48', '#7c3aed', '#0d9488'];
        return $palette[random_int(0, count($palette) - 1)];
    }
}
