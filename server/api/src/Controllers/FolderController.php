<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class FolderController
{
    public static function index(PDO $pdo, array $user): void
    {
        $stmt = $pdo->prepare(
            'SELECT id, parent_id, name, sort_order, created_at, updated_at
             FROM folders
             WHERE owner_id = ?
             ORDER BY sort_order ASC, created_at ASC'
        );
        $stmt->execute([$user['id']]);
        $rows = $stmt->fetchAll();

        $folders = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'parentId' => $r['parent_id'] !== null ? (string) $r['parent_id'] : null,
            'name' => (string) $r['name'],
            'sortOrder' => (int) $r['sort_order'],
            'createdAt' => (int) $r['created_at'],
            'updatedAt' => (int) $r['updated_at'],
        ], $rows);

        Http::json(['folders' => $folders]);
    }

    public static function create(PDO $pdo, array $user): void
    {
        $body = Http::body();
        $name = trim((string) ($body['name'] ?? ''));
        $parentId = isset($body['parentId']) && is_string($body['parentId']) && $body['parentId'] !== ''
            ? $body['parentId']
            : null;

        if ($name === '' || mb_strlen($name) > 80) {
            Http::error('フォルダ名を入力してください（80文字以内）。', 422);
        }

        if ($parentId !== null) {
            $chk = $pdo->prepare('SELECT id FROM folders WHERE id = ? AND owner_id = ?');
            $chk->execute([$parentId, $user['id']]);
            if (!$chk->fetch()) {
                Http::error('親フォルダが見つかりません。', 404);
            }
        }

        $now = time();
        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO folders (id, owner_id, parent_id, name, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, ?, 0, ?, ?)'
        )->execute([$id, $user['id'], $parentId, $name, $now, $now]);

        Http::json([
            'folder' => [
                'id' => $id,
                'parentId' => $parentId,
                'name' => $name,
                'sortOrder' => 0,
                'createdAt' => $now,
                'updatedAt' => $now,
            ],
        ], 201);
    }

    public static function update(PDO $pdo, array $user, string $folderId): void
    {
        $chk = $pdo->prepare('SELECT * FROM folders WHERE id = ? AND owner_id = ?');
        $chk->execute([$folderId, $user['id']]);
        $existing = $chk->fetch();
        if (!is_array($existing)) {
            Http::error('フォルダが見つかりません。', 404);
        }

        $body = Http::body();
        $name = array_key_exists('name', $body) ? trim((string) $body['name']) : (string) $existing['name'];
        if ($name === '' || mb_strlen($name) > 80) {
            Http::error('フォルダ名を入力してください（80文字以内）。', 422);
        }

        $parentId = array_key_exists('parentId', $body)
            ? (is_string($body['parentId']) && $body['parentId'] !== '' ? $body['parentId'] : null)
            : ($existing['parent_id'] !== null ? (string) $existing['parent_id'] : null);

        if ($parentId === $folderId) {
            Http::error('自身を親フォルダにはできません。', 422);
        }

        $now = time();
        $pdo->prepare('UPDATE folders SET name = ?, parent_id = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
            ->execute([$name, $parentId, $now, $folderId, $user['id']]);

        Http::json([
            'folder' => [
                'id' => $folderId,
                'parentId' => $parentId,
                'name' => $name,
                'sortOrder' => (int) $existing['sort_order'],
                'createdAt' => (int) $existing['created_at'],
                'updatedAt' => $now,
            ],
        ]);
    }

    public static function delete(PDO $pdo, array $user, string $folderId): void
    {
        $chk = $pdo->prepare('SELECT id FROM folders WHERE id = ? AND owner_id = ?');
        $chk->execute([$folderId, $user['id']]);
        if (!$chk->fetch()) {
            Http::error('フォルダが見つかりません。', 404);
        }

        // Move child maps & subfolders to root
        $pdo->prepare('UPDATE maps SET folder_id = NULL WHERE folder_id = ? AND owner_id = ?')->execute([$folderId, $user['id']]);
        $pdo->prepare('UPDATE folders SET parent_id = NULL WHERE parent_id = ? AND owner_id = ?')->execute([$folderId, $user['id']]);
        $pdo->prepare('DELETE FROM folders WHERE id = ? AND owner_id = ?')->execute([$folderId, $user['id']]);

        Http::json(['ok' => true]);
    }
}
