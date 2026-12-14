<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class TagController
{
    public static function index(PDO $pdo, array $user): void
    {
        $stmt = $pdo->prepare('SELECT id, name, color, created_at FROM tags WHERE owner_id = ? ORDER BY created_at ASC');
        $stmt->execute([$user['id']]);
        $rows = $stmt->fetchAll();

        $tags = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'name' => (string) $r['name'],
            'color' => (string) $r['color'],
            'createdAt' => (int) $r['created_at'],
        ], $rows);

        Http::json(['tags' => $tags]);
    }

    public static function create(PDO $pdo, array $user): void
    {
        $body = Http::body();
        $name = trim((string) ($body['name'] ?? ''));
        $color = trim((string) ($body['color'] ?? '#4f46e5'));
        if ($name === '' || mb_strlen($name) > 40) {
            Http::error('タグ名を入力してください（40文字以内）。', 422);
        }
        if (preg_match('/^#[0-9a-fA-F]{6}$/', $color) !== 1) {
            $color = '#4f46e5';
        }

        $now = time();
        $id = Database::uuid();
        $pdo->prepare('INSERT INTO tags (id, owner_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, $user['id'], $name, $color, $now]);

        Http::json([
            'tag' => [
                'id' => $id,
                'name' => $name,
                'color' => $color,
                'createdAt' => $now,
            ],
        ], 201);
    }

    public static function update(PDO $pdo, array $user, string $tagId): void
    {
        $chk = $pdo->prepare('SELECT * FROM tags WHERE id = ? AND owner_id = ?');
        $chk->execute([$tagId, $user['id']]);
        $existing = $chk->fetch();
        if (!is_array($existing)) {
            Http::error('タグが見つかりません。', 404);
        }

        $body = Http::body();
        $name = array_key_exists('name', $body) ? trim((string) $body['name']) : (string) $existing['name'];
        $color = array_key_exists('color', $body) ? trim((string) $body['color']) : (string) $existing['color'];
        if ($name === '' || mb_strlen($name) > 40) {
            Http::error('タグ名を入力してください（40文字以内）。', 422);
        }
        if (preg_match('/^#[0-9a-fA-F]{6}$/', $color) !== 1) {
            $color = (string) $existing['color'];
        }

        $pdo->prepare('UPDATE tags SET name = ?, color = ? WHERE id = ? AND owner_id = ?')
            ->execute([$name, $color, $tagId, $user['id']]);

        Http::json([
            'tag' => [
                'id' => $tagId,
                'name' => $name,
                'color' => $color,
                'createdAt' => (int) $existing['created_at'],
            ],
        ]);
    }

    public static function delete(PDO $pdo, array $user, string $tagId): void
    {
        $stmt = $pdo->prepare('DELETE FROM tags WHERE id = ? AND owner_id = ?');
        $stmt->execute([$tagId, $user['id']]);
        if ($stmt->rowCount() === 0) {
            Http::error('タグが見つかりません。', 404);
        }
        Http::json(['ok' => true]);
    }
}
