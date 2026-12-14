<?php
declare(strict_types=1);

namespace MindAtelier;

use PDO;

final class Database
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        Config::ensureDataDirectories();
        $dsn = 'sqlite:' . Config::dbFile();
        $pdo = new PDO($dsn, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        $pdo->exec('PRAGMA journal_mode = WAL;');
        $pdo->exec('PRAGMA synchronous = NORMAL;');
        $pdo->exec('PRAGMA busy_timeout = 5000;');
        $pdo->exec('PRAGMA foreign_keys = ON;');

        self::$pdo = $pdo;
        return $pdo;
    }

    public static function migrate(PDO $pdo): void
    {
        $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    avatar_color TEXT NOT NULL,
    preferences_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    parent_id TEXT,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS maps (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    folder_id TEXT,
    title TEXT NOT NULL,
    document_json TEXT NOT NULL,
    plain_text TEXT NOT NULL DEFAULT '',
    thumbnail_svg TEXT,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_maps_owner_updated ON maps(owner_id, deleted_at, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_maps_folder ON maps(owner_id, folder_id);

CREATE TABLE IF NOT EXISTS map_tags (
    map_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    PRIMARY KEY (map_id, tag_id),
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    map_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    uploader_id TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    orig_name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    is_image INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE,
    FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attachments_map ON attachments(map_id);

CREATE TABLE IF NOT EXISTS map_links (
    source_map_id TEXT NOT NULL,
    source_node_id TEXT NOT NULL,
    target_map_id TEXT NOT NULL,
    PRIMARY KEY (source_map_id, source_node_id),
    FOREIGN KEY (source_map_id) REFERENCES maps(id) ON DELETE CASCADE,
    FOREIGN KEY (target_map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_map_links_target ON map_links(target_map_id);

CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'personal',
    category TEXT NOT NULL DEFAULT 'カスタム',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    document_json TEXT NOT NULL,
    thumbnail_svg TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS map_shares (
    id TEXT PRIMARY KEY,
    map_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    mode TEXT NOT NULL DEFAULT 'share',
    permission TEXT NOT NULL DEFAULT 'viewer',
    observer_mode TEXT NOT NULL DEFAULT 'guided',
    password_hash TEXT,
    expires_at INTEGER,
    allow_copy INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_map_shares_map ON map_shares(map_id);
CREATE INDEX IF NOT EXISTS idx_map_shares_token ON map_shares(token);

CREATE TABLE IF NOT EXISTS map_updates (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    map_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    user_name TEXT NOT NULL DEFAULT '',
    update_b64 TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_map_updates_map_seq ON map_updates(map_id, seq);

CREATE TABLE IF NOT EXISTS map_presence (
    map_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    user_id TEXT,
    user_name TEXT NOT NULL,
    avatar_color TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    cursor_x REAL,
    cursor_y REAL,
    selected_node_id TEXT,
    camera_json TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (map_id, client_id),
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS webrtc_signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    map_id TEXT NOT NULL,
    from_client_id TEXT NOT NULL,
    to_client_id TEXT NOT NULL,
    signal_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_webrtc_signals_target ON webrtc_signals(map_id, to_client_id, id);

CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    map_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    author_id TEXT,
    author_name TEXT NOT NULL,
    author_color TEXT NOT NULL,
    body TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_comments_map_node ON comments(map_id, node_id, created_at);

CREATE TABLE IF NOT EXISTS monitor_sessions (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    monitor_token TEXT NOT NULL,
    map_id TEXT,
    host_user_id TEXT,
    host_client_id TEXT,
    status TEXT NOT NULL DEFAULT 'waiting',
    projection_mode TEXT NOT NULL DEFAULT 'follow',
    spotlight_node_id TEXT,
    clean_view INTEGER NOT NULL DEFAULT 1,
    frozen INTEGER NOT NULL DEFAULT 0,
    blackout INTEGER NOT NULL DEFAULT 0,
    allow_map_switch INTEGER NOT NULL DEFAULT 0,
    camera_json TEXT,
    paired_at INTEGER,
    last_heartbeat INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_monitor_host ON monitor_sessions(host_user_id, status);

CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS map_snapshots (
    id TEXT PRIMARY KEY,
    map_id TEXT NOT NULL,
    created_by TEXT,
    author_name TEXT NOT NULL DEFAULT 'System',
    summary TEXT NOT NULL DEFAULT '自動保存',
    is_manual INTEGER NOT NULL DEFAULT 0,
    node_count INTEGER NOT NULL DEFAULT 0,
    document_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (map_id) REFERENCES maps(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_map_snapshots_map_time ON map_snapshots(map_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date_ymd TEXT NOT NULL,
    model TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date ON ai_usage_logs(user_id, date_ymd);
SQL);

        // Safe column migrations for existing databases
        $cols = $pdo->query('PRAGMA table_info(maps)')->fetchAll();
        $hasYjsCol = false;
        foreach ($cols as $col) {
            if (($col['name'] ?? '') === 'yjs_state_b64') {
                $hasYjsCol = true;
                break;
            }
        }
        if (!$hasYjsCol) {
            $pdo->exec('ALTER TABLE maps ADD COLUMN yjs_state_b64 TEXT');
        }

        // Optional FTS5 virtual table for ultra-fast full-text search
        try {
            $pdo->exec('CREATE VIRTUAL TABLE IF NOT EXISTS maps_fts USING fts5(map_id UNINDEXED, title, content);');
        } catch (\Throwable) {
            // Environments compiled without FTS5 automatically fall back to LIKE queries
        }
    }

    public static function getSetting(PDO $pdo, string $key, mixed $default = null): mixed
    {
        try {
            $stmt = $pdo->prepare('SELECT value_json FROM settings WHERE key = ?');
            $stmt->execute([$key]);
            $raw = $stmt->fetchColumn();
            if (!is_string($raw) || $raw === '') {
                return $default;
            }
            $decoded = json_decode($raw, true);
            return json_last_error() === JSON_ERROR_NONE ? $decoded : $default;
        } catch (\Throwable) {
            return $default;
        }
    }

    public static function setSetting(PDO $pdo, string $key, mixed $value): void
    {
        $pdo->prepare('INSERT OR REPLACE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)')
            ->execute([$key, json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), time()]);
    }

    /**
     * @param array<string, mixed> $doc
     */
    public static function maybeRecordSnapshot(
        PDO $pdo,
        string $mapId,
        ?string $userId,
        string $authorName,
        array $doc,
        string $summary = '自動保存',
        bool $force = false
    ): ?string {
        $nodes = $doc['nodes'] ?? [];
        $nodeCount = is_array($nodes) ? count($nodes) : 0;
        $now = time();

        if (!$force) {
            $stmt = $pdo->prepare(
                'SELECT created_at, node_count FROM map_snapshots WHERE map_id = ? ORDER BY created_at DESC LIMIT 1'
            );
            $stmt->execute([$mapId]);
            $last = $stmt->fetch();
            if (is_array($last)) {
                $elapsed = $now - (int) $last['created_at'];
                $diff = abs($nodeCount - (int) $last['node_count']);
                if ($elapsed < 180 && $diff < 3) {
                    return null;
                }
            }
        }

        $id = self::uuid();
        $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $pdo->prepare(
            'INSERT INTO map_snapshots (id, map_id, created_by, author_name, summary, is_manual, node_count, document_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $mapId,
            $userId,
            mb_substr($authorName ?: 'System', 0, 64),
            mb_substr($summary ?: '自動保存', 0, 120),
            $force ? 1 : 0,
            $nodeCount,
            $docJson,
            $now,
        ]);

        // Prune automatic snapshots beyond 60 per map
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM map_snapshots WHERE map_id = ? AND is_manual = 0');
        $cntStmt->execute([$mapId]);
        if ((int) $cntStmt->fetchColumn() > 60) {
            $pdo->prepare(
                'DELETE FROM map_snapshots
                 WHERE map_id = ? AND is_manual = 0 AND id NOT IN (
                     SELECT id FROM map_snapshots WHERE map_id = ? AND is_manual = 0 ORDER BY created_at DESC LIMIT 60
                 )'
            )->execute([$mapId, $mapId]);
        }

        return $id;
    }

    public static function syncFts(PDO $pdo, string $mapId, string $title, string $plainText): void
    {
        try {
            $del = $pdo->prepare('DELETE FROM maps_fts WHERE map_id = ?');
            $del->execute([$mapId]);
            $ins = $pdo->prepare('INSERT INTO maps_fts (map_id, title, content) VALUES (?, ?, ?)');
            $ins->execute([$mapId, $title, $plainText]);
        } catch (\Throwable) {
            // Ignore when FTS5 is unavailable
        }
    }

    public static function deleteFts(PDO $pdo, string $mapId): void
    {
        try {
            $del = $pdo->prepare('DELETE FROM maps_fts WHERE map_id = ?');
            $del->execute([$mapId]);
        } catch (\Throwable) {
            // Ignore
        }
    }

    /**
     * @param array<string, mixed> $doc
     */
    public static function syncMapLinks(PDO $pdo, string $ownerId, string $sourceMapId, array $doc): void
    {
        $pdo->prepare('DELETE FROM map_links WHERE source_map_id = ?')->execute([$sourceMapId]);
        $nodes = $doc['nodes'] ?? [];
        if (!is_array($nodes)) {
            return;
        }

        $targets = [];
        foreach ($nodes as $nodeId => $node) {
            if (!is_array($node) || empty($node['portalLink']) || !is_array($node['portalLink'])) {
                continue;
            }
            $targetMapId = $node['portalLink']['targetMapId'] ?? '';
            if (is_string($targetMapId) && $targetMapId !== '' && $targetMapId !== $sourceMapId) {
                $targets[(string) $nodeId] = $targetMapId;
            }
        }

        if (count($targets) === 0) {
            return;
        }

        $uniqueTargets = array_values(array_unique(array_values($targets)));
        $placeholders = implode(',', array_fill(0, count($uniqueTargets), '?'));
        $chk = $pdo->prepare("SELECT id FROM maps WHERE owner_id = ? AND id IN ({$placeholders})");
        $chk->execute(array_merge([$ownerId], $uniqueTargets));
        $validMapIds = array_flip(array_map(static fn ($r): string => (string) $r['id'], $chk->fetchAll()));

        $ins = $pdo->prepare('INSERT OR REPLACE INTO map_links (source_map_id, source_node_id, target_map_id) VALUES (?, ?, ?)');
        foreach ($targets as $nodeId => $targetMapId) {
            if (isset($validMapIds[$targetMapId])) {
                $ins->execute([$sourceMapId, $nodeId, $targetMapId]);
            }
        }
    }

    public static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    /**
     * @param array<string, mixed> $doc
     */
    public static function extractPlainText(array $doc): string
    {
        $chunks = [];
        $nodes = $doc['nodes'] ?? [];
        if (is_array($nodes)) {
            foreach ($nodes as $node) {
                if (is_array($node)) {
                    if (!empty($node['text'])) {
                        $chunks[] = (string) $node['text'];
                    }
                    if (!empty($node['noteMarkdown'])) {
                        $chunks[] = (string) $node['noteMarkdown'];
                    }
                }
            }
        }
        return trim(implode("\n", $chunks));
    }

    /**
     * @return array<string, mixed>
     */
    public static function createWelcomeDocument(string $title = 'MindAtelier へようこそ'): array
    {
        $rootId = 'node-root';
        $b1 = 'node-b1';
        $b1a = 'node-b1a';
        $b1b = 'node-b1b';
        $b1c = 'node-b1c';
        $b2 = 'node-b2';
        $b2a = 'node-b2a';
        $b2b = 'node-b2b';
        $b3 = 'node-b3';
        $b3a = 'node-b3a';
        $b3b = 'node-b3b';
        $b4 = 'node-b4';
        $b4a = 'node-b4a';
        $b4b = 'node-b4b';

        return [
            'meta' => [
                'title' => $title,
                'themeId' => 'atelier-light',
                'layoutType' => 'mindmap',
                'canvasGrid' => 'none',
            ],
            'nodes' => [
                $rootId => [
                    'id' => $rootId,
                    'parentId' => null,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => $title,
                    'collapsed' => false,
                    'style' => ['bold' => true, 'fontSize' => 19],
                ],
                $b1 => [
                    'id' => $b1,
                    'parentId' => $rootId,
                    'side' => 'right',
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => '爆速キーボード操作',
                    'collapsed' => false,
                    'style' => ['bold' => true],
                ],
                $b1a => [
                    'id' => $b1a,
                    'parentId' => $b1,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => 'Tab キーで子トピックを作成',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b1b => [
                    'id' => $b1b,
                    'parentId' => $b1,
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => 'Enter キーで兄弟トピックを作成',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b1c => [
                    'id' => $b1c,
                    'parentId' => $b1,
                    'positionMode' => 'auto',
                    'order' => 'a2',
                    'text' => '矢印キー移動 / Space で開閉',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b2 => [
                    'id' => $b2,
                    'parentId' => $rootId,
                    'side' => 'right',
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => '自動整列 × 手動配置',
                    'collapsed' => false,
                    'style' => ['bold' => true],
                ],
                $b2a => [
                    'id' => $b2a,
                    'parentId' => $b2,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => '他ノードへドラッグで親子付替',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b2b => [
                    'id' => $b2b,
                    'parentId' => $b2,
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => '空白へドラッグで自由位置に配置',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b3 => [
                    'id' => $b3,
                    'parentId' => $rootId,
                    'side' => 'left',
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => 'アウトライン & コマンド',
                    'collapsed' => false,
                    'style' => ['bold' => true],
                ],
                $b3a => [
                    'id' => $b3a,
                    'parentId' => $b3,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => 'Ctrl/⌘ + \\ でアウトライン同期',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b3b => [
                    'id' => $b3b,
                    'parentId' => $b3,
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => 'Ctrl/⌘ + K でコマンドパレット',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b4 => [
                    'id' => $b4,
                    'parentId' => $rootId,
                    'side' => 'left',
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => '日本語IME完全保護',
                    'collapsed' => false,
                    'style' => ['bold' => true],
                ],
                $b4a => [
                    'id' => $b4a,
                    'parentId' => $b4,
                    'positionMode' => 'auto',
                    'order' => 'a0',
                    'text' => '変換確定の Enter で誤爆しません',
                    'collapsed' => false,
                    'style' => [],
                ],
                $b4b => [
                    'id' => $b4b,
                    'parentId' => $b4,
                    'positionMode' => 'auto',
                    'order' => 'a1',
                    'text' => 'F6 でいつでも中心トピックへ復帰',
                    'collapsed' => false,
                    'style' => [],
                ],
            ],
        ];
    }
}
