<?php
declare(strict_types=1);

namespace MindAtelier\Controllers;

use MindAtelier\Crypto;
use MindAtelier\Database;
use MindAtelier\Http;
use PDO;

final class AiController
{
    public static function status(PDO $pdo, array $user): void
    {
        $encKey = (string) Database::getSetting($pdo, 'shared_gemini_key_enc', '');
        $enabled = $encKey !== '' && Crypto::decrypt($encKey) !== null;
        $dailyLimit = max(1, (int) Database::getSetting($pdo, 'shared_gemini_daily_limit', 50));
        $defaultModel = (string) Database::getSetting($pdo, 'shared_gemini_model', 'gemini-2.5-flash');

        $today = date('Y-m-d');
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM ai_usage_logs WHERE user_id = ? AND date_ymd = ?');
        $stmt->execute([$user['id'], $today]);
        $usedToday = (int) $stmt->fetchColumn();

        Http::json([
            'sharedAiEnabled' => $enabled,
            'defaultModel' => $defaultModel,
            'dailyLimit' => $dailyLimit,
            'usedToday' => $usedToday,
            'remainingToday' => max(0, $dailyLimit - $usedToday),
        ]);
    }

    public static function proxy(PDO $pdo, array $user): void
    {
        $encKey = (string) Database::getSetting($pdo, 'shared_gemini_key_enc', '');
        $apiKey = $encKey !== '' ? Crypto::decrypt($encKey) : null;
        if ($apiKey === null || $apiKey === '') {
            Http::error('サーバー共有 Gemini API キーが管理者によって設定されていません。', 400);
        }

        $dailyLimit = max(1, (int) Database::getSetting($pdo, 'shared_gemini_daily_limit', 50));
        $today = date('Y-m-d');
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM ai_usage_logs WHERE user_id = ? AND date_ymd = ?');
        $cntStmt->execute([$user['id'], $today]);
        $usedToday = (int) $cntStmt->fetchColumn();
        if ($usedToday >= $dailyLimit) {
            Http::error("本日の共有AI利用上限（{$dailyLimit}回）に達しました。", 429);
        }

        $body = Http::body();
        $prompt = trim((string) ($body['prompt'] ?? ''));
        if ($prompt === '' || mb_strlen($prompt) > 60000) {
            Http::error('プロンプトが空または長すぎます。', 422);
        }

        $defaultModel = (string) Database::getSetting($pdo, 'shared_gemini_model', 'gemini-2.5-flash');
        $model = trim((string) ($body['model'] ?? $defaultModel));
        if (!preg_match('/^[a-zA-Z0-9._-]+$/', $model)) {
            $model = $defaultModel;
        }
        $jsonMode = !empty($body['jsonMode']);
        $action = mb_substr(trim((string) ($body['action'] ?? 'generate')), 0, 48) ?: 'generate';

        $endpoint = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . urlencode($apiKey);
        $payload = [
            'contents' => [
                [
                    'parts' => [
                        ['text' => $prompt],
                    ],
                ],
            ],
            'generationConfig' => $jsonMode
                ? ['responseMimeType' => 'application/json', 'temperature' => 0.7]
                : ['temperature' => 0.7],
        ];
        $payloadJson = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        [$httpCode, $rawResponse] = self::postJson($endpoint, (string) $payloadJson);
        if ($httpCode < 200 || $httpCode >= 300) {
            $errDecoded = json_decode($rawResponse, true);
            $errMsg = is_array($errDecoded) && isset($errDecoded['error']['message'])
                ? (string) $errDecoded['error']['message']
                : "Gemini API リクエストに失敗しました (HTTP {$httpCode})。";
            Http::error($errMsg, $httpCode >= 400 ? $httpCode : 502);
        }

        $decoded = json_decode($rawResponse, true);
        $text = '';
        if (is_array($decoded) && isset($decoded['candidates'][0]['content']['parts'][0]['text'])) {
            $text = (string) $decoded['candidates'][0]['content']['parts'][0]['text'];
        }

        $pdo->prepare('INSERT INTO ai_usage_logs (user_id, date_ymd, model, action, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$user['id'], $today, $model, $action, time()]);

        Http::json([
            'text' => $text,
            'model' => $model,
            'remainingToday' => max(0, $dailyLimit - ($usedToday + 1)),
        ]);
    }

    /**
     * @return array{int, string}
     */
    private static function postJson(string $url, string $body): array
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            if ($ch !== false) {
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_POSTFIELDS => $body,
                    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_TIMEOUT => 45,
                ]);
                $resp = curl_exec($ch);
                $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
                curl_close($ch);
                return [$code, is_string($resp) ? $resp : ''];
            }
        }

        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\n",
                'content' => $body,
                'timeout' => 45,
                'ignore_errors' => true,
            ],
        ]);
        $fp = @fopen($url, 'rb', false, $ctx);
        $resp = '';
        $code = 0;
        if (is_resource($fp)) {
            $meta = stream_get_meta_data($fp);
            $resp = (string) stream_get_contents($fp);
            fclose($fp);
            $wrapperData = $meta['wrapper_data'] ?? [];
            if (is_array($wrapperData)) {
                foreach ($wrapperData as $hdr) {
                    if (is_string($hdr) && preg_match('#^HTTP/\S+\s+(\d{3})#', $hdr, $m) === 1) {
                        $code = (int) $m[1];
                        break;
                    }
                }
            }
        }
        return [$code, $resp];
    }
}
