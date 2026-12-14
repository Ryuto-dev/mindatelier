<?php
declare(strict_types=1);

require_once __DIR__ . '/src/Autoload.php';

use MindAtelier\Auth;
use MindAtelier\Config;
use MindAtelier\Controllers\AttachmentController;
use MindAtelier\Controllers\AuthController;
use MindAtelier\Controllers\FolderController;
use MindAtelier\Controllers\MapController;
use MindAtelier\Controllers\SetupController;
use MindAtelier\Controllers\TagController;
use MindAtelier\Controllers\TemplateController;
use MindAtelier\Database;
use MindAtelier\Http;

try {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $path = Http::routePath();

    // Setup routes (allowed before installation)
    if ($method === 'GET' && $path === '/setup/status') {
        SetupController::status();
    }
    if ($method === 'POST' && $path === '/setup/complete') {
        SetupController::complete();
    }
    if ($method === 'GET' && $path === '/auth/me') {
        AuthController::me();
    }

    if (!Config::isInstalled()) {
        Http::error('初回セットアップが必要です。', 503, ['needsSetup' => true]);
    }

    $pdo = Database::pdo();
    Database::migrate($pdo);
    Auth::startSession();

    // Public auth endpoints (CSRF verified on mutating requests once session exists)
    if ($method === 'POST' && $path === '/auth/login') {
        AuthController::login();
    }
    if ($method === 'POST' && $path === '/auth/register') {
        AuthController::register();
    }
    if ($method === 'POST' && $path === '/auth/logout') {
        Http::verifyCsrf();
        AuthController::logout();
    }

    // Authenticated API routes
    $user = Auth::requireUser($pdo);
    Http::verifyCsrf();

    if ($method === 'PATCH' && $path === '/auth/preferences') {
        AuthController::updatePreferences($pdo, $user);
    }

    // Folders
    if ($method === 'GET' && $path === '/folders') {
        FolderController::index($pdo, $user);
    }
    if ($method === 'POST' && $path === '/folders') {
        FolderController::create($pdo, $user);
    }
    if (preg_match('#^/folders/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'PATCH') {
            FolderController::update($pdo, $user, $m[1]);
        }
        if ($method === 'DELETE') {
            FolderController::delete($pdo, $user, $m[1]);
        }
    }

    // Tags
    if ($method === 'GET' && $path === '/tags') {
        TagController::index($pdo, $user);
    }
    if ($method === 'POST' && $path === '/tags') {
        TagController::create($pdo, $user);
    }
    if (preg_match('#^/tags/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'PATCH') {
            TagController::update($pdo, $user, $m[1]);
        }
        if ($method === 'DELETE') {
            TagController::delete($pdo, $user, $m[1]);
        }
    }

    // Maps
    if ($method === 'GET' && $path === '/maps') {
        MapController::index($pdo, $user);
    }
    if ($method === 'POST' && $path === '/maps') {
        MapController::create($pdo, $user);
    }
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'GET') {
            MapController::show($pdo, $user, $m[1]);
        }
        if ($method === 'PUT') {
            MapController::update($pdo, $user, $m[1]);
        }
        if ($method === 'DELETE') {
            MapController::delete($pdo, $user, $m[1]);
        }
    }
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/duplicate$#', $path, $m) === 1) {
        MapController::duplicate($pdo, $user, $m[1]);
    }
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/restore$#', $path, $m) === 1) {
        MapController::restore($pdo, $user, $m[1]);
    }
    if ($method === 'GET' && preg_match('#^/maps/([a-zA-Z0-9-]+)/backlinks$#', $path, $m) === 1) {
        MapController::backlinks($pdo, $user, $m[1]);
    }

    // Attachments
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/attachments$#', $path, $m) === 1) {
        AttachmentController::upload($pdo, $user, $m[1]);
    }
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/attachments/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'GET') {
            AttachmentController::download($pdo, $user, $m[1], $m[2]);
        }
        if ($method === 'DELETE') {
            AttachmentController::delete($pdo, $user, $m[1], $m[2]);
        }
    }

    // Templates
    if ($method === 'GET' && $path === '/templates') {
        TemplateController::index($pdo, $user);
    }
    if ($method === 'POST' && $path === '/templates') {
        TemplateController::create($pdo, $user);
    }
    if ($method === 'DELETE' && preg_match('#^/templates/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        TemplateController::delete($pdo, $user, $m[1]);
    }

    Http::error('Not Found', 404);
} catch (\Throwable $e) {
    error_log('[MindAtelier API Error] ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    Http::error('サーバー内部エラーが発生しました。', 500);
}
