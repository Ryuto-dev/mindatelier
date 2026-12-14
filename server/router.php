<?php
declare(strict_types=1);

/**
 * Local development router for `php -S 127.0.0.1:8787 -t server server/router.php`
 */
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Block direct access to data directory or path traversal
if (preg_match('#^/data(/|$)#', $uriPath) === 1 || str_contains($uriPath, '..')) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo '403 Forbidden';
    return true;
}

// Route API requests
if (preg_match('#^/api(/|$)#', $uriPath) === 1) {
    require __DIR__ . '/api/index.php';
    return true;
}

// Serve static files directly if they exist
$target = __DIR__ . $uriPath;
if ($uriPath !== '/' && is_file($target)) {
    return false;
}

// Fallback to SPA entry
require __DIR__ . '/index.php';
return true;
