<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class HistoryController
{
    public static function index(PDO $pdo, array $user, string $mapId): void
    {
        $map = self::assertOwnedMap($pdo, $user, $mapId);

        $stmt = $pdo->prepare(
            'SELECT id, author_name, summary, is_manual, node_count, created_at
             FROM map_snapshots
             WHERE map_id = ?
             ORDER BY created_at DESC
             LIMIT 100'
        );
        $stmt->execute([$mapId]);
        $snapshots = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'authorName' => (string) $r['author_name'],
            'summary' => (string) $r['summary'],
            'isManual' => ((int) $r['is_manual']) === 1,
            'nodeCount' => (int) $r['node_count'],
            'createdAt' => (int) $r['created_at'],
        ], $stmt->fetchAll());

        // Ensure at least one initial snapshot exists for pre-Phase-4 maps
        if (count($snapshots) === 0) {
            $doc = json_decode((string) $map['document_json'], true);
            if (is_array($doc)) {
                Database::maybeRecordSnapshot($pdo, $mapId, (string) $user['id'], (string) $user['name'], $doc, '初期スナップショット', true);
                $stmt->execute([$mapId]);
                $snapshots = array_map(static fn (array $r): array => [
                    'id' => (string) $r['id'],
                    'authorName' => (string) $r['author_name'],
                    'summary' => (string) $r['summary'],
                    'isManual' => ((int) $r['is_manual']) === 1,
                    'nodeCount' => (int) $r['node_count'],
                    'createdAt' => (int) $r['created_at'],
                ], $stmt->fetchAll());
            }
        }

        Http::json(['snapshots' => $snapshots]);
    }

    public static function show(PDO $pdo, array $user, string $mapId, string $snapId): void
    {
        self::assertOwnedMap($pdo, $user, $mapId);
        $snap = self::findSnapshot($pdo, $mapId, $snapId);
        $doc = json_decode((string) $snap['document_json'], true);
        if (!is_array($doc)) {
            Http::error('スナップショットデータが破損しています。', 500);
        }

        Http::json([
            'snapshot' => [
                'id' => (string) $snap['id'],
                'authorName' => (string) $snap['author_name'],
                'summary' => (string) $snap['summary'],
                'isManual' => ((int) $snap['is_manual']) === 1,
                'nodeCount' => (int) $snap['node_count'],
                'createdAt' => (int) $snap['created_at'],
                'document' => $doc,
            ],
        ]);
    }

    public static function createCheckpoint(PDO $pdo, array $user, string $mapId): void
    {
        $map = self::assertOwnedMap($pdo, $user, $mapId);
        $body = Http::body();
        $summary = trim((string) ($body['summary'] ?? '手動チェックポイント'));
        if ($summary === '') {
            $summary = '手動チェックポイント';
        }

        $doc = json_decode((string) $map['document_json'], true);
        if (!is_array($doc)) {
            Http::error('現在のドキュメントが不正です。', 400);
        }

        $snapId = Database::maybeRecordSnapshot($pdo, $mapId, (string) $user['id'], (string) $user['name'], $doc, $summary, true);
        $snap = self::findSnapshot($pdo, $mapId, (string) $snapId);

        Http::json([
            'snapshot' => [
                'id' => (string) $snap['id'],
                'authorName' => (string) $snap['author_name'],
                'summary' => (string) $snap['summary'],
                'isManual' => true,
                'nodeCount' => (int) $snap['node_count'],
                'createdAt' => (int) $snap['created_at'],
            ],
        ], 201);
    }

    public static function restore(PDO $pdo, array $user, string $mapId, string $snapId): void
    {
        $map = self::assertOwnedMap($pdo, $user, $mapId);
        $snap = self::findSnapshot($pdo, $mapId, $snapId);

        // Preserve current state automatically before restoring
        $curDoc = json_decode((string) $map['document_json'], true);
        if (is_array($curDoc)) {
            Database::maybeRecordSnapshot($pdo, $mapId, (string) $user['id'], (string) $user['name'], $curDoc, '復元前の自動バックアップ', true);
        }

        $restoredDoc = json_decode((string) $snap['document_json'], true);
        if (!is_array($restoredDoc)) {
            Http::error('スナップショットが破損しています。', 500);
        }

        $title = trim((string) ($restoredDoc['meta']['title'] ?? $map['title'])) ?: (string) $map['title'];
        $docJson = json_encode($restoredDoc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $plainText = Database::extractPlainText($restoredDoc);
        $now = time();

        $pdo->prepare(
            'UPDATE maps SET title = ?, document_json = ?, yjs_state_b64 = NULL, plain_text = ?, updated_at = ? WHERE id = ? AND owner_id = ?'
        )->execute([$title, $docJson, $plainText, $now, $mapId, $user['id']]);

        // Reset Yjs incremental delta queue so collaborators/reload cleanly re-seed from restored doc
        $pdo->prepare('DELETE FROM map_updates WHERE map_id = ?')->execute([$mapId]);
        Database::syncFts($pdo, $mapId, $title, $plainText);
        Database::syncMapLinks($pdo, (string) $user['id'], $mapId, $restoredDoc);

        Http::json([
            'ok' => true,
            'document' => $restoredDoc,
        ]);
    }

    public static function cloneAsNewMap(PDO $pdo, array $user, string $mapId, string $snapId): void
    {
        $map = self::assertOwnedMap($pdo, $user, $mapId);
        $snap = self::findSnapshot($pdo, $mapId, $snapId);

        $doc = json_decode((string) $snap['document_json'], true);
        if (!is_array($doc)) {
            Http::error('スナップショットが破損しています。', 500);
        }

        $newTitle = ((string) ($doc['meta']['title'] ?? $map['title'])) . ' (履歴コピー)';
        if (!isset($doc['meta']) || !is_array($doc['meta'])) {
            $doc['meta'] = [];
        }
        $doc['meta']['title'] = $newTitle;

        $newId = Database::uuid();
        $now = time();
        $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $plainText = Database::extractPlainText($doc);

        $pdo->prepare(
            'INSERT INTO maps (id, owner_id, folder_id, title, document_json, plain_text, thumbnail_svg, is_favorite, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)'
        )->execute([$newId, $user['id'], $map['folder_id'], $newTitle, $docJson, $plainText, $now, $now]);

        Database::syncFts($pdo, $newId, $newTitle, $plainText);
        Database::syncMapLinks($pdo, (string) $user['id'], $newId, $doc);
        Database::maybeRecordSnapshot($pdo, $newId, (string) $user['id'], (string) $user['name'], $doc, '履歴から複製', true);

        Http::json([
            'map' => [
                'id' => $newId,
                'title' => $newTitle,
            ],
        ], 201);
    }

    /**
     * @return array<string, mixed>
     */
    private static function assertOwnedMap(PDO $pdo, array $user, string $mapId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM maps WHERE id = ? AND owner_id = ? AND deleted_at IS NULL');
        $stmt->execute([$mapId, $user['id']]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('プロジェクトが見つかりません。', 404);
        }
        return $row;
    }

    /**
     * @return array<string, mixed>
     */
    private static function findSnapshot(PDO $pdo, string $mapId, string $snapId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM map_snapshots WHERE id = ? AND map_id = ?');
        $stmt->execute([$snapId, $mapId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('スナップショットが見つかりません。', 404);
        }
        return $row;
    }
}
