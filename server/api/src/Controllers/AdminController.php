<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Config;
use MindAtelier\Crypto;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class AdminController
{
    private const BLOCKED_EXTS = ['php', 'phtml', 'phar', 'svg', 'html', 'htm', 'js', 'sh'];

    public static function getSettings(PDO $pdo, array $user): void
    {
        self::assertAdmin($user);
        $cfg = Config::load();

        $encKey = (string) Database::getSetting($pdo, 'shared_gemini_key_enc', '');
        $sharedAiConfigured = $encKey !== '' && Crypto::decrypt($encKey) !== null;

        $dbPath = Config::dbFile();
        $dbBytes = is_file($dbPath) ? (int) filesize($dbPath) : 0;

        $uploadsBytes = 0;
        $uploadsDir = Config::uploadsDir();
        if (is_dir($uploadsDir)) {
            $files = @scandir($uploadsDir) ?: [];
            foreach ($files as $f) {
                if ($f === '.' || $f === '..' || $f === '.htaccess') {
                    continue;
                }
                $p = $uploadsDir . '/' . $f;
                if (is_file($p)) {
                    $uploadsBytes += (int) filesize($p);
                }
            }
        }

        $stats = [
            'users' => (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
            'maps' => (int) $pdo->query('SELECT COUNT(*) FROM maps WHERE deleted_at IS NULL')->fetchColumn(),
            'snapshots' => (int) $pdo->query('SELECT COUNT(*) FROM map_snapshots')->fetchColumn(),
            'attachments' => (int) $pdo->query('SELECT COUNT(*) FROM attachments')->fetchColumn(),
            'shares' => (int) $pdo->query('SELECT COUNT(*) FROM map_shares WHERE is_active = 1')->fetchColumn(),
            'dbBytes' => $dbBytes,
            'uploadsBytes' => $uploadsBytes,
        ];

        Http::json([
            'settings' => [
                'siteName' => (string) ($cfg['site_name'] ?? 'MindAtelier'),
                'allowRegistration' => !empty($cfg['allow_registration']),
                'embedFrameAncestors' => (string) Database::getSetting($pdo, 'embed_frame_ancestors', '*'),
                'maxUploadMb' => max(1, min(100, (int) Database::getSetting($pdo, 'max_upload_mb', 10))),
                'sharedAiConfigured' => $sharedAiConfigured,
                'sharedAiDailyLimit' => max(1, (int) Database::getSetting($pdo, 'shared_gemini_daily_limit', 50)),
                'sharedAiModel' => (string) Database::getSetting($pdo, 'shared_gemini_model', 'gemini-2.5-flash'),
            ],
            'stats' => $stats,
            'checks' => Config::envChecks(),
            'zipSupported' => class_exists(\ZipArchive::class),
        ]);
    }

    public static function updateSettings(PDO $pdo, array $user): void
    {
        self::assertAdmin($user);
        $body = Http::body();
        $cfg = Config::load();

        if (array_key_exists('siteName', $body)) {
            $siteName = trim((string) $body['siteName']) ?: 'MindAtelier';
            $cfg['site_name'] = mb_substr($siteName, 0, 80);
            Database::setSetting($pdo, 'site_name', $cfg['site_name']);
        }
        if (array_key_exists('allowRegistration', $body)) {
            $cfg['allow_registration'] = !empty($body['allowRegistration']);
            Database::setSetting($pdo, 'allow_registration', $cfg['allow_registration']);
        }
        Config::save($cfg);

        if (array_key_exists('embedFrameAncestors', $body)) {
            $ancestors = trim((string) $body['embedFrameAncestors']) ?: '*';
            if (preg_match('/[\r\n]/', $ancestors) === 1) {
                Http::error('不正な CSP 指定です。', 422);
            }
            Database::setSetting($pdo, 'embed_frame_ancestors', mb_substr($ancestors, 0, 500));
        }

        if (array_key_exists('maxUploadMb', $body) && is_numeric($body['maxUploadMb'])) {
            $mb = max(1, min(100, (int) $body['maxUploadMb']));
            Database::setSetting($pdo, 'max_upload_mb', $mb);
        }

        if (array_key_exists('sharedAiDailyLimit', $body) && is_numeric($body['sharedAiDailyLimit'])) {
            $lim = max(1, min(10000, (int) $body['sharedAiDailyLimit']));
            Database::setSetting($pdo, 'shared_gemini_daily_limit', $lim);
        }

        if (array_key_exists('sharedAiModel', $body) && is_string($body['sharedAiModel'])) {
            $model = trim($body['sharedAiModel']);
            if (preg_match('/^[a-zA-Z0-9._-]+$/', $model) === 1) {
                Database::setSetting($pdo, 'shared_gemini_model', $model);
            }
        }

        if (array_key_exists('sharedGeminiApiKey', $body) && is_string($body['sharedGeminiApiKey'])) {
            $key = trim($body['sharedGeminiApiKey']);
            if ($key === '') {
                Database::setSetting($pdo, 'shared_gemini_key_enc', '');
            } else {
                Database::setSetting($pdo, 'shared_gemini_key_enc', Crypto::encrypt($key));
            }
        }

        self::getSettings($pdo, $user);
    }

    public static function downloadBackup(PDO $pdo, array $user): never
    {
        self::assertAdmin($user);
        if (!class_exists(\ZipArchive::class)) {
            Http::error('このPHP環境では ZipArchive 拡張が利用できません。', 501);
        }

        Config::ensureDataDirectories();
        $tmpSqlite = tempnam(sys_get_temp_dir(), 'ma_db_');
        $tmpZip = tempnam(sys_get_temp_dir(), 'ma_zip_');
        if ($tmpSqlite === false || $tmpZip === false) {
            Http::error('一時ファイルの作成に失敗しました。', 500);
        }
        @unlink($tmpSqlite);
        $dbSnapPath = $tmpSqlite . '.sqlite';

        try {
            try {
                $escaped = str_replace("'", "''", $dbSnapPath);
                $pdo->exec("VACUUM INTO '{$escaped}'");
            } catch (\Throwable) {
                // Fallback for SQLite < 3.27
                copy(Config::dbFile(), $dbSnapPath);
            }

            $zip = new \ZipArchive();
            if ($zip->open($tmpZip, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
                Http::error('バックアップZipの生成に失敗しました。', 500);
            }

            $zip->addFile($dbSnapPath, 'app.sqlite');
            $zip->addFromString('backup-meta.json', json_encode([
                'version' => '1.0.0',
                'createdAt' => time(),
                'createdBy' => $user['email'],
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));

            $uploadsDir = Config::uploadsDir();
            if (is_dir($uploadsDir)) {
                $files = @scandir($uploadsDir) ?: [];
                foreach ($files as $f) {
                    if ($f === '.' || $f === '..' || $f === '.htaccess') {
                        continue;
                    }
                    $p = $uploadsDir . '/' . $f;
                    if (is_file($p)) {
                        $zip->addFile($p, 'uploads/' . $f);
                    }
                }
            }
            $zip->close();

            $filename = 'mindatelier-backup-' . date('Ymd-His') . '.zip';
            header('Content-Type: application/zip');
            header('Content-Length: ' . (string) filesize($tmpZip));
            header('X-Content-Type-Options: nosniff');
            header('Cache-Control: no-store');
            header('Content-Disposition: attachment; filename="' . $filename . '"');
            readfile($tmpZip);
        } finally {
            @unlink($dbSnapPath);
            @unlink($tmpZip);
        }
        exit;
    }

    public static function restoreBackup(PDO $pdo, array $user): void
    {
        self::assertAdmin($user);
        if (!class_exists(\ZipArchive::class)) {
            Http::error('このPHP環境では ZipArchive 拡張が利用できません。', 501);
        }

        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            Http::error('バックアップファイルが指定されていません。', 422);
        }
        $file = $_FILES['file'];
        $tmpPath = (string) ($file['tmp_name'] ?? '');
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || $tmpPath === '' || !is_uploaded_file($tmpPath)) {
            Http::error('バックアップファイルのアップロードに失敗しました。', 400);
        }

        $zip = new \ZipArchive();
        if ($zip->open($tmpPath) !== true) {
            Http::error('有効な Zip ファイルではありません。', 422);
        }

        $dbBytes = $zip->getFromName('app.sqlite');
        if (!is_string($dbBytes) || !str_starts_with($dbBytes, "SQLite format 3\0")) {
            $zip->close();
            Http::error('正当な MindAtelier バックアップ（app.sqlite）が含まれていません。', 422);
        }

        for ($i = 0; $i < $zip->numFiles; $i++) {
            $name = (string) $zip->getNameIndex($i);
            if (str_contains($name, '..') || str_starts_with($name, '/')) {
                $zip->close();
                Http::error('不正なパスを含むバックアップファイルです。', 422);
            }
        }

        Config::ensureDataDirectories();

        // Replace uploads safely
        $uploadsDir = Config::uploadsDir();
        $restoredFiles = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $name = (string) $zip->getNameIndex($i);
            if (!str_starts_with($name, 'uploads/') || str_ends_with($name, '/')) {
                continue;
            }
            $base = basename($name);
            $ext = strtolower(pathinfo($base, PATHINFO_EXTENSION));
            if ($base === '.htaccess' || in_array($ext, self::BLOCKED_EXTS, true)) {
                continue;
            }
            $content = $zip->getFromIndex($i);
            if (is_string($content)) {
                file_put_contents($uploadsDir . '/' . $base, $content);
                $restoredFiles++;
            }
        }
        $zip->close();

        // Write restored sqlite database atomically
        $destDb = Config::dbFile();
        $tmpRestoreDb = $destDb . '.restore.' . bin2hex(random_bytes(4));
        file_put_contents($tmpRestoreDb, $dbBytes, LOCK_EX);
        @unlink($destDb . '-wal');
        @unlink($destDb . '-shm');
        rename($tmpRestoreDb, $destDb);

        Http::json([
            'ok' => true,
            'restoredFiles' => $restoredFiles,
        ]);
    }

    private static function assertAdmin(array $user): void
    {
        if (($user['role'] ?? '') !== 'admin') {
            Http::error('管理者権限が必要です。', 403);
        }
    }
}
