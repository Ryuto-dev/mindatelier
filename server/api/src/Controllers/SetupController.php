<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Auth;
use MindAtelier\Config;
use MindAtelier\Database;
use MindAtelier\Http;

final class SetupController
{
    public static function status(): void
    {
        $installed = Config::isInstalled();
        $siteName = 'MindAtelier';
        if ($installed) {
            $cfg = Config::load();
            $siteName = (string) ($cfg['site_name'] ?? 'MindAtelier');
        }
        Http::json([
            'installed' => $installed,
            'checks' => Config::envChecks(),
            'siteName' => $siteName,
        ]);
    }

    public static function complete(): void
    {
        if (Config::isInstalled()) {
            Http::error('既にセットアップ済みです。', 409);
        }

        foreach (Config::envChecks() as $check) {
            if (!empty($check['required']) && empty($check['ok'])) {
                Http::error('サーバー要件を満たしていません: ' . $check['label'], 400);
            }
        }

        $body = Http::body();
        $siteName = trim((string) ($body['siteName'] ?? 'MindAtelier'));
        if ($siteName === '') {
            $siteName = 'MindAtelier';
        }
        $name = trim((string) ($body['name'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');
        $allowRegistration = !empty($body['allowRegistration']);

        if ($name === '' || mb_strlen($name) > 80) {
            Http::error('表示名を入力してください（80文字以内）。', 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error('有効なメールアドレスを入力してください。', 422);
        }
        if (mb_strlen($password) < 8) {
            Http::error('パスワードは8文字以上で入力してください。', 422);
        }

        Config::save([
            'site_name' => $siteName,
            'allow_registration' => $allowRegistration,
            'app_key' => bin2hex(random_bytes(32)),
            'installed_at' => time(),
        ]);

        $pdo = Database::pdo();
        Database::migrate($pdo);

        $now = time();
        $userId = Database::uuid();
        $avatarColor = Auth::pickAvatarColor();
        $defaultPrefs = json_encode([
            'appTheme' => 'light',
            'accentColor' => '#4f46e5',
            'wheelMode' => 'trackpad',
            'uiDensity' => 'comfortable',
        ], JSON_UNESCAPED_UNICODE);

        $stmt = $pdo->prepare(
            'INSERT INTO users (id, email, name, password_hash, role, avatar_color, preferences_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $userId,
            $email,
            $name,
            Auth::hashPassword($password),
            'admin',
            $avatarColor,
            $defaultPrefs,
            $now,
        ]);

        // Save initial settings
        $setStmt = $pdo->prepare('INSERT OR REPLACE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)');
        $setStmt->execute(['site_name', json_encode($siteName, JSON_UNESCAPED_UNICODE), $now]);
        $setStmt->execute(['allow_registration', json_encode($allowRegistration), $now]);

        // Create default folder & welcome map
        $folderId = Database::uuid();
        $pdo->prepare('INSERT INTO folders (id, owner_id, parent_id, name, sort_order, created_at, updated_at) VALUES (?, ?, NULL, ?, 0, ?, ?)')
            ->execute([$folderId, $userId, 'スターター', $now, $now]);

        $welcomeDoc = Database::createWelcomeDocument('MindAtelier へようこそ');
        $welcomeMapId = Database::uuid();
        $docJson = json_encode($welcomeDoc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $plainText = Database::extractPlainText($welcomeDoc);

        $pdo->prepare(
            'INSERT INTO maps (id, owner_id, folder_id, title, document_json, plain_text, thumbnail_svg, is_favorite, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)'
        )->execute([$welcomeMapId, $userId, $folderId, 'MindAtelier へようこそ', $docJson, $plainText, $now, $now]);

        Database::syncFts($pdo, $welcomeMapId, 'MindAtelier へようこそ', $plainText);

        Auth::loginUser($userId);
        $user = Auth::currentUser($pdo);

        Http::json([
            'user' => $user,
            'csrfToken' => Auth::csrfToken(),
            'welcomeMapId' => $welcomeMapId,
            'site' => [
                'siteName' => $siteName,
                'allowRegistration' => $allowRegistration,
            ],
        ], 201);
    }
}
