<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\AccessControl;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class MonitorController
{
    private const VALID_MODES = ['follow', 'spotlight', 'presentation'];

    public static function register(PDO $pdo): void
    {
        $now = time();
        // Garbage-collect abandoned waiting/closed sessions older than 2 hours
        $pdo->prepare('DELETE FROM monitor_sessions WHERE last_heartbeat < ?')
            ->execute([$now - 7200]);

        $code = '';
        for ($i = 0; $i < 10; $i++) {
            $num = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $candidate = substr($num, 0, 3) . '-' . substr($num, 3, 3);
            $chk = $pdo->prepare('SELECT id FROM monitor_sessions WHERE code = ?');
            $chk->execute([$candidate]);
            if (!$chk->fetch()) {
                $code = $candidate;
                break;
            }
        }
        if ($code === '') {
            Http::error('モニターコードの発行に失敗しました。', 500);
        }

        $id = Database::uuid();
        $monitorToken = bin2hex(random_bytes(16));

        $pdo->prepare(
            'INSERT INTO monitor_sessions (id, code, monitor_token, status, clean_view, frozen, blackout, allow_map_switch, last_heartbeat, created_at)
             VALUES (?, ?, ?, \'waiting\', 1, 0, 0, 0, ?, ?)'
        )->execute([$id, $code, $monitorToken, $now, $now]);

        Http::json([
            'sessionId' => $id,
            'code' => $code,
            'monitorToken' => $monitorToken,
        ], 201);
    }

    public static function stream(PDO $pdo, string $sessionId): void
    {
        $session = self::requireMonitorSession($pdo, $sessionId);
        $now = time();

        $pdo->prepare('UPDATE monitor_sessions SET last_heartbeat = ? WHERE id = ?')
            ->execute([$now, $sessionId]);

        $status = (string) $session['status'];
        $mapId = $session['map_id'] !== null ? (string) $session['map_id'] : null;

        if ($status !== 'paired' || $mapId === null) {
            Http::json([
                'status' => $status,
                'code' => (string) $session['code'],
                'map' => null,
            ]);
        }

        $stmt = $pdo->prepare('SELECT * FROM maps WHERE id = ? AND deleted_at IS NULL');
        $stmt->execute([$mapId]);
        $map = $stmt->fetch();
        if (!is_array($map)) {
            Http::json([
                'status' => 'closed',
                'code' => (string) $session['code'],
                'map' => null,
            ]);
        }

        $cleanView = ((int) $session['clean_view']) === 1;
        $doc = json_decode((string) $map['document_json'], true);
        if (is_array($doc) && $cleanView && isset($doc['nodes']) && is_array($doc['nodes'])) {
            foreach ($doc['nodes'] as $nid => $node) {
                if (is_array($node) && isset($node['noteMarkdown'])) {
                    unset($doc['nodes'][$nid]['noteMarkdown']);
                }
            }
        }

        $sinceSeq = max(0, (int) ($_GET['sinceSeq'] ?? 0));
        $updStmt = $pdo->prepare(
            'SELECT seq, client_id, user_name, update_b64
             FROM map_updates
             WHERE map_id = ? AND seq > ?
             ORDER BY seq ASC
             LIMIT 100'
        );
        $updStmt->execute([$mapId, $sinceSeq]);
        $updates = array_map(static fn (array $r): array => [
            'seq' => (int) $r['seq'],
            'clientId' => (string) $r['client_id'],
            'userName' => (string) $r['user_name'],
            'data' => (string) $r['update_b64'],
        ], $updStmt->fetchAll());

        $maxStmt = $pdo->prepare('SELECT COALESCE(MAX(seq), 0) AS latest_seq FROM map_updates WHERE map_id = ?');
        $maxStmt->execute([$mapId]);
        $latestSeq = (int) ($maxStmt->fetch()['latest_seq'] ?? 0);

        $camera = is_string($session['camera_json']) ? json_decode($session['camera_json'], true) : null;

        Http::json([
            'status' => 'paired',
            'code' => (string) $session['code'],
            'projectionMode' => (string) $session['projection_mode'],
            'spotlightNodeId' => $session['spotlight_node_id'] !== null ? (string) $session['spotlight_node_id'] : null,
            'cleanView' => $cleanView,
            'frozen' => ((int) $session['frozen']) === 1,
            'blackout' => ((int) $session['blackout']) === 1,
            'allowMapSwitch' => ((int) $session['allow_map_switch']) === 1,
            'camera' => is_array($camera) ? $camera : null,
            'latestSeq' => $latestSeq,
            'updates' => $cleanView ? [] : $updates,
            'map' => [
                'id' => $mapId,
                'title' => (string) $map['title'],
                'document' => $doc,
                'updatedAt' => (int) $map['updated_at'],
            ],
        ]);
    }

    public static function downloadAttachment(PDO $pdo, string $sessionId, string $attId): never
    {
        $session = self::requireMonitorSession($pdo, $sessionId);
        if ((string) $session['status'] !== 'paired' || empty($session['map_id'])) {
            Http::error('モニターはペアリングされていません。', 403);
        }
        $stmt = $pdo->prepare('SELECT * FROM attachments WHERE id = ? AND map_id = ?');
        $stmt->execute([$attId, (string) $session['map_id']]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('添付ファイルが見つかりません。', 404);
        }
        AttachmentController::serveAttachmentRow($row);
    }

    public static function pair(PDO $pdo, array $user): void
    {
        $bucket = 'monitor_pair:' . hash('sha256', (string) $user['id'] . '|' . AccessControl::clientIp());
        AccessControl::checkRateLimit($pdo, $bucket, 20, 300);

        $body = Http::body();
        $digits = preg_replace('/\D+/', '', (string) ($body['code'] ?? ''));
        if (!is_string($digits) || strlen($digits) !== 6) {
            Http::error('6桁のペアリングコードを入力してください。', 422);
        }
        $formattedCode = substr($digits, 0, 3) . '-' . substr($digits, 3, 3);

        $mapId = trim((string) ($body['mapId'] ?? ''));
        if ($mapId === '') {
            Http::error('mapId が必要です。', 422);
        }

        $chkMap = $pdo->prepare('SELECT id FROM maps WHERE id = ? AND owner_id = ? AND deleted_at IS NULL');
        $chkMap->execute([$mapId, $user['id']]);
        if (!$chkMap->fetch()) {
            Http::error('投影するプロジェクトが見つかりません。', 404);
        }

        $stmt = $pdo->prepare('SELECT * FROM monitor_sessions WHERE code = ?');
        $stmt->execute([$formattedCode]);
        $session = $stmt->fetch();
        if (!is_array($session) || (string) $session['status'] === 'closed') {
            Http::error('有効なモニターコードが見つかりません。モニター側の画面を確認してください。', 404);
        }

        AccessControl::clearRateLimit($pdo, $bucket);

        $mode = (string) ($body['projectionMode'] ?? 'follow');
        if (!in_array($mode, self::VALID_MODES, true)) {
            $mode = 'follow';
        }
        $cleanView = array_key_exists('cleanView', $body) ? (!empty($body['cleanView']) ? 1 : 0) : 1;
        $allowMapSwitch = array_key_exists('allowMapSwitch', $body) ? (!empty($body['allowMapSwitch']) ? 1 : 0) : 0;
        $spotlightNodeId = isset($body['spotlightNodeId']) && is_string($body['spotlightNodeId']) ? $body['spotlightNodeId'] : null;
        $now = time();

        $pdo->prepare(
            'UPDATE monitor_sessions
             SET map_id = ?, host_user_id = ?, host_client_id = ?, status = \'paired\',
                 projection_mode = ?, spotlight_node_id = ?, clean_view = ?, frozen = 0, blackout = 0,
                 allow_map_switch = ?, paired_at = ?
             WHERE id = ?'
        )->execute([
            $mapId,
            $user['id'],
            isset($body['clientId']) && is_string($body['clientId']) ? $body['clientId'] : null,
            $mode,
            $spotlightNodeId,
            $cleanView,
            $allowMapSwitch,
            $now,
            (string) $session['id'],
        ]);

        $stmt = $pdo->prepare('SELECT * FROM monitor_sessions WHERE id = ?');
        $stmt->execute([(string) $session['id']]);
        Http::json(['monitor' => self::formatMonitor($stmt->fetch() ?: [])]);
    }

    public static function active(PDO $pdo, array $user): void
    {
        $mapId = isset($_GET['mapId']) && is_string($_GET['mapId']) ? trim($_GET['mapId']) : '';
        $now = time();
        if ($mapId !== '') {
            $stmt = $pdo->prepare(
                'SELECT * FROM monitor_sessions
                 WHERE host_user_id = ? AND status = \'paired\' AND (map_id = ? OR allow_map_switch = 1) AND last_heartbeat >= ?
                 ORDER BY paired_at DESC'
            );
            $stmt->execute([$user['id'], $mapId, $now - 60]);
        } else {
            $stmt = $pdo->prepare(
                'SELECT * FROM monitor_sessions
                 WHERE host_user_id = ? AND status = \'paired\' AND last_heartbeat >= ?
                 ORDER BY paired_at DESC'
            );
            $stmt->execute([$user['id'], $now - 60]);
        }

        $monitors = array_map([self::class, 'formatMonitor'], $stmt->fetchAll());
        Http::json(['monitors' => $monitors]);
    }

    public static function control(PDO $pdo, array $user, string $sessionId): void
    {
        $stmt = $pdo->prepare('SELECT * FROM monitor_sessions WHERE id = ? AND host_user_id = ?');
        $stmt->execute([$sessionId, $user['id']]);
        $existing = $stmt->fetch();
        if (!is_array($existing)) {
            Http::error('モニターセッションが見つかりません。', 404);
        }

        $body = Http::body();
        $mode = (string) $existing['projection_mode'];
        if (isset($body['projectionMode']) && is_string($body['projectionMode']) && in_array($body['projectionMode'], self::VALID_MODES, true)) {
            $mode = $body['projectionMode'];
        }

        $spotlightNodeId = array_key_exists('spotlightNodeId', $body)
            ? (is_string($body['spotlightNodeId']) && $body['spotlightNodeId'] !== '' ? $body['spotlightNodeId'] : null)
            : ($existing['spotlight_node_id'] !== null ? (string) $existing['spotlight_node_id'] : null);

        $cleanView = array_key_exists('cleanView', $body) ? (!empty($body['cleanView']) ? 1 : 0) : (int) $existing['clean_view'];
        $frozen = array_key_exists('frozen', $body) ? (!empty($body['frozen']) ? 1 : 0) : (int) $existing['frozen'];
        $blackout = array_key_exists('blackout', $body) ? (!empty($body['blackout']) ? 1 : 0) : (int) $existing['blackout'];
        $allowMapSwitch = array_key_exists('allowMapSwitch', $body) ? (!empty($body['allowMapSwitch']) ? 1 : 0) : (int) $existing['allow_map_switch'];

        $mapId = $existing['map_id'];
        if (isset($body['mapId']) && is_string($body['mapId']) && $body['mapId'] !== '') {
            $chk = $pdo->prepare('SELECT id FROM maps WHERE id = ? AND owner_id = ? AND deleted_at IS NULL');
            $chk->execute([$body['mapId'], $user['id']]);
            if ($chk->fetch()) {
                $mapId = $body['mapId'];
            }
        }

        $cameraJson = $existing['camera_json'];
        if (isset($body['camera']) && is_array($body['camera'])) {
            $cameraJson = json_encode([
                'x' => (float) ($body['camera']['x'] ?? 0),
                'y' => (float) ($body['camera']['y'] ?? 0),
                'zoom' => (float) ($body['camera']['zoom'] ?? 1),
            ]);
        }

        $pdo->prepare(
            'UPDATE monitor_sessions
             SET map_id = ?, projection_mode = ?, spotlight_node_id = ?, clean_view = ?, frozen = ?, blackout = ?, allow_map_switch = ?, camera_json = ?
             WHERE id = ? AND host_user_id = ?'
        )->execute([$mapId, $mode, $spotlightNodeId, $cleanView, $frozen, $blackout, $allowMapSwitch, $cameraJson, $sessionId, $user['id']]);

        $stmt = $pdo->prepare('SELECT * FROM monitor_sessions WHERE id = ?');
        $stmt->execute([$sessionId]);
        Http::json(['monitor' => self::formatMonitor($stmt->fetch() ?: [])]);
    }

    public static function disconnect(PDO $pdo, array $user, string $sessionId): void
    {
        $stmt = $pdo->prepare('SELECT id FROM monitor_sessions WHERE id = ? AND host_user_id = ?');
        $stmt->execute([$sessionId, $user['id']]);
        if (!$stmt->fetch()) {
            Http::error('モニターセッションが見つかりません。', 404);
        }

        $pdo->prepare('UPDATE monitor_sessions SET status = \'closed\', map_id = NULL WHERE id = ?')
            ->execute([$sessionId]);
        Http::json(['ok' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    private static function requireMonitorSession(PDO $pdo, string $sessionId): array
    {
        $token = (string) ($_GET['token'] ?? $_SERVER['HTTP_X_MONITOR_TOKEN'] ?? '');
        $stmt = $pdo->prepare('SELECT * FROM monitor_sessions WHERE id = ?');
        $stmt->execute([$sessionId]);
        $row = $stmt->fetch();
        if (!is_array($row) || $token === '' || !hash_equals((string) $row['monitor_token'], $token)) {
            Http::error('モニターセッション認証に失敗しました。', 401);
        }
        return $row;
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private static function formatMonitor(array $r): array
    {
        $camera = is_string($r['camera_json'] ?? null) ? json_decode((string) $r['camera_json'], true) : null;
        return [
            'id' => (string) ($r['id'] ?? ''),
            'code' => (string) ($r['code'] ?? ''),
            'mapId' => isset($r['map_id']) && $r['map_id'] !== null ? (string) $r['map_id'] : null,
            'status' => (string) ($r['status'] ?? 'waiting'),
            'projectionMode' => (string) ($r['projection_mode'] ?? 'follow'),
            'spotlightNodeId' => isset($r['spotlight_node_id']) && $r['spotlight_node_id'] !== null ? (string) $r['spotlight_node_id'] : null,
            'cleanView' => ((int) ($r['clean_view'] ?? 1)) === 1,
            'frozen' => ((int) ($r['frozen'] ?? 0)) === 1,
            'blackout' => ((int) ($r['blackout'] ?? 0)) === 1,
            'allowMapSwitch' => ((int) ($r['allow_map_switch'] ?? 0)) === 1,
            'camera' => is_array($camera) ? $camera : null,
            'pairedAt' => isset($r['paired_at']) && $r['paired_at'] !== null ? (int) $r['paired_at'] : null,
            'lastHeartbeat' => (int) ($r['last_heartbeat'] ?? 0),
        ];
    }
}
