<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\AccessControl;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class SyncController
{
    public static function syncOwned(PDO $pdo, array $user, string $mapId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::handleSync($pdo, $access['map'], $access['permission']);
    }

    public static function syncPublic(PDO $pdo, string $token): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::handleSync($pdo, $access['map'], $access['permission']);
    }

    public static function signalOwned(PDO $pdo, array $user, string $mapId): void
    {
        $access = AccessControl::resolveMapAccess($pdo, $mapId, $user);
        self::handleSignal($pdo, (string) $access['map']['id']);
    }

    public static function signalPublic(PDO $pdo, string $token): void
    {
        $access = AccessControl::resolveByToken($pdo, $token);
        self::handleSignal($pdo, (string) $access['map']['id']);
    }

    /**
     * @param array<string, mixed> $map
     */
    private static function handleSync(PDO $pdo, array $map, string $permission): void
    {
        $mapId = (string) $map['id'];
        $body = Http::body();
        $now = time();

        $sinceSeq = max(0, (int) ($body['sinceSeq'] ?? 0));
        $clientId = trim((string) ($body['clientId'] ?? ''));
        if ($clientId === '' || strlen($clientId) > 64) {
            Http::error('clientId が必要です。', 422);
        }

        $userName = mb_substr(trim((string) ($body['userName'] ?? 'Guest')), 0, 48) ?: 'Guest';
        $avatarColor = preg_match('/^#[0-9a-fA-F]{6}$/', (string) ($body['avatarColor'] ?? '')) === 1
            ? (string) $body['avatarColor']
            : '#6366f1';

        $canEdit = AccessControl::hasRank($permission, 'editor');

        if ($canEdit) {
            $updates = $body['updates'] ?? [];
            if (is_array($updates) && count($updates) > 0) {
                $ins = $pdo->prepare(
                    'INSERT INTO map_updates (map_id, client_id, user_name, update_b64, created_at) VALUES (?, ?, ?, ?, ?)'
                );
                $count = 0;
                foreach ($updates as $u) {
                    if ($count >= 50) {
                        break;
                    }
                    if (is_string($u) && $u !== '' && strlen($u) <= 2000000) {
                        $ins->execute([$mapId, $clientId, $userName, $u, $now]);
                        $count++;
                    }
                }
            }

            $hasDoc = isset($body['fullDocument']) && is_array($body['fullDocument']);
            $hasYjs = isset($body['yjsState']) && is_string($body['yjsState']) && $body['yjsState'] !== '';
            $hasThumb = isset($body['thumbnailSvg']) && is_string($body['thumbnailSvg']);

            if ($hasDoc || $hasYjs) {
                $existingDoc = json_decode((string) $map['document_json'], true);
                $doc = $hasDoc ? $body['fullDocument'] : $existingDoc;
                if (is_array($doc)) {
                    // Merge server-side commenter votes so editor sync does not clobber commenter dot votes
                    if (
                        is_array($existingDoc)
                        && isset($existingDoc['session']['voteSession'])
                        && is_array($existingDoc['session']['voteSession'])
                        && isset($doc['session']['voteSession'])
                        && is_array($doc['session']['voteSession'])
                        && ($existingDoc['session']['voteSession']['id'] ?? '') === ($doc['session']['voteSession']['id'] ?? '')
                    ) {
                        $existingVotes = $existingDoc['session']['voteSession']['votes'] ?? [];
                        $clientVotes = $doc['session']['voteSession']['votes'] ?? [];
                        if (is_array($existingVotes) && is_array($clientVotes)) {
                            foreach ($existingVotes as $voterKey => $vMap) {
                                if (str_starts_with((string) $voterKey, 'guest-') || str_starts_with((string) $voterKey, 'commenter-')) {
                                    $clientVotes[$voterKey] = $vMap;
                                }
                            }
                            $doc['session']['voteSession']['votes'] = count($clientVotes) === 0 ? new \stdClass() : $clientVotes;
                        }
                    }

                    $title = MapController::extractTitleFromDoc($doc, (string) $map['title']);
                    if (!isset($doc['meta']) || !is_array($doc['meta'])) {
                        $doc['meta'] = [];
                    }
                    $doc['meta']['title'] = $title;
                    $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    $plainText = Database::extractPlainText($doc);
                    $yjsState = $hasYjs ? (string) $body['yjsState'] : ($map['yjs_state_b64'] ?? null);
                    $thumb = $hasThumb ? (string) $body['thumbnailSvg'] : ($map['thumbnail_svg'] ?? null);

                    $pdo->prepare(
                        'UPDATE maps SET title = ?, document_json = ?, yjs_state_b64 = ?, plain_text = ?, thumbnail_svg = ?, updated_at = ? WHERE id = ?'
                    )->execute([$title, $docJson, $yjsState, $plainText, $thumb, $now, $mapId]);

                    Database::syncFts($pdo, $mapId, $title, $plainText);
                    Database::syncMapLinks($pdo, (string) $map['owner_id'], $mapId, $doc);
                    Database::maybeRecordSnapshot($pdo, $mapId, null, $userName, $doc, '共同編集同期', false);
                }
            }

            // Compaction when delta log grows large and full state snapshot is saved
            $cntStmt = $pdo->prepare('SELECT COUNT(*) AS cnt FROM map_updates WHERE map_id = ?');
            $cntStmt->execute([$mapId]);
            $cnt = (int) ($cntStmt->fetch()['cnt'] ?? 0);
            if ($cnt > 220) {
                $pdo->prepare(
                    'DELETE FROM map_updates WHERE map_id = ? AND seq <= (
                        SELECT seq FROM map_updates WHERE map_id = ? ORDER BY seq DESC LIMIT 1 OFFSET 100
                    )'
                )->execute([$mapId, $mapId]);
            }
        }

        // Update presence (only if observer/viewer doesn't fake owner role)
        $presence = is_array($body['presence'] ?? null) ? $body['presence'] : [];
        $cursorX = isset($presence['cursorX']) && is_numeric($presence['cursorX']) ? (float) $presence['cursorX'] : null;
        $cursorY = isset($presence['cursorY']) && is_numeric($presence['cursorY']) ? (float) $presence['cursorY'] : null;
        $selectedNodeId = isset($presence['selectedNodeId']) && is_string($presence['selectedNodeId'])
            ? mb_substr($presence['selectedNodeId'], 0, 64)
            : null;
        $cameraJson = null;
        if (isset($presence['camera']) && is_array($presence['camera'])) {
            $cameraJson = json_encode([
                'x' => (float) ($presence['camera']['x'] ?? 0),
                'y' => (float) ($presence['camera']['y'] ?? 0),
                'zoom' => (float) ($presence['camera']['zoom'] ?? 1),
            ]);
        }

        $pdo->prepare(
            'INSERT OR REPLACE INTO map_presence
             (map_id, client_id, user_id, user_name, avatar_color, role, cursor_x, cursor_y, selected_node_id, camera_json, updated_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$mapId, $clientId, $userName, $avatarColor, $permission, $cursorX, $cursorY, $selectedNodeId, $cameraJson, $now]);

        // Prune stale presences
        $pdo->prepare('DELETE FROM map_presence WHERE map_id = ? AND updated_at < ?')
            ->execute([$mapId, $now - 20]);

        // Fetch remote Yjs updates
        $updStmt = $pdo->prepare(
            'SELECT seq, client_id, user_name, update_b64, created_at
             FROM map_updates
             WHERE map_id = ? AND seq > ? AND client_id != ?
             ORDER BY seq ASC
             LIMIT 100'
        );
        $updStmt->execute([$mapId, $sinceSeq, $clientId]);
        $remoteUpdates = array_map(static fn (array $r): array => [
            'seq' => (int) $r['seq'],
            'clientId' => (string) $r['client_id'],
            'userName' => (string) $r['user_name'],
            'data' => (string) $r['update_b64'],
        ], $updStmt->fetchAll());

        $maxStmt = $pdo->prepare('SELECT COALESCE(MAX(seq), 0) AS latest_seq FROM map_updates WHERE map_id = ?');
        $maxStmt->execute([$mapId]);
        $latestSeq = (int) ($maxStmt->fetch()['latest_seq'] ?? 0);

        // Fetch active peers
        $peerStmt = $pdo->prepare(
            'SELECT client_id, user_name, avatar_color, role, cursor_x, cursor_y, selected_node_id, camera_json, updated_at
             FROM map_presence
             WHERE map_id = ? AND updated_at >= ?
             ORDER BY updated_at DESC'
        );
        $peerStmt->execute([$mapId, $now - 15]);
        $peers = [];
        $hostCamera = null;
        foreach ($peerStmt->fetchAll() as $p) {
            if ($hostCamera === null && in_array((string) $p['role'], ['owner', 'editor'], true) && is_string($p['camera_json'])) {
                $decodedCam = json_decode($p['camera_json'], true);
                if (is_array($decodedCam)) {
                    $hostCamera = $decodedCam;
                }
            }
            if ((string) $p['client_id'] === $clientId) {
                continue;
            }
            $peers[] = [
                'clientId' => (string) $p['client_id'],
                'userName' => (string) $p['user_name'],
                'avatarColor' => (string) $p['avatar_color'],
                'role' => (string) $p['role'],
                'cursorX' => $p['cursor_x'] !== null ? (float) $p['cursor_x'] : null,
                'cursorY' => $p['cursor_y'] !== null ? (float) $p['cursor_y'] : null,
                'selectedNodeId' => $p['selected_node_id'] !== null ? (string) $p['selected_node_id'] : null,
                'updatedAt' => (int) $p['updated_at'],
            ];
        }

        // Latest server voteSession & updated doc fallback when viewer has no Yjs updates
        $freshStmt = $pdo->prepare('SELECT document_json FROM maps WHERE id = ?');
        $freshStmt->execute([$mapId]);
        $freshDoc = json_decode((string) ($freshStmt->fetch()['document_json'] ?? '{}'), true);
        $voteSession = is_array($freshDoc) ? ($freshDoc['session']['voteSession'] ?? null) : null;

        Http::json([
            'latestSeq' => $latestSeq,
            'updates' => $remoteUpdates,
            'peers' => $peers,
            'hostCamera' => $hostCamera,
            'voteSession' => $voteSession,
        ]);
    }

    private static function handleSignal(PDO $pdo, string $mapId): void
    {
        $body = Http::body();
        $clientId = trim((string) ($body['clientId'] ?? ''));
        if ($clientId === '') {
            Http::error('clientId が必要です。', 422);
        }
        $now = time();

        // Outgoing signal
        if (!empty($body['toClientId']) && !empty($body['type']) && isset($body['payload'])) {
            $toClientId = trim((string) $body['toClientId']);
            $sigType = trim((string) $body['type']);
            $payloadJson = json_encode($body['payload'], JSON_UNESCAPED_SLASHES);
            if ($toClientId !== '' && in_array($sigType, ['offer', 'answer', 'ice'], true) && is_string($payloadJson) && strlen($payloadJson) <= 65536) {
                $pdo->prepare(
                    'INSERT INTO webrtc_signals (map_id, from_client_id, to_client_id, signal_type, payload_json, created_at)
                     VALUES (?, ?, ?, ?, ?, ?)'
                )->execute([$mapId, $clientId, $toClientId, $sigType, $payloadJson, $now]);
            }
        }

        // Cleanup old signals
        $pdo->prepare('DELETE FROM webrtc_signals WHERE map_id = ? AND created_at < ?')
            ->execute([$mapId, $now - 60]);

        // Poll incoming signals addressed to clientId and consume them
        $stmt = $pdo->prepare(
            'SELECT id, from_client_id, signal_type, payload_json
             FROM webrtc_signals
             WHERE map_id = ? AND to_client_id = ?
             ORDER BY id ASC
             LIMIT 30'
        );
        $stmt->execute([$mapId, $clientId]);
        $rows = $stmt->fetchAll();

        $signals = [];
        $ids = [];
        foreach ($rows as $r) {
            $ids[] = (int) $r['id'];
            $signals[] = [
                'fromClientId' => (string) $r['from_client_id'],
                'type' => (string) $r['signal_type'],
                'payload' => json_decode((string) $r['payload_json'], true),
            ];
        }

        if (count($ids) > 0) {
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $pdo->prepare("DELETE FROM webrtc_signals WHERE id IN ({$placeholders})")->execute($ids);
        }

        Http::json(['signals' => $signals]);
    }
}
