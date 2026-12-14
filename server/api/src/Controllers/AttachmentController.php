<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Config;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class AttachmentController
{
    private const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

    /** @var array<string, array{ext: string, isImage: bool}> */
    private const ALLOWED_MIMES = [
        'image/png' => ['ext' => 'png', 'isImage' => true],
        'image/jpeg' => ['ext' => 'jpg', 'isImage' => true],
        'image/webp' => ['ext' => 'webp', 'isImage' => true],
        'image/gif' => ['ext' => 'gif', 'isImage' => true],
        'application/pdf' => ['ext' => 'pdf', 'isImage' => false],
        'text/plain' => ['ext' => 'txt', 'isImage' => false],
        'text/markdown' => ['ext' => 'md', 'isImage' => false],
        'text/csv' => ['ext' => 'csv', 'isImage' => false],
        'application/zip' => ['ext' => 'zip', 'isImage' => false],
        'application/x-zip-compressed' => ['ext' => 'zip', 'isImage' => false],
    ];

    public static function upload(PDO $pdo, array $user, string $mapId): void
    {
        $chk = $pdo->prepare('SELECT id FROM maps WHERE id = ? AND owner_id = ?');
        $chk->execute([$mapId, $user['id']]);
        if (!$chk->fetch()) {
            Http::error('プロジェクトが見つかりません。', 404);
        }

        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            Http::error('ファイルが指定されていません。', 422);
        }

        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Http::error('ファイルのアップロードに失敗しました。', 400);
        }

        $maxMb = max(1, min(100, (int) Database::getSetting($pdo, 'max_upload_mb', 10)));
        $maxBytes = $maxMb * 1024 * 1024;
        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > $maxBytes) {
            Http::error("ファイルサイズは{$maxMb}MB以下にしてください。", 422);
        }

        $tmpPath = (string) ($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
            Http::error('不正なアップロードリクエストです。', 400);
        }

        $origName = basename((string) ($file['name'] ?? 'file'));
        $origExt = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (in_array($origExt, ['php', 'phtml', 'phar', 'svg', 'html', 'htm', 'js', 'sh'], true)) {
            Http::error('セキュリティ上この拡張子はアップロードできません。', 422);
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $detectedMime = strtolower((string) $finfo->file($tmpPath));

        // Plain-text markdown/csv files often sniff as text/plain
        if (!isset(self::ALLOWED_MIMES[$detectedMime])) {
            Http::error('許可されていないファイル形式です（PNG/JPG/WEBP/GIF/PDF/TXT/MD/CSV/ZIPのみ対応）。', 422);
        }

        $meta = self::ALLOWED_MIMES[$detectedMime];
        $ext = $meta['ext'];
        if ($detectedMime === 'text/plain' && in_array($origExt, ['md', 'csv'], true)) {
            $ext = $origExt;
            $detectedMime = $origExt === 'md' ? 'text/markdown' : 'text/csv';
        }

        $nodeId = trim((string) ($_POST['nodeId'] ?? ''));
        if ($nodeId === '') {
            Http::error('nodeId が必要です。', 422);
        }

        Config::ensureDataDirectories();
        self::ensureUploadsHtaccess();

        $attId = Database::uuid();
        $storedName = $attId . '.' . $ext;
        $destPath = Config::uploadsDir() . '/' . $storedName;

        if (!move_uploaded_file($tmpPath, $destPath)) {
            Http::error('ファイルの保存に失敗しました。', 500);
        }
        @chmod($destPath, 0644);

        $now = time();
        $pdo->prepare(
            'INSERT INTO attachments (id, map_id, node_id, uploader_id, stored_name, orig_name, mime, size, is_image, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $attId,
            $mapId,
            $nodeId,
            $user['id'],
            $storedName,
            mb_substr($origName, 0, 180),
            $detectedMime,
            $size,
            $meta['isImage'] ? 1 : 0,
            $now,
        ]);

        Http::json([
            'attachment' => [
                'id' => $attId,
                'name' => mb_substr($origName, 0, 180),
                'mime' => $detectedMime,
                'size' => $size,
                'isImage' => $meta['isImage'],
            ],
        ], 201);
    }

    public static function download(PDO $pdo, array $user, string $mapId, string $attId): never
    {
        $stmt = $pdo->prepare(
            'SELECT a.*
             FROM attachments a
             INNER JOIN maps m ON m.id = a.map_id
             WHERE a.id = ? AND a.map_id = ? AND m.owner_id = ?'
        );
        $stmt->execute([$attId, $mapId, $user['id']]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('添付ファイルが見つかりません。', 404);
        }

        $filePath = Config::uploadsDir() . '/' . basename((string) $row['stored_name']);
        if (!is_file($filePath)) {
            Http::error('ファイル実体が見つかりません。', 404);
        }

        self::serveAttachmentRow($row);
    }

    /**
     * @param array<string, mixed> $row
     */
    public static function serveAttachmentRow(array $row): never
    {
        $filePath = Config::uploadsDir() . '/' . basename((string) $row['stored_name']);
        if (!is_file($filePath)) {
            Http::error('ファイル実体が見つかりません。', 404);
        }

        $isImage = ((int) $row['is_image']) === 1;
        $origName = str_replace(['"', "\r", "\n"], '', (string) $row['orig_name']);
        $disposition = $isImage ? 'inline' : 'attachment';

        header('Content-Type: ' . (string) $row['mime']);
        header('Content-Length: ' . (string) filesize($filePath));
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, max-age=3600');
        header("Content-Disposition: {$disposition}; filename=\"{$origName}\"; filename*=UTF-8''" . rawurlencode($origName));
        readfile($filePath);
        exit;
    }

    public static function delete(PDO $pdo, array $user, string $mapId, string $attId): void
    {
        $stmt = $pdo->prepare(
            'SELECT a.id, a.stored_name
             FROM attachments a
             INNER JOIN maps m ON m.id = a.map_id
             WHERE a.id = ? AND a.map_id = ? AND m.owner_id = ?'
        );
        $stmt->execute([$attId, $mapId, $user['id']]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('添付ファイルが見つかりません。', 404);
        }

        $filePath = Config::uploadsDir() . '/' . basename((string) $row['stored_name']);
        if (is_file($filePath)) {
            @unlink($filePath);
        }

        $pdo->prepare('DELETE FROM attachments WHERE id = ?')->execute([$attId]);
        Http::json(['ok' => true]);
    }

    private static function ensureUploadsHtaccess(): void
    {
        $htaccess = Config::uploadsDir() . '/.htaccess';
        if (is_file($htaccess)) {
            return;
        }
        $content = <<<'HTACCESS'
<IfModule mod_authz_core.c>
    Require all denied
</IfModule>
<IfModule !mod_authz_core.c>
    Order allow,deny
    Deny from all
</IfModule>
<IfModule mod_php.c>
    php_flag engine off
</IfModule>
<IfModule mod_php8.c>
    php_flag engine off
</IfModule>
HTACCESS;
        @file_put_contents($htaccess, $content . "\n");
    }
}
