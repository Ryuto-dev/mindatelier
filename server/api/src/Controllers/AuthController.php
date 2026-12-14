<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\AccessControl;
use MindAtelier\Auth;
use MindAtelier\Config;
use MindAtelier\Crypto;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class AuthController
{
    /**
     * @param array<string, mixed> $cfg
     * @return array<string, mixed>
     */
    private static function siteInfo(PDO $pdo, array $cfg): array
    {
        $encKey = (string) Database::getSetting($pdo, 'shared_gemini_key_enc', '');
        $sharedAiEnabled = $encKey !== '' && Crypto::decrypt($encKey) !== null;
        return [
            'siteName' => (string) ($cfg['site_name'] ?? 'MindAtelier'),
            'allowRegistration' => !empty($cfg['allow_registration']),
            'sharedAiEnabled' => $sharedAiEnabled,
            'sharedAiModel' => (string) Database::getSetting($pdo, 'shared_gemini_model', 'gemini-2.5-flash'),
        ];
    }

    public static function me(): void
    {
        $installed = Config::isInstalled();
        if (!$installed) {
            Http::json([
                'installed' => false,
                'user' => null,
                'csrfToken' => Auth::csrfToken(),
                'site' => [
                    'siteName' => 'MindAtelier',
                    'allowRegistration' => false,
                    'sharedAiEnabled' => false,
                ],
            ]);
        }

        $cfg = Config::load();
        $pdo = Database::pdo();
        $user = Auth::currentUser($pdo);

        Http::json([
            'installed' => true,
            'user' => $user,
            'csrfToken' => Auth::csrfToken(),
            'site' => self::siteInfo($pdo, $cfg),
        ]);
    }

    public static function login(): void
    {
        $body = Http::body();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($email === '' || $password === '') {
            Http::error('メールアドレスとパスワードを入力してください。', 422);
        }

        $pdo = Database::pdo();
        $bucket = 'login:' . hash('sha256', $email . '|' . AccessControl::clientIp());
        AccessControl::checkRateLimit($pdo, $bucket, 15, 300);

        $stmt = $pdo->prepare('SELECT * FROM users WHERE email = ?');
        $stmt->execute([$email]);
        $row = $stmt->fetch();

        if (!is_array($row) || !password_verify($password, (string) $row['password_hash'])) {
            Http::error('メールアドレスまたはパスワードが正しくありません。', 401);
        }

        AccessControl::clearRateLimit($pdo, $bucket);
        Auth::loginUser((string) $row['id']);
        $user = Auth::currentUser($pdo);
        $cfg = Config::load();

        Http::json([
            'user' => $user,
            'csrfToken' => Auth::csrfToken(),
            'site' => self::siteInfo($pdo, $cfg),
        ]);
    }

    public static function register(): void
    {
        $cfg = Config::load();
        if (empty($cfg['allow_registration'])) {
            Http::error('現在、新規ユーザー登録は無効化されています。', 403);
        }

        $body = Http::body();
        $name = trim((string) ($body['name'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($name === '' || mb_strlen($name) > 80) {
            Http::error('表示名を入力してください（80文字以内）。', 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error('有効なメールアドレスを入力してください。', 422);
        }
        if (mb_strlen($password) < 8) {
            Http::error('パスワードは8文字以上で入力してください。', 422);
        }

        $pdo = Database::pdo();
        $exists = $pdo->prepare('SELECT id FROM users WHERE email = ?');
        $exists->execute([$email]);
        if ($exists->fetch()) {
            Http::error('このメールアドレスは既に登録されています。', 409);
        }

        $now = time();
        $userId = Database::uuid();
        $defaultPrefs = json_encode([
            'appTheme' => 'light',
            'accentColor' => '#4f46e5',
            'wheelMode' => 'trackpad',
            'uiDensity' => 'comfortable',
        ], JSON_UNESCAPED_UNICODE);

        $pdo->prepare(
            'INSERT INTO users (id, email, name, password_hash, role, avatar_color, preferences_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $userId,
            $email,
            $name,
            Auth::hashPassword($password),
            'member',
            Auth::pickAvatarColor(),
            $defaultPrefs,
            $now,
        ]);

        // Starter map for new member
        $welcomeDoc = Database::createWelcomeDocument('最初のマインドマップ');
        $mapId = Database::uuid();
        $docJson = json_encode($welcomeDoc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $plainText = Database::extractPlainText($welcomeDoc);
        $pdo->prepare(
            'INSERT INTO maps (id, owner_id, folder_id, title, document_json, plain_text, is_favorite, created_at, updated_at)
             VALUES (?, ?, NULL, ?, ?, ?, 0, ?, ?)'
        )->execute([$mapId, $userId, '最初のマインドマップ', $docJson, $plainText, $now, $now]);
        Database::syncFts($pdo, $mapId, '最初のマインドマップ', $plainText);

        Auth::loginUser($userId);

        Http::json([
            'user' => Auth::currentUser($pdo),
            'csrfToken' => Auth::csrfToken(),
            'site' => self::siteInfo($pdo, $cfg),
        ], 201);
    }

    public static function logout(): void
    {
        Auth::logout();
        Http::json([
            'ok' => true,
            'csrfToken' => Auth::csrfToken(),
        ]);
    }

    public static function updatePreferences(PDO $pdo, array $user): void
    {
        $body = Http::body();
        $current = is_array($user['preferences']) ? $user['preferences'] : [];
        $allowedKeys = ['appTheme', 'accentColor', 'wheelMode', 'uiDensity', 'tutorialCompleted'];
        foreach ($allowedKeys as $key) {
            if (array_key_exists($key, $body)) {
                $current[$key] = $body[$key];
            }
        }

        $pdo->prepare('UPDATE users SET preferences_json = ? WHERE id = ?')
            ->execute([json_encode($current, JSON_UNESCAPED_UNICODE), $user['id']]);

        Http::json(['preferences' => $current]);
    }
}
