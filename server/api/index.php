<?php
declare(strict_types=1);

require_once __DIR__ . '/src/Autoload.php';

use MindAtelier\Auth;
use MindAtelier\Config;
use MindAtelier\Controllers\AdminController;
use MindAtelier\Controllers\AiController;
use MindAtelier\Controllers\AttachmentController;
use MindAtelier\Controllers\AuthController;
use MindAtelier\Controllers\CommentController;
use MindAtelier\Controllers\FolderController;
use MindAtelier\Controllers\HistoryController;
use MindAtelier\Controllers\MapController;
use MindAtelier\Controllers\MonitorController;
use MindAtelier\Controllers\SetupController;
use MindAtelier\Controllers\ShareController;
use MindAtelier\Controllers\SyncController;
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

    // Public Monitor endpoints (login-free TV / projector / screen mode)
    if ($method === 'POST' && $path === '/monitor/register') {
        MonitorController::register($pdo);
    }
    if ($method === 'GET' && preg_match('#^/monitor/([a-zA-Z0-9-]+)/stream$#', $path, $m) === 1) {
        MonitorController::stream($pdo, $m[1]);
    }
    if ($method === 'GET' && preg_match('#^/monitor/([a-zA-Z0-9-]+)/attachments/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        MonitorController::downloadAttachment($pdo, $m[1], $m[2]);
    }

    // Public Share / Observer / Embed endpoints (token + optional share password protected)
    if ($method === 'GET' && preg_match('#^/public/([a-fA-F0-9]+)$#', $path, $m) === 1) {
        ShareController::getPublicMap($pdo, $m[1]);
    }
    if ($method === 'POST' && preg_match('#^/public/([a-fA-F0-9]+)/unlock$#', $path, $m) === 1) {
        ShareController::unlockPublicMap($pdo, $m[1]);
    }
    if ($method === 'GET' && preg_match('#^/public/([a-fA-F0-9]+)/attachments/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        ShareController::downloadPublicAttachment($pdo, $m[1], $m[2]);
    }
    if ($method === 'POST' && preg_match('#^/public/([a-fA-F0-9]+)/sync$#', $path, $m) === 1) {
        SyncController::syncPublic($pdo, $m[1]);
    }
    if ($method === 'POST' && preg_match('#^/public/([a-fA-F0-9]+)/signal$#', $path, $m) === 1) {
        SyncController::signalPublic($pdo, $m[1]);
    }
    if ($method === 'POST' && preg_match('#^/public/([a-fA-F0-9]+)/vote$#', $path, $m) === 1) {
        ShareController::votePublicMap($pdo, $m[1]);
    }
    if (preg_match('#^/public/([a-fA-F0-9]+)/comments$#', $path, $m) === 1) {
        if ($method === 'GET') {
            CommentController::indexPublic($pdo, $m[1]);
        }
        if ($method === 'POST') {
            CommentController::createPublic($pdo, $m[1]);
        }
    }
    if (preg_match('#^/public/([a-fA-F0-9]+)/comments/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'PATCH') {
            CommentController::updatePublic($pdo, $m[1], $m[2]);
        }
        if ($method === 'DELETE') {
            CommentController::deletePublic($pdo, $m[1], $m[2]);
        }
    }

    // Public auth endpoints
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

    // Real-time Yjs Sync & WebRTC Signaling (authenticated)
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/sync$#', $path, $m) === 1) {
        SyncController::syncOwned($pdo, $user, $m[1]);
    }
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/signal$#', $path, $m) === 1) {
        SyncController::signalOwned($pdo, $user, $m[1]);
    }

    // Shares CRUD
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/shares$#', $path, $m) === 1) {
        if ($method === 'GET') {
            ShareController::index($pdo, $user, $m[1]);
        }
        if ($method === 'POST') {
            ShareController::create($pdo, $user, $m[1]);
        }
    }
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/shares/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'PATCH') {
            ShareController::update($pdo, $user, $m[1], $m[2]);
        }
        if ($method === 'DELETE') {
            ShareController::delete($pdo, $user, $m[1], $m[2]);
        }
    }

    // Comments CRUD (authenticated)
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/comments$#', $path, $m) === 1) {
        if ($method === 'GET') {
            CommentController::indexOwned($pdo, $user, $m[1]);
        }
        if ($method === 'POST') {
            CommentController::createOwned($pdo, $user, $m[1]);
        }
    }
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/comments/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        if ($method === 'PATCH') {
            CommentController::updateOwned($pdo, $user, $m[1], $m[2]);
        }
        if ($method === 'DELETE') {
            CommentController::deleteOwned($pdo, $user, $m[1], $m[2]);
        }
    }

    // Monitor host controls (authenticated)
    if ($method === 'POST' && $path === '/monitor/pair') {
        MonitorController::pair($pdo, $user);
    }
    if ($method === 'GET' && $path === '/monitor/active') {
        MonitorController::active($pdo, $user);
    }
    if (preg_match('#^/monitor/([a-zA-Z0-9-]+)/control$#', $path, $m) === 1 && $method === 'PATCH') {
        MonitorController::control($pdo, $user, $m[1]);
    }
    if (preg_match('#^/monitor/([a-zA-Z0-9-]+)$#', $path, $m) === 1 && $method === 'DELETE') {
        MonitorController::disconnect($pdo, $user, $m[1]);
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

    // Version History (Snapshots & Time Machine)
    if (preg_match('#^/maps/([a-zA-Z0-9-]+)/history$#', $path, $m) === 1) {
        if ($method === 'GET') {
            HistoryController::index($pdo, $user, $m[1]);
        }
        if ($method === 'POST') {
            HistoryController::createCheckpoint($pdo, $user, $m[1]);
        }
    }
    if ($method === 'GET' && preg_match('#^/maps/([a-zA-Z0-9-]+)/history/([a-zA-Z0-9-]+)$#', $path, $m) === 1) {
        HistoryController::show($pdo, $user, $m[1], $m[2]);
    }
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/history/([a-zA-Z0-9-]+)/restore$#', $path, $m) === 1) {
        HistoryController::restore($pdo, $user, $m[1], $m[2]);
    }
    if ($method === 'POST' && preg_match('#^/maps/([a-zA-Z0-9-]+)/history/([a-zA-Z0-9-]+)/clone$#', $path, $m) === 1) {
        HistoryController::cloneAsNewMap($pdo, $user, $m[1], $m[2]);
    }

    // AI Shared Proxy (Gemini BYOK Server Mode)
    if ($method === 'GET' && $path === '/ai/status') {
        AiController::status($pdo, $user);
    }
    if ($method === 'POST' && $path === '/ai/proxy') {
        AiController::proxy($pdo, $user);
    }

    // Admin Settings & Full Zip Backup / Restore
    if ($path === '/admin/settings') {
        if ($method === 'GET') {
            AdminController::getSettings($pdo, $user);
        }
        if ($method === 'PATCH') {
            AdminController::updateSettings($pdo, $user);
        }
    }
    if ($method === 'GET' && $path === '/admin/backup') {
        AdminController::downloadBackup($pdo, $user);
    }
    if ($method === 'POST' && $path === '/admin/restore') {
        AdminController::restoreBackup($pdo, $user);
    }

    Http::error('Not Found', 404);
} catch (\Throwable $e) {
    error_log('[MindAtelier API Error] ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    Http::error('サーバー内部エラーが発生しました。', 500);
}
