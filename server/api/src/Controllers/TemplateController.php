<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class TemplateController
{
    public static function index(PDO $pdo, array $user): void
    {
        $stmt = $pdo->prepare(
            'SELECT id, owner_id, scope, category, title, description, document_json, thumbnail_svg, created_at
             FROM templates
             WHERE owner_id = ? OR scope = ?
             ORDER BY created_at DESC'
        );
        $stmt->execute([$user['id'], 'global']);
        $rows = $stmt->fetchAll();

        $templates = array_map(static function (array $r): array {
            $doc = json_decode((string) $r['document_json'], true);
            return [
                'id' => (string) $r['id'],
                'ownerId' => (string) $r['owner_id'],
                'scope' => (string) $r['scope'],
                'category' => (string) $r['category'],
                'title' => (string) $r['title'],
                'description' => (string) $r['description'],
                'document' => is_array($doc) ? $doc : null,
                'thumbnailSvg' => $r['thumbnail_svg'] !== null ? (string) $r['thumbnail_svg'] : null,
                'createdAt' => (int) $r['created_at'],
            ];
        }, $rows);

        Http::json(['templates' => $templates]);
    }

    public static function create(PDO $pdo, array $user): void
    {
        $body = Http::body();
        $title = trim((string) ($body['title'] ?? ''));
        if ($title === '' || mb_strlen($title) > 80) {
            Http::error('テンプレート名を入力してください（80文字以内）。', 422);
        }
        $doc = $body['document'] ?? null;
        if (!is_array($doc)) {
            Http::error('テンプレートのドキュメントデータが不正です。', 422);
        }

        $category = trim((string) ($body['category'] ?? 'カスタム')) ?: 'カスタム';
        $description = trim((string) ($body['description'] ?? ''));
        $scope = ($body['scope'] ?? 'personal') === 'global' && ($user['role'] ?? '') === 'admin'
            ? 'global'
            : 'personal';
        $thumbnailSvg = isset($body['thumbnailSvg']) && is_string($body['thumbnailSvg'])
            ? $body['thumbnailSvg']
            : null;

        $id = Database::uuid();
        $now = time();
        $docJson = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $pdo->prepare(
            'INSERT INTO templates (id, owner_id, scope, category, title, description, document_json, thumbnail_svg, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $user['id'], $scope, $category, $title, $description, $docJson, $thumbnailSvg, $now]);

        Http::json([
            'template' => [
                'id' => $id,
                'ownerId' => $user['id'],
                'scope' => $scope,
                'category' => $category,
                'title' => $title,
                'description' => $description,
                'document' => $doc,
                'thumbnailSvg' => $thumbnailSvg,
                'createdAt' => $now,
            ],
        ], 201);
    }

    public static function delete(PDO $pdo, array $user, string $templateId): void
    {
        $stmt = $pdo->prepare('DELETE FROM templates WHERE id = ? AND owner_id = ?');
        $stmt->execute([$templateId, $user['id']]);
        if ($stmt->rowCount() === 0) {
            Http::error('テンプレートが見つかりません。', 404);
        }
        Http::json(['ok' => true]);
    }
}
