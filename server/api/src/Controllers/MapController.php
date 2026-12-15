<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Config;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class MapController
{
    public static function index(PDO $pdo, array $user): void
    {
        $view = (string) ($_GET['view'] ?? 'all');
        $folderId = isset($_GET['folderId']) && is_string($_GET['folderId']) ? $_GET['folderId'] : '';
        $tagId = isset($_GET['tagId']) && is_string($_GET['tagId']) ? $_GET['tagId'] : '';
        $q = trim((string) ($_GET['q'] ?? ''));

        $where = ['m.owner_id = ?'];
        $params = [$user['id']];

        if ($view === 'trash') {
            $where[] = 'm.deleted_at IS NOT NULL';
        } else {
            $where[] = 'm.deleted_at IS NULL';
            if ($view === 'favorites') {
                $where[] = 'm.is_favorite = 1';
            } elseif ($view === 'shared') {
                $where[] = 'EXISTS (SELECT 1 FROM map_shares ms WHERE ms.map_id = m.id AND ms.is_active = 1)';
            }
        }

        if ($folderId !== '') {
            if ($folderId === 'unfiled') {
                $where[] = 'm.folder_id IS NULL';
            } else {
                $where[] = 'm.folder_id = ?';
                $params[] = $folderId;
            }
        }

        $join = '';
        if ($tagId !== '') {
            $join .= ' INNER JOIN map_tags mt_filter ON mt_filter.map_id = m.id AND mt_filter.tag_id = ?';
            array_unshift($params, $tagId);
        }

        if ($q !== '') {
            $ftsIds = self::searchMapIdsViaFts($pdo, $q);
            if ($ftsIds !== null) {
                if (count($ftsIds) === 0) {
                    // Fallback LIKE check for partial CJK substrings that FTS5 unicode61 might miss
                    $like = '%' . $q . '%';
                    $where[] = '(m.title LIKE ? OR m.plain_text LIKE ?)';
                    $params[] = $like;
                    $params[] = $like;
                } else {
                    $placeholders = implode(',', array_fill(0, count($ftsIds), '?'));
                    $like = '%' . $q . '%';
                    $where[] = "(m.id IN ({$placeholders}) OR m.title LIKE ? OR m.plain_text LIKE ?)";
                    foreach ($ftsIds as $fid) {
                        $params[] = $fid;
                    }
                    $params[] = $like;
                    $params[] = $like;
                }
            } else {
                $like = '%' . $q . '%';
                $where[] = '(m.title LIKE ? OR m.plain_text LIKE ?)';
                $params[] = $like;
                $params[] = $like;
            }
        }

        $limit = $view === 'recent' ? ' LIMIT 12' : '';
        $sql = "SELECT m.id, m.folder_id, m.title, m.thumbnail_svg, m.is_favorite, m.deleted_at, m.created_at, m.updated_at
                FROM maps m
                {$join}
                WHERE " . implode(' AND ', $where) . "
                ORDER BY m.updated_at DESC{$limit}";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $tagMap = self::loadTagsByMap($pdo, array_column($rows, 'id'));
        $sharedSet = [];
        $shStmt = $pdo->prepare('SELECT DISTINCT map_id FROM map_shares WHERE created_by = ? AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)');
        $shStmt->execute([$user['id'], time()]);
        foreach ($shStmt->fetchAll() as $sr) {
            $sharedSet[(string) $sr['map_id']] = true;
        }

        $maps = array_map(static function (array $r) use ($tagMap, $sharedSet): array {
            $id = (string) $r['id'];
            return [
                'id' => $id,
                'folderId' => $r['folder_id'] !== null ? (string) $r['folder_id'] : null,
                'title' => (string) $r['title'],
                'thumbnailSvg' => $r['thumbnail_svg'] !== null ? (string) $r['thumbnail_svg'] : null,
                'isFavorite' => ((int) $r['is_favorite']) === 1,
                'deletedAt' => $r['deleted_at'] !== null ? (int) $r['deleted_at'] : null,
                'createdAt' => (int) $r['created_at'],
                'updatedAt' => (int) $r['updated_at'],
                'tagIds' => $tagMap[$id] ?? [],
                'hasActiveShares' => isset($sharedSet[$id]),
            ];
        }, $rows);

        Http::json(['maps' => $maps]);
    }

    public static function create(PDO $pdo, array $user): void
    {
        $body = Http::body();
        $title = trim((string) ($body['title'] ?? '無題のプロジェクト'));
        if ($title === '') {
            $title = '無題のプロジェクト';
        }
        $folderId = isset($body['folderId']) && is_string($body['folderId']) && $body['folderId'] !== ''
            ? $body['folderId']
            : null;

        if ($folderId !== null) {
            $chk = $pdo->prepare('SELECT id FROM folders WHERE id = ? AND owner_id = ?');
            $chk->execute([$folderId, $user['id']]);
            if (!$chk->fetch()) {
                $folderId = null;
            }
        }

        $doc = isset($body['document']) && is_array($body['document'])
            ? $body['document']
            : self::createStarterDoc($title, (string) ($body['template'] ?? 'blank'));

        if (!isset($doc['meta']) || !is_array($doc['meta'])) {
            $doc['meta'] = [];
        }
        self::syncDocTitle($doc, $title);

        $id = Database::uuid();
        $now = time();
        $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $plainText = Database::extractPlainText($doc);

        $pdo->prepare(
            'INSERT INTO maps (id, owner_id, folder_id, title, document_json, plain_text, thumbnail_svg, is_favorite, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)'
        )->execute([$id, $user['id'], $folderId, $title, $docJson, $plainText, $now, $now]);

        Database::syncFts($pdo, $id, $title, $plainText);
        Database::syncMapLinks($pdo, $user['id'], $id, $doc);
        Database::maybeRecordSnapshot($pdo, $id, (string) $user['id'], (string) $user['name'], $doc, 'プロジェクト作成', true);

        $tagIds = [];
        if (!empty($body['tagIds']) && is_array($body['tagIds'])) {
            $tagIds = self::syncMapTags($pdo, $user['id'], $id, $body['tagIds']);
        }

        Http::json([
            'map' => [
                'id' => $id,
                'folderId' => $folderId,
                'title' => $title,
                'document' => $doc,
                'thumbnailSvg' => null,
                'isFavorite' => false,
                'deletedAt' => null,
                'createdAt' => $now,
                'updatedAt' => $now,
                'tagIds' => $tagIds,
            ],
        ], 201);
    }

    public static function show(PDO $pdo, array $user, string $mapId): void
    {
        $row = self::findOwnedMap($pdo, $user['id'], $mapId);
        $doc = json_decode((string) $row['document_json'], true);
        if (!is_array($doc)) {
            $doc = self::createStarterDoc((string) $row['title'], 'blank');
        }
        $tagMap = self::loadTagsByMap($pdo, [$mapId]);
        $seqStmt = $pdo->prepare('SELECT COALESCE(MAX(seq), 0) AS latest_seq FROM map_updates WHERE map_id = ?');
        $seqStmt->execute([$mapId]);
        $latestSeq = (int) ($seqStmt->fetch()['latest_seq'] ?? 0);

        Http::json([
            'map' => [
                'id' => (string) $row['id'],
                'folderId' => $row['folder_id'] !== null ? (string) $row['folder_id'] : null,
                'title' => (string) $row['title'],
                'document' => $doc,
                'yjsState' => $row['yjs_state_b64'] ?? null,
                'latestSeq' => $latestSeq,
                'thumbnailSvg' => $row['thumbnail_svg'] !== null ? (string) $row['thumbnail_svg'] : null,
                'isFavorite' => ((int) $row['is_favorite']) === 1,
                'deletedAt' => $row['deleted_at'] !== null ? (int) $row['deleted_at'] : null,
                'createdAt' => (int) $row['created_at'],
                'updatedAt' => (int) $row['updated_at'],
                'tagIds' => $tagMap[$mapId] ?? [],
            ],
        ]);
    }

    public static function update(PDO $pdo, array $user, string $mapId): void
    {
        $existing = self::findOwnedMap($pdo, $user['id'], $mapId);
        $body = Http::body();

        $title = array_key_exists('title', $body)
            ? trim((string) $body['title'])
            : (string) $existing['title'];
        if ($title === '') {
            $title = '無題のプロジェクト';
        }

        $folderId = array_key_exists('folderId', $body)
            ? (is_string($body['folderId']) && $body['folderId'] !== '' ? $body['folderId'] : null)
            : ($existing['folder_id'] !== null ? (string) $existing['folder_id'] : null);

        if ($folderId !== null) {
            $chk = $pdo->prepare('SELECT id FROM folders WHERE id = ? AND owner_id = ?');
            $chk->execute([$folderId, $user['id']]);
            if (!$chk->fetch()) {
                $folderId = null;
            }
        }

        $isFavorite = array_key_exists('isFavorite', $body)
            ? (!empty($body['isFavorite']) ? 1 : 0)
            : (int) $existing['is_favorite'];

        $thumbnailSvg = array_key_exists('thumbnailSvg', $body)
            ? (is_string($body['thumbnailSvg']) ? $body['thumbnailSvg'] : null)
            : ($existing['thumbnail_svg'] !== null ? (string) $existing['thumbnail_svg'] : null);

        $docJson = (string) $existing['document_json'];
        $plainText = (string) $existing['plain_text'];
        $clearYjsState = false;

        if (isset($body['document']) && is_array($body['document'])) {
            $doc = $body['document'];
            if (!isset($doc['meta']) || !is_array($doc['meta'])) {
                $doc['meta'] = [];
            }
            if (!array_key_exists('title', $body)) {
                $title = self::extractTitleFromDoc($doc, $title);
            }
            self::syncDocTitle($doc, $title);
            $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $plainText = Database::extractPlainText($doc);
        } elseif (array_key_exists('title', $body)) {
            $decodedDoc = json_decode($docJson, true);
            if (is_array($decodedDoc)) {
                self::syncDocTitle($decodedDoc, $title);
                $docJson = (string) json_encode($decodedDoc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $plainText = Database::extractPlainText($decodedDoc);
                $clearYjsState = true;
            }
        }

        $now = time();
        if ($clearYjsState) {
            $pdo->prepare(
                'UPDATE maps
                 SET folder_id = ?, title = ?, document_json = ?, yjs_state_b64 = NULL, plain_text = ?, thumbnail_svg = ?, is_favorite = ?, updated_at = ?
                 WHERE id = ? AND owner_id = ?'
            )->execute([$folderId, $title, $docJson, $plainText, $thumbnailSvg, $isFavorite, $now, $mapId, $user['id']]);
        } else {
            $pdo->prepare(
                'UPDATE maps
                 SET folder_id = ?, title = ?, document_json = ?, plain_text = ?, thumbnail_svg = ?, is_favorite = ?, updated_at = ?
                 WHERE id = ? AND owner_id = ?'
            )->execute([$folderId, $title, $docJson, $plainText, $thumbnailSvg, $isFavorite, $now, $mapId, $user['id']]);
        }

        Database::syncFts($pdo, $mapId, $title, $plainText);
        if (isset($body['document']) && is_array($body['document'])) {
            Database::syncMapLinks($pdo, $user['id'], $mapId, $body['document']);
            Database::maybeRecordSnapshot($pdo, $mapId, (string) $user['id'], (string) $user['name'], $body['document'], '編集保存', false);
        }

        $tagIds = null;
        if (array_key_exists('tagIds', $body) && is_array($body['tagIds'])) {
            $tagIds = self::syncMapTags($pdo, $user['id'], $mapId, $body['tagIds']);
        } else {
            $tagMap = self::loadTagsByMap($pdo, [$mapId]);
            $tagIds = $tagMap[$mapId] ?? [];
        }

        Http::json([
            'map' => [
                'id' => $mapId,
                'folderId' => $folderId,
                'title' => $title,
                'thumbnailSvg' => $thumbnailSvg,
                'isFavorite' => $isFavorite === 1,
                'deletedAt' => $existing['deleted_at'] !== null ? (int) $existing['deleted_at'] : null,
                'createdAt' => (int) $existing['created_at'],
                'updatedAt' => $now,
                'tagIds' => $tagIds,
            ],
        ]);
    }

    public static function duplicate(PDO $pdo, array $user, string $mapId): void
    {
        $existing = self::findOwnedMap($pdo, $user['id'], $mapId);
        $newId = Database::uuid();
        $now = time();
        $newTitle = (string) $existing['title'] . ' (コピー)';

        $doc = json_decode((string) $existing['document_json'], true);
        $plainText = (string) $existing['plain_text'];
        if (is_array($doc)) {
            self::syncDocTitle($doc, $newTitle);
            $docJson = (string) json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $plainText = Database::extractPlainText($doc);
        } else {
            $docJson = (string) $existing['document_json'];
        }

        $pdo->prepare(
            'INSERT INTO maps (id, owner_id, folder_id, title, document_json, plain_text, thumbnail_svg, is_favorite, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
        )->execute([
            $newId,
            $user['id'],
            $existing['folder_id'],
            $newTitle,
            $docJson,
            $plainText,
            $existing['thumbnail_svg'],
            $now,
            $now,
        ]);

        Database::syncFts($pdo, $newId, $newTitle, $plainText);

        $tagMap = self::loadTagsByMap($pdo, [$mapId]);
        $tagIds = self::syncMapTags($pdo, $user['id'], $newId, $tagMap[$mapId] ?? []);

        Http::json([
            'map' => [
                'id' => $newId,
                'folderId' => $existing['folder_id'] !== null ? (string) $existing['folder_id'] : null,
                'title' => $newTitle,
                'thumbnailSvg' => $existing['thumbnail_svg'] !== null ? (string) $existing['thumbnail_svg'] : null,
                'isFavorite' => false,
                'deletedAt' => null,
                'createdAt' => $now,
                'updatedAt' => $now,
                'tagIds' => $tagIds,
            ],
        ], 201);
    }

    public static function delete(PDO $pdo, array $user, string $mapId): void
    {
        self::findOwnedMap($pdo, $user['id'], $mapId);
        $permanent = ($_GET['permanent'] ?? '') === '1';

        if ($permanent) {
            $attStmt = $pdo->prepare('SELECT stored_name FROM attachments WHERE map_id = ?');
            $attStmt->execute([$mapId]);
            foreach ($attStmt->fetchAll() as $attRow) {
                $path = Config::uploadsDir() . '/' . basename((string) $attRow['stored_name']);
                if (is_file($path)) {
                    @unlink($path);
                }
            }
            $pdo->prepare('DELETE FROM maps WHERE id = ? AND owner_id = ?')->execute([$mapId, $user['id']]);
            Database::deleteFts($pdo, $mapId);
            Http::json(['ok' => true, 'permanent' => true]);
        }

        $now = time();
        $pdo->prepare('UPDATE maps SET deleted_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
            ->execute([$now, $now, $mapId, $user['id']]);

        Http::json(['ok' => true, 'deletedAt' => $now]);
    }

    public static function restore(PDO $pdo, array $user, string $mapId): void
    {
        self::findOwnedMap($pdo, $user['id'], $mapId);
        $now = time();
        $pdo->prepare('UPDATE maps SET deleted_at = NULL, updated_at = ? WHERE id = ? AND owner_id = ?')
            ->execute([$now, $mapId, $user['id']]);

        Http::json(['ok' => true]);
    }

    public static function backlinks(PDO $pdo, array $user, string $mapId): void
    {
        self::findOwnedMap($pdo, $user['id'], $mapId);
        $stmt = $pdo->prepare(
            'SELECT l.source_map_id, l.source_node_id, m.title, m.updated_at
             FROM map_links l
             INNER JOIN maps m ON m.id = l.source_map_id
             WHERE l.target_map_id = ? AND m.owner_id = ? AND m.deleted_at IS NULL
             ORDER BY m.updated_at DESC'
        );
        $stmt->execute([$mapId, $user['id']]);
        $backlinks = array_map(static fn (array $r): array => [
            'sourceMapId' => (string) $r['source_map_id'],
            'sourceNodeId' => (string) $r['source_node_id'],
            'title' => (string) $r['title'],
            'updatedAt' => (int) $r['updated_at'],
        ], $stmt->fetchAll());

        Http::json(['backlinks' => $backlinks]);
    }

    /**
     * @param array<string, mixed> $nodes
     */
    public static function findPrimaryRootId(array $nodes): ?string
    {
        if (isset($nodes['node-root']) && is_array($nodes['node-root'])) {
            return 'node-root';
        }
        foreach ($nodes as $id => $node) {
            if (is_array($node) && ($node['parentId'] ?? null) === null && empty($node['isFloating'])) {
                return (string) $id;
            }
        }
        $first = array_key_first($nodes);
        return $first !== null ? (string) $first : null;
    }

    /**
     * @param array<string, mixed> $doc
     */
    public static function syncDocTitle(array &$doc, string $title): void
    {
        if (!isset($doc['meta']) || !is_array($doc['meta'])) {
            $doc['meta'] = [];
        }
        $doc['meta']['title'] = $title;
        if (isset($doc['nodes']) && is_array($doc['nodes'])) {
            $rootId = self::findPrimaryRootId($doc['nodes']);
            if ($rootId !== null && isset($doc['nodes'][$rootId]) && is_array($doc['nodes'][$rootId])) {
                $doc['nodes'][$rootId]['text'] = $title;
            }
        }
    }

    /**
     * @param array<string, mixed> $doc
     */
    public static function extractTitleFromDoc(array $doc, string $fallback): string
    {
        if (isset($doc['nodes']) && is_array($doc['nodes'])) {
            $rootId = self::findPrimaryRootId($doc['nodes']);
            if ($rootId !== null && isset($doc['nodes'][$rootId]['text'])) {
                $normalized = trim((string) preg_replace('/[\r\n\s]+/u', ' ', (string) $doc['nodes'][$rootId]['text']));
                if ($normalized !== '') {
                    return $normalized;
                }
            }
        }
        $metaTitle = trim((string) ($doc['meta']['title'] ?? ''));
        return $metaTitle !== '' ? $metaTitle : $fallback;
    }

    /**
     * @return array<string, mixed>
     */
    private static function findOwnedMap(PDO $pdo, string $userId, string $mapId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM maps WHERE id = ? AND owner_id = ?');
        $stmt->execute([$mapId, $userId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('プロジェクトが見つかりません。', 404);
        }
        return $row;
    }

    /**
     * @param array<int, mixed> $mapIds
     * @return array<string, array<int, string>>
     */
    private static function loadTagsByMap(PDO $pdo, array $mapIds): array
    {
        if (count($mapIds) === 0) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($mapIds), '?'));
        $stmt = $pdo->prepare("SELECT map_id, tag_id FROM map_tags WHERE map_id IN ({$placeholders})");
        $stmt->execute($mapIds);
        $out = [];
        foreach ($stmt->fetchAll() as $row) {
            $mid = (string) $row['map_id'];
            $out[$mid][] = (string) $row['tag_id'];
        }
        return $out;
    }

    /**
     * @param array<int, mixed> $tagIds
     * @return array<int, string>
     */
    private static function syncMapTags(PDO $pdo, string $userId, string $mapId, array $tagIds): array
    {
        $pdo->prepare('DELETE FROM map_tags WHERE map_id = ?')->execute([$mapId]);
        $cleanIds = array_values(array_unique(array_filter($tagIds, 'is_string')));
        if (count($cleanIds) === 0) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($cleanIds), '?'));
        $chk = $pdo->prepare("SELECT id FROM tags WHERE owner_id = ? AND id IN ({$placeholders})");
        $chk->execute(array_merge([$userId], $cleanIds));
        $validIds = array_map(static fn ($r): string => (string) $r['id'], $chk->fetchAll());

        $ins = $pdo->prepare('INSERT OR IGNORE INTO map_tags (map_id, tag_id) VALUES (?, ?)');
        foreach ($validIds as $tid) {
            $ins->execute([$mapId, $tid]);
        }
        return $validIds;
    }

    /**
     * @return array<int, string>|null
     */
    private static function searchMapIdsViaFts(PDO $pdo, string $q): ?array
    {
        try {
            $escaped = '"' . str_replace('"', '""', $q) . '"';
            $stmt = $pdo->prepare('SELECT map_id FROM maps_fts WHERE maps_fts MATCH ? LIMIT 200');
            $stmt->execute([$escaped]);
            return array_map(static fn ($r): string => (string) $r['map_id'], $stmt->fetchAll());
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @return array<string, mixed>
     */
    private static function createStarterDoc(string $title, string $template): array
    {
        if ($template === 'brainstorm') {
            return [
                'meta' => [
                    'title' => $title,
                    'themeId' => 'atelier-light',
                    'layoutType' => 'mindmap',
                    'canvasGrid' => 'none',
                ],
                'nodes' => [
                    'node-root' => [
                        'id' => 'node-root',
                        'parentId' => null,
                        'positionMode' => 'auto',
                        'order' => 'a0',
                        'text' => $title,
                        'collapsed' => false,
                        'style' => ['bold' => true, 'fontSize' => 19],
                    ],
                    'n-1' => ['id' => 'n-1', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a0', 'text' => '目的・ゴール', 'collapsed' => false, 'style' => ['bold' => true]],
                    'n-2' => ['id' => 'n-2', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'アイデア候補', 'collapsed' => false, 'style' => ['bold' => true]],
                    'n-3' => ['id' => 'n-3', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a0', 'text' => '課題・リスク', 'collapsed' => false, 'style' => ['bold' => true]],
                    'n-4' => ['id' => 'n-4', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a1', 'text' => '次のアクション', 'collapsed' => false, 'style' => ['bold' => true]],
                ],
            ];
        }

        if ($template === 'meeting') {
            return [
                'meta' => [
                    'title' => $title,
                    'themeId' => 'atelier-light',
                    'layoutType' => 'mindmap',
                    'canvasGrid' => 'none',
                ],
                'nodes' => [
                    'node-root' => [
                        'id' => 'node-root',
                        'parentId' => null,
                        'positionMode' => 'auto',
                        'order' => 'a0',
                        'text' => $title,
                        'collapsed' => false,
                        'style' => ['bold' => true, 'fontSize' => 19],
                    ],
                    'm-1' => ['id' => 'm-1', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'アジェンダ', 'collapsed' => false, 'style' => ['bold' => true]],
                    'm-2' => ['id' => 'm-2', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a1', 'text' => '決定事項', 'collapsed' => false, 'style' => ['bold' => true]],
                    'm-3' => ['id' => 'm-3', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a0', 'text' => '共有メモ', 'collapsed' => false, 'style' => ['bold' => true]],
                    'm-4' => ['id' => 'm-4', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'TODO・担当', 'collapsed' => false, 'style' => ['bold' => true]],
                ],
            ];
        }

        if ($template === 'wbs') {
            return [
                'meta' => [
                    'title' => $title,
                    'themeId' => 'atelier-light',
                    'layoutType' => 'mindmap',
                    'canvasGrid' => 'none',
                ],
                'nodes' => [
                    'node-root' => [
                        'id' => 'node-root',
                        'parentId' => null,
                        'positionMode' => 'auto',
                        'order' => 'a0',
                        'text' => $title,
                        'collapsed' => false,
                        'style' => ['bold' => true, 'fontSize' => 19],
                    ],
                    'w-1' => ['id' => 'w-1', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Phase 1: 要件定義', 'collapsed' => false, 'style' => ['bold' => true]],
                    'w-1a' => ['id' => 'w-1a', 'parentId' => 'w-1', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'スコープ確定', 'collapsed' => false, 'style' => [], 'task' => ['checked' => false]],
                    'w-2' => ['id' => 'w-2', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'Phase 2: 設計・開発', 'collapsed' => false, 'style' => ['bold' => true]],
                    'w-2a' => ['id' => 'w-2a', 'parentId' => 'w-2', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'UI/API 実装', 'collapsed' => false, 'style' => [], 'task' => ['checked' => false]],
                    'w-3' => ['id' => 'w-3', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Phase 3: テスト・公開', 'collapsed' => false, 'style' => ['bold' => true]],
                    'w-3a' => ['id' => 'w-3a', 'parentId' => 'w-3', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'リリース準備', 'collapsed' => false, 'style' => [], 'task' => ['checked' => false]],
                ],
            ];
        }

        if ($template === 'kpt') {
            return [
                'meta' => [
                    'title' => $title,
                    'themeId' => 'atelier-light',
                    'layoutType' => 'mindmap',
                    'canvasGrid' => 'none',
                ],
                'nodes' => [
                    'node-root' => [
                        'id' => 'node-root',
                        'parentId' => null,
                        'positionMode' => 'auto',
                        'order' => 'a0',
                        'text' => $title,
                        'collapsed' => false,
                        'style' => ['bold' => true, 'fontSize' => 19],
                    ],
                    'k-1' => ['id' => 'k-1', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Keep（続けること）', 'collapsed' => false, 'style' => ['bold' => true], 'icons' => ['✅']],
                    'k-2' => ['id' => 'k-2', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'Problem（課題）', 'collapsed' => false, 'style' => ['bold' => true], 'icons' => ['⚠️']],
                    'k-3' => ['id' => 'k-3', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Try（次に試すこと）', 'collapsed' => false, 'style' => ['bold' => true], 'icons' => ['🚀']],
                ],
            ];
        }

        if ($template === 'swot') {
            return [
                'meta' => [
                    'title' => $title,
                    'themeId' => 'atelier-light',
                    'layoutType' => 'mindmap',
                    'canvasGrid' => 'none',
                ],
                'nodes' => [
                    'node-root' => [
                        'id' => 'node-root',
                        'parentId' => null,
                        'positionMode' => 'auto',
                        'order' => 'a0',
                        'text' => $title,
                        'collapsed' => false,
                        'style' => ['bold' => true, 'fontSize' => 19],
                    ],
                    's-1' => ['id' => 's-1', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Strengths（強み）', 'collapsed' => false, 'style' => ['bold' => true]],
                    's-2' => ['id' => 's-2', 'parentId' => 'node-root', 'side' => 'right', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'Weaknesses（弱み）', 'collapsed' => false, 'style' => ['bold' => true]],
                    's-3' => ['id' => 's-3', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a0', 'text' => 'Opportunities（機会）', 'collapsed' => false, 'style' => ['bold' => true]],
                    's-4' => ['id' => 's-4', 'parentId' => 'node-root', 'side' => 'left', 'positionMode' => 'auto', 'order' => 'a1', 'text' => 'Threats（脅威）', 'collapsed' => false, 'style' => ['bold' => true]],
                ],
            ];
        }

        return [
            'meta' => [
                'title' => $title,
                'themeId' => 'atelier-light',
                'layoutType' => 'mindmap',
                'canvasGrid' => 'none',
            ],
            'nodes' => [
                'node-root' => [
                    'id' => 'node-root',
                    'parentId' => null,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => $title,
                    'collapsed' => false,
                    'style' => ['bold' => true, 'fontSize' => 19],
                ],
                'node-1' => [
                    'id' => 'node-1',
                    'parentId' => 'node-root',
                    'side' => 'right',
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => 'メイントピック',
                    'collapsed' => false,
                    'style' => [],
                ],
            ],
        ];
    }
}
