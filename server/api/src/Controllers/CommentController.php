<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\AccessControl;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class CommentController
{
    public static function indexOwned(PDO $pdo, array $user, string $mapId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::listComments($pdo, (string) $access['map']['id'], $access['permission']);
    }

    public static function indexPublic(PDO $pdo, string $token): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::listComments($pdo, (string) $access['map']['id'], $access['permission']);
    }

    public static function createOwned(PDO $pdo, array $user, string $mapId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::createComment($pdo, (string) $access['map']['id'], $access['permission'], $user);
    }

    public static function createPublic(PDO $pdo, string $token): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::createComment($pdo, (string) $access['map']['id'], $access['permission'], null);
    }

    public static function updateOwned(PDO $pdo, array $user, string $mapId, string $commentId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::updateComment($pdo, (string) $access['map']['id'], $access['permission'], $commentId);
    }

    public static function updatePublic(PDO $pdo, string $token, string $commentId): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::updateComment($pdo, (string) $access['map']['id'], $access['permission'], $commentId);
    }

    public static function deleteOwned(PDO $pdo, array $user, string $mapId, string $commentId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::deleteComment($pdo, $access['map'], $access['permission'], $commentId, $user);
    }

    public static function deletePublic(PDO $pdo, string $token, string $commentId): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::deleteComment($pdo, $access['map'], $access['permission'], $commentId, null);
    }

    private static function listComments(PDO $pdo, string $mapId, string $permission): void
    {
        if (!AccessControl::hasRank($permission, 'viewer')) {
            Http::error('コメントの閲覧権限がありません。', 403);
        }
        $stmt = $pdo->prepare(
            'SELECT id, map_id, node_id, author_id, author_name, author_color, body, resolved, created_at
             FROM comments
             WHERE map_id = ?
             ORDER BY created_at ASC'
        );
        $stmt->execute([$mapId]);
        $comments = array_map([self::class, 'formatComment'], $stmt->fetchAll());
        Http::json(['comments' => $comments]);
    }

    private static function createComment(PDO $pdo, string $mapId, string $permission, ?array $user): void
    {
        if (!AccessControl::hasRank($permission, 'commenter')) {
            Http::error('コメント投稿権限がありません。', 403);
        }
        $body = Http::body();
        $nodeId = trim((string) ($body['nodeId'] ?? ''));
        $text = trim((string) ($body['body'] ?? ''));
        if ($nodeId === '' || $text === '' || mb_strlen($text) > 2000) {
            Http::error('ノードIDとコメント本文（2000文字以内）が必要です。', 422);
        }

        $authorId = $user !== null ? (string) $user['id'] : null;
        $authorName = $user !== null
            ? (string) $user['name']
            : (mb_substr(trim((string) ($body['authorName'] ?? 'ゲスト')), 0, 48) ?: 'ゲスト');
        $authorColor = $user !== null
            ? (string) $user['avatarColor']
            : (preg_match('/^#[0-9a-fA-F]{6}$/', (string) ($body['authorColor'] ?? '')) === 1
                ? (string) $body['authorColor']
                : '#0284c7');

        $id = Database::uuid();
        $now = time();
        $pdo->prepare(
            'INSERT INTO comments (id, map_id, node_id, author_id, author_name, author_color, body, resolved, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
        )->execute([$id, $mapId, $nodeId, $authorId, $authorName, $authorColor, $text, $now]);

        $stmt = $pdo->prepare('SELECT * FROM comments WHERE id = ?');
        $stmt->execute([$id]);
        Http::json(['comment' => self::formatComment($stmt->fetch() ?: [])], 201);
    }

    private static function updateComment(PDO $pdo, string $mapId, string $permission, string $commentId): void
    {
        if (!AccessControl::hasRank($permission, 'commenter')) {
            Http::error('コメント操作権限がありません。', 403);
        }
        $stmt = $pdo->prepare('SELECT * FROM comments WHERE id = ? AND map_id = ?');
        $stmt->execute([$commentId, $mapId]);
        $existing = $stmt->fetch();
        if (!is_array($existing)) {
            Http::error('コメントが見つかりません。', 404);
        }

        $body = Http::body();
        $resolved = array_key_exists('resolved', $body)
            ? (!empty($body['resolved']) ? 1 : 0)
            : (int) $existing['resolved'];
        $text = array_key_exists('body', $body) && is_string($body['body']) && trim($body['body']) !== ''
            ? mb_substr(trim($body['body']), 0, 2000)
            : (string) $existing['body'];

        $pdo->prepare('UPDATE comments SET body = ?, resolved = ? WHERE id = ? AND map_id = ?')
            ->execute([$text, $resolved, $commentId, $mapId]);

        $stmt = $pdo->prepare('SELECT * FROM comments WHERE id = ?');
        $stmt->execute([$commentId]);
        Http::json(['comment' => self::formatComment($stmt->fetch() ?: [])]);
    }

    /**
     * @param array<string, mixed> $map
     */
    private static function deleteComment(PDO $pdo, array $map, string $permission, string $commentId, ?array $user): void
    {
        $mapId = (string) $map['id'];
        $stmt = $pdo->prepare('SELECT * FROM comments WHERE id = ? AND map_id = ?');
        $stmt->execute([$commentId, $mapId]);
        $existing = $stmt->fetch();
        if (!is_array($existing)) {
            Http::error('コメントが見つかりません。', 404);
        }

        $isMapOwner = $permission === 'owner';
        $isAuthor = $user !== null && $existing['author_id'] === $user['id'];
        if (!$isMapOwner && !$isAuthor && !AccessControl::hasRank($permission, 'editor')) {
            Http::error('コメントを削除する権限がありません。', 403);
        }

        $pdo->prepare('DELETE FROM comments WHERE id = ? AND map_id = ?')->execute([$commentId, $mapId]);
        Http::json(['ok' => true]);
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private static function formatComment(array $r): array
    {
        return [
            'id' => (string) ($r['id'] ?? ''),
            'mapId' => (string) ($r['map_id'] ?? ''),
            'nodeId' => (string) ($r['node_id'] ?? ''),
            'authorId' => $r['author_id'] !== null ? (string) $r['author_id'] : null,
            'authorName' => (string) ($r['author_name'] ?? ''),
            'authorColor' => (string) ($r['author_color'] ?? '#4f46e5'),
            'body' => (string) ($r['body'] ?? ''),
            'resolved' => ((int) ($r['resolved'] ?? 0)) === 1,
            'createdAt' => (int) ($r['created_at'] ?? 0),
        ];
    }
}
