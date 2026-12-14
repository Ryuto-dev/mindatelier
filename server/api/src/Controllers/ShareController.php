<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\AccessControl;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class ShareController
{
    private const VALID_MODES = ['share', 'observer', 'embed'];
    private const VALID_PERMS = ['editor', 'commenter', 'viewer', 'observer'];
    private const VALID_OBSERVER_MODES = ['guided', 'free'];

    public static function index(PDO $pdo, array $user, string $mapId): void
    {
        self::assertOwner($pdo, $user, $mapId);

        $stmt = $pdo->prepare(
            'SELECT id, map_id, token, mode, permission, observer_mode, password_hash, expires_at, allow_copy, is_active, created_at
             FROM map_shares
             WHERE map_id = ?
             ORDER BY created_at DESC'
        );
        $stmt->execute([$mapId]);
        $shares = array_map([self::class, 'formatShare'], $stmt->fetchAll());

        Http::json(['shares' => $shares]);
    }

    public static function create(PDO $pdo, array $user, string $mapId): void
    {
        self::assertOwner($pdo, $user, $mapId);
        $body = Http::body();

        $mode = (string) ($body['mode'] ?? 'share');
        if (!in_array($mode, self::VALID_MODES, true)) {
            $mode = 'share';
        }

        $permission = (string) ($body['permission'] ?? 'viewer');
        if (!in_array($permission, self::VALID_PERMS, true)) {
            $permission = 'viewer';
        }
        if ($mode === 'observer' || $mode === 'embed') {
            $permission = 'observer';
        }

        $observerMode = (string) ($body['observerMode'] ?? 'guided');
        if (!in_array($observerMode, self::VALID_OBSERVER_MODES, true)) {
            $observerMode = 'guided';
        }

        $password = isset($body['password']) && is_string($body['password']) ? trim($body['password']) : '';
        $passwordHash = $password !== '' ? password_hash($password, PASSWORD_DEFAULT) : null;

        $expiresAt = null;
        if (isset($body['expiresInHours']) && is_numeric($body['expiresInHours'])) {
            $hours = (int) $body['expiresInHours'];
            if ($hours > 0) {
                $expiresAt = time() + ($hours * 3600);
            }
        }

        $allowCopy = array_key_exists('allowCopy', $body) ? (!empty($body['allowCopy']) ? 1 : 0) : 1;
        if ($mode === 'observer') {
            $allowCopy = 0;
        }

        $id = Database::uuid();
        $token = bin2hex(random_bytes(16));
        $now = time();

        $pdo->prepare(
            'INSERT INTO map_shares (id, map_id, created_by, token, mode, permission, observer_mode, password_hash, expires_at, allow_copy, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        )->execute([
            $id,
            $mapId,
            $user['id'],
            $token,
            $mode,
            $permission,
            $observerMode,
            $passwordHash,
            $expiresAt,
            $allowCopy,
            $now,
        ]);

        $stmt = $pdo->prepare('SELECT * FROM map_shares WHERE id = ?');
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        Http::json(['share' => self::formatShare($row ?: [])], 201);
    }

    public static function update(PDO $pdo, array $user, string $mapId, string $shareId): void
    {
        self::assertOwner($pdo, $user, $mapId);

        $stmt = $pdo->prepare('SELECT * FROM map_shares WHERE id = ? AND map_id = ?');
        $stmt->execute([$shareId, $mapId]);
        $existing = $stmt->fetch();
        if (!is_array($existing)) {
            Http::error('共有リンクが見つかりません。', 404);
        }

        $body = Http::body();
        $permission = (string) ($existing['permission'] ?? 'viewer');
        if (isset($body['permission']) && is_string($body['permission']) && in_array($body['permission'], self::VALID_PERMS, true)) {
            $permission = $body['permission'];
        }

        $observerMode = (string) ($existing['observer_mode'] ?? 'guided');
        if (isset($body['observerMode']) && is_string($body['observerMode']) && in_array($body['observerMode'], self::VALID_OBSERVER_MODES, true)) {
            $observerMode = $body['observerMode'];
        }

        $allowCopy = array_key_exists('allowCopy', $body)
            ? (!empty($body['allowCopy']) ? 1 : 0)
            : (int) $existing['allow_copy'];

        $isActive = array_key_exists('isActive', $body)
            ? (!empty($body['isActive']) ? 1 : 0)
            : (int) $existing['is_active'];

        $token = (string) $existing['token'];
        if (!empty($body['regenerateToken'])) {
            $token = bin2hex(random_bytes(16));
        }

        $passwordHash = $existing['password_hash'];
        if (array_key_exists('password', $body)) {
            $pw = is_string($body['password']) ? trim($body['password']) : '';
            $passwordHash = $pw !== '' ? password_hash($pw, PASSWORD_DEFAULT) : null;
        }

        $expiresAt = $existing['expires_at'];
        if (array_key_exists('expiresInHours', $body)) {
            if ($body['expiresInHours'] === null || $body['expiresInHours'] === 0) {
                $expiresAt = null;
            } elseif (is_numeric($body['expiresInHours']) && (int) $body['expiresInHours'] > 0) {
                $expiresAt = time() + ((int) $body['expiresInHours'] * 3600);
            }
        }

        $pdo->prepare(
            'UPDATE map_shares
             SET token = ?, permission = ?, observer_mode = ?, password_hash = ?, expires_at = ?, allow_copy = ?, is_active = ?
             WHERE id = ? AND map_id = ?'
        )->execute([$token, $permission, $observerMode, $passwordHash, $expiresAt, $allowCopy, $isActive, $shareId, $mapId]);

        $stmt = $pdo->prepare('SELECT * FROM map_shares WHERE id = ?');
        $stmt->execute([$shareId]);
        Http::json(['share' => self::formatShare($stmt->fetch() ?: [])]);
    }

    public static function delete(PDO $pdo, array $user, string $mapId, string $shareId): void
    {
        self::assertOwner($pdo, $user, $mapId);
        $pdo->prepare('DELETE FROM map_shares WHERE id = ? AND map_id = ?')->execute([$shareId, $mapId]);
        Http::json(['ok' => true]);
    }

    public static function getPublicMap(PDO $pdo, string $token): void
    {
        $resolved = AccessControl::resolveByToken($pdo, $token);
        self::respondPublicPayload($pdo, $resolved);
    }

    public static function unlockPublicMap(PDO $pdo, string $token): void
    {
        $body = Http::body();
        $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : null;
        $resolved = AccessControl::resolveByToken($pdo, $token, $password);
        self::respondPublicPayload($pdo, $resolved);
    }

    public static function downloadPublicAttachment(PDO $pdo, string $token, string $attId): never
    {
        $resolved = AccessControl::resolveByToken($pdo, $token);
        $mapId = (string) $resolved['map']['id'];

        $stmt = $pdo->prepare('SELECT * FROM attachments WHERE id = ? AND map_id = ?');
        $stmt->execute([$attId, $mapId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            Http::error('添付ファイルが見つかりません。', 404);
        }

        AttachmentController::serveAttachmentRow($row);
    }

    public static function votePublicMap(PDO $pdo, string $token): void
    {
        $resolved = AccessControl::resolveByToken($pdo, $token);
        if (!AccessControl::hasRank($resolved['permission'], 'commenter')) {
            Http::error('投票権限がありません。', 403);
        }

        $body = Http::body();
        $nodeId = trim((string) ($body['nodeId'] ?? ''));
        $voterKey = trim((string) ($body['voterKey'] ?? ''));
        $delta = (int) ($body['delta'] ?? 0);

        if ($nodeId === '' || $voterKey === '' || !in_array($delta, [-1, 1], true)) {
            Http::error('不正な投票パラメータです。', 422);
        }

        $mapId = (string) $resolved['map']['id'];
        $pdo->exec('BEGIN IMMEDIATE');
        try {
            $stmt = $pdo->prepare('SELECT document_json FROM maps WHERE id = ? AND deleted_at IS NULL');
            $stmt->execute([$mapId]);
            $row = $stmt->fetch();
            if (!is_array($row)) {
                $pdo->exec('ROLLBACK');
                Http::error('プロジェクトが見つかりません。', 404);
            }

            $doc = json_decode((string) $row['document_json'], true);
            if (!is_array($doc)) {
                $pdo->exec('ROLLBACK');
                Http::error('ドキュメントが破損しています。', 500);
            }

            $voteSession = $doc['session']['voteSession'] ?? null;
            if (!is_array($voteSession) || empty($voteSession['active'])) {
                $pdo->exec('ROLLBACK');
                Http::error('現在開催中の投票セッションがありません。', 409);
            }

            if (!isset($doc['nodes'][$nodeId])) {
                $pdo->exec('ROLLBACK');
                Http::error('対象ノードが見つかりません。', 404);
            }

            $maxVotes = max(1, (int) ($voteSession['maxVotesPerUser'] ?? 3));
            $votes = isset($voteSession['votes']) && is_array($voteSession['votes']) ? $voteSession['votes'] : [];
            $userVotes = isset($votes[$voterKey]) && is_array($votes[$voterKey]) ? $votes[$voterKey] : [];

            $totalCast = 0;
            foreach ($userVotes as $cnt) {
                $totalCast += max(0, (int) $cnt);
            }

            $curNodeVotes = max(0, (int) ($userVotes[$nodeId] ?? 0));
            if ($delta > 0) {
                if ($totalCast >= $maxVotes) {
                    $pdo->exec('ROLLBACK');
                    Http::error("投票上限（{$maxVotes}票）に達しています。", 422);
                }
                $userVotes[$nodeId] = $curNodeVotes + 1;
            } else {
                if ($curNodeVotes <= 0) {
                    $pdo->exec('ROLLBACK');
                    Http::json(['voteSession' => $voteSession]);
                }
                if ($curNodeVotes === 1) {
                    unset($userVotes[$nodeId]);
                } else {
                    $userVotes[$nodeId] = $curNodeVotes - 1;
                }
            }

            if (count($userVotes) === 0) {
                unset($votes[$voterKey]);
            } else {
                $votes[$voterKey] = $userVotes;
            }
            $voteSession['votes'] = count($votes) === 0 ? new \stdClass() : $votes;
            if (!isset($doc['session']) || !is_array($doc['session'])) {
                $doc['session'] = [];
            }
            $doc['session']['voteSession'] = $voteSession;

            $now = time();
            $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $pdo->prepare('UPDATE maps SET document_json = ?, updated_at = ? WHERE id = ?')
                ->execute([$docJson, $now, $mapId]);
            $pdo->exec('COMMIT');

            Http::json(['voteSession' => $voteSession]);
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->exec('ROLLBACK');
            }
            throw $e;
        }
    }

    /**
     * @param array{permission: string, map: array<string, mixed>, share: array<string, mixed>} $resolved
     */
    private static function respondPublicPayload(PDO $pdo, array $resolved): never
    {
        $map = $resolved['map'];
        $share = $resolved['share'];
        $mapId = (string) $map['id'];

        $doc = json_decode((string) $map['document_json'], true);
        if (!is_array($doc)) {
            $doc = ['meta' => ['title' => (string) $map['title'], 'themeId' => 'atelier-light', 'layoutType' => 'mindmap', 'canvasGrid' => 'none'], 'nodes' => []];
        }

        $seqStmt = $pdo->prepare('SELECT COALESCE(MAX(seq), 0) AS latest_seq FROM map_updates WHERE map_id = ?');
        $seqStmt->execute([$mapId]);
        $latestSeq = (int) ($seqStmt->fetch()['latest_seq'] ?? 0);

        $camStmt = $pdo->prepare(
            "SELECT camera_json FROM map_presence
             WHERE map_id = ? AND camera_json IS NOT NULL AND updated_at >= ?
             ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, updated_at DESC
             LIMIT 1"
        );
        $camStmt->execute([$mapId, time() - 25]);
        $camRow = $camStmt->fetch();
        $hostCamera = is_array($camRow) && is_string($camRow['camera_json'])
            ? json_decode($camRow['camera_json'], true)
            : null;

        Http::json([
            'map' => [
                'id' => $mapId,
                'title' => (string) $map['title'],
                'document' => $doc,
                'yjsState' => $map['yjs_state_b64'] ?? null,
                'latestSeq' => $latestSeq,
                'updatedAt' => (int) $map['updated_at'],
            ],
            'share' => [
                'id' => (string) $share['id'],
                'mode' => (string) $share['mode'],
                'permission' => $resolved['permission'],
                'observerMode' => (string) $share['observer_mode'],
                'allowCopy' => ((int) $share['allow_copy']) === 1,
                'expiresAt' => $share['expires_at'] !== null ? (int) $share['expires_at'] : null,
            ],
            'hostCamera' => is_array($hostCamera) ? $hostCamera : null,
        ]);
    }

    private static function assertOwner(PDO $pdo, array $user, string $mapId): void
    {
        $stmt = $pdo->prepare('SELECT id FROM maps WHERE id = ? AND owner_id = ? AND deleted_at IS NULL');
        $stmt->execute([$mapId, $user['id']]);
        if (!$stmt->fetch()) {
            Http::error('プロジェクトが見つかりません。', 404);
        }
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private static function formatShare(array $r): array
    {
        return [
            'id' => (string) ($r['id'] ?? ''),
            'mapId' => (string) ($r['map_id'] ?? ''),
            'token' => (string) ($r['token'] ?? ''),
            'mode' => (string) ($r['mode'] ?? 'share'),
            'permission' => (string) ($r['permission'] ?? 'viewer'),
            'observerMode' => (string) ($r['observer_mode'] ?? 'guided'),
            'hasPassword' => !empty($r['password_hash']),
            'expiresAt' => isset($r['expires_at']) && $r['expires_at'] !== null ? (int) $r['expires_at'] : null,
            'allowCopy' => ((int) ($r['allow_copy'] ?? 1)) === 1,
            'isActive' => ((int) ($r['is_active'] ?? 1)) === 1,
            'createdAt' => (int) ($r['created_at'] ?? 0),
        ];
    }
}
