<?php
declare(strict_types=1);

$scriptName = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/index.php');
$basePath = rtrim(dirname($scriptName), '/');
if ($basePath === '/' || $basePath === '.') {
    $basePath = '';
}

$manifestPath = __DIR__ . '/assets/.vite/manifest.json';
$entry = null;
if (is_file($manifestPath)) {
    $decoded = json_decode((string) file_get_contents($manifestPath), true);
    if (is_array($decoded)) {
        $entry = $decoded['index.html'] ?? reset($decoded) ?: null;
    }
}

$assetPrefix = $basePath . '/assets/';
$resolveAssetUrl = static function (string $file) use ($assetPrefix): string {
    $trimmed = ltrim($file, './');
    return $assetPrefix . $trimmed;
};

$siteTitle = 'MindAtelier';
$configPath = __DIR__ . '/data/config.php';
if (is_file($configPath)) {
    $cfg = @include $configPath;
    if (is_array($cfg) && !empty($cfg['site_name'])) {
        $siteTitle = (string) $cfg['site_name'];
    }
}
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$isEmbedRoute = preg_match('#/embed/#', $uriPath) === 1;
if ($isEmbedRoute) {
    $frameAncestors = '*';
    try {
        require_once __DIR__ . '/api/src/Autoload.php';
        if (\MindAtelier\Config::isInstalled()) {
            $pdo = \MindAtelier\Database::pdo();
            $st = $pdo->prepare("SELECT value_json FROM settings WHERE key = 'embed_frame_ancestors'");
            $st->execute();
            $val = $st->fetchColumn();
            if (is_string($val) && $val !== '') {
                $decodedVal = json_decode($val, true);
                if (is_string($decodedVal) && trim($decodedVal) !== '') {
                    $frameAncestors = trim($decodedVal);
                }
            }
        }
    } catch (\Throwable) {
        // Ignore and use default
    }
    header('Content-Security-Policy: frame-ancestors ' . $frameAncestors . ';');
    header_remove('X-Frame-Options');
} else {
    header('X-Frame-Options: SAMEORIGIN');
    header("Content-Security-Policy: frame-ancestors 'self';");
}

$escapedTitle = htmlspecialchars($siteTitle, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$baseJson = json_encode($basePath, JSON_UNESCAPED_SLASHES);
?>
<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#4f46e5" />
  <title><?= $escapedTitle ?></title>
  <link rel="icon" type="image/svg+xml" href="<?= htmlspecialchars($basePath . '/icon.svg', ENT_QUOTES, 'UTF-8') ?>" />
  <link rel="manifest" href="<?= htmlspecialchars($basePath . '/manifest.webmanifest', ENT_QUOTES, 'UTF-8') ?>" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;600;700&display=swap" rel="stylesheet" />
<?php if (is_array($entry) && !empty($entry['css']) && is_array($entry['css'])): ?>
  <?php foreach ($entry['css'] as $cssFile): ?>
  <link rel="stylesheet" href="<?= htmlspecialchars($resolveAssetUrl((string) $cssFile), ENT_QUOTES, 'UTF-8') ?>" />
  <?php endforeach; ?>
<?php endif; ?>
  <script>
    window.__MINDATELIER_BASE__ = <?= $baseJson ?>;
  </script>
</head>
<body class="antialiased selection:bg-indigo-500/20">
  <div id="root">
<?php if (!is_array($entry) || empty($entry['file'])): ?>
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;">
      <div style="max-width:520px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;box-shadow:0 10px 30px rgba(15,23,42,0.06);">
        <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">MindAtelier フロントエンドが未ビルドです</h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#475569;">
          開発モードまたは手動配置の場合、先に <code>frontend</code> ディレクトリでビルドを実行してください。
        </p>
        <pre style="margin:0;padding:12px 16px;background:#0f172a;color:#e2e8f0;border-radius:10px;font-size:13px;overflow:auto;">cd frontend
npm install
npm run build</pre>
      </div>
    </div>
<?php endif; ?>
  </div>
<?php if (is_array($entry) && !empty($entry['file'])): ?>
  <script type="module" src="<?= htmlspecialchars($resolveAssetUrl((string) $entry['file']), ENT_QUOTES, 'UTF-8') ?>"></script>
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register(<?= json_encode($basePath . '/sw.js', JSON_UNESCAPED_SLASHES) ?>).catch(function () {});
      });
    }
  </script>
<?php endif; ?>
</body>
</html>
