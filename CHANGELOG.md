# Changelog

All notable changes to **MindAtelier** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-14

### Added
- **Presentation Mode (`PresentationOverlay.tsx`)**:
  - Automatic quick-tour slides (Root → primary branches) and custom multi-node slide authoring with drag/button reordering and speaker notes.
  - Fullscreen cinematic pan/zoom transitions, auto-play timer, keyboard navigation (`←`/`→`/`Space`/`Esc`), and automatic Monitor Presentation Sync.
- **Version History & Time Machine (`HistoryController.php` / `HistoryModal.tsx`)**:
  - Automatic delta snapshots (`map_snapshots` with 60-auto-snapshot pruning per map) plus named manual checkpoints.
  - Interactive timeline scrubber and chronological playback animation with live `<MindCanvas>` preview, 1-click restore (auto-backing up current state before restoring), and clone-as-new-map.
- **Google AI Studio / Gemini BYOK Integration (`geminiAi.ts` / `AiDrawer.tsx` / `AiController.php` / `Crypto.php`)**:
  - Dual key management modes: browser-local direct mode (`localStorage`, never sent to PHP server) and team-shared server mode (`AES-256-GCM` encrypted via `app_key` with per-user daily rate limiting).
  - 5 structured AI tools: Idea Brainstorming, Long Text/Minutes → Mind Map Tree, Branch Summary & Action Items (Markdown Note), Smart Child Clustering (with Boundary frames), and Presentation Outline & Speaker Notes — every canvas edit is applied as a 1-step Undoable Yjs transaction.
- **Admin Console & One-Click Zip Backup/Restore (`AdminController.php` / `AdminModal.tsx`)**:
  - Admin-only dashboard console (`General & Security`, `Team Shared AI`, `Backup / Restore`): site name, registration policy, dynamic Embed `CSP frame-ancestors`, dynamic attachment MB cap, server environment checks, storage metrics, SQLite `VACUUM INTO` consistent backup Zip download, and validated Zip restore.

### Fixed
- Adjusted horizontal spacing and wrapped subtitle text in `docs/images/hero-banner.svg` so left copy/badges and the right decorative mind map diagram never overlap.

## [0.3.0] - 2026-12-14

### Added
- **Yjs CRDT Real-time Collaboration (`yjsBridge.ts` / `collabSync.ts` / `SyncController.php`)**:
  - `Y.Doc` document state + `Y.UndoManager` per-user personal Undo/Redo (never reverting collaborators' edits).
  - Adaptive HTTP Delta Sync (`map_updates` + SQLite WAL + automatic snapshot compaction) working cleanly on shared PHP hosting, plus automatic WebRTC DataChannel P2P acceleration (`webrtc_signals`) with live cursors and remote selection indicators.
- **5-Level Link Sharing, Observer & Embed (`ShareController.php` / `AccessControl.php` / `ShareModal.tsx`)**:
  - Link sharing with role-based permissions (`Owner`, `Editor`, `Commenter`, `Viewer`, `Observer`), optional password protection with rate limiting, expiration, copy control, and instant token regeneration.
  - **Observer Mode (`/observe/{token}`)**: Login-free distraction-free viewer with Guided (host-following) and Free (pan/zoom + jump back to host) modes.
  - **Embed Mode (`/embed/{token}`)**: Interactive `<iframe>` embed view with zoom/fit/fullscreen controls and conditional `Content-Security-Policy: frame-ancestors` headers (`server/index.php` & `.htaccess`).
- **Monitor Mode (`/monitor` / `MonitorController.php` / `MonitorView.tsx` / `MonitorHostBar.tsx`)**:
  - Login-free 6-digit pairing code + QR code display for TVs/projectors.
  - Host projection controls for **Follow**, **Spotlight (Pin Node)**, **Presentation**, **Clean View**, **Freeze**, **Blackout**, and one-click disconnect.
- **Node Comments (`CommentController.php` / `CommentDrawer.tsx`)**:
  - Per-node comment threads with open count badges, resolve/reopen toggles, and deletion controls.
- **Workshop Facilitation Tools (`WorkshopBar.tsx`)**:
  - Shared **Brainstorm Timer** synced across peers and Monitor screens with Web Audio completion chime.
  - **Live Dot Voting** supporting anonymous/named modes, configurable votes per participant, and real-time reveal rankings.

## [0.2.0] - 2026-12-14

### Added
- **Interactive Tutorial (`TutorialOverlay`)**: Live 5-step guided tour on first launch (re-launchable anytime via menu or `Ctrl/⌘ + K`) that auto-advances on real canvas actions (`select`, `Tab`, `Enter`, collapse ring, `⌘K`).
- **Rich Nodes**:
  - Icons & Emojis picker + inline `:emoji:` shortcodes (`:fire:`, `:star:`, `:bulb:`, `:check:`, etc.).
  - Task checkboxes with due dates and automatic descendant progress rollup ring (`done/total`) on parent nodes.
  - Real PHP multipart attachment upload (`AttachmentController` with `finfo` MIME validation, 10MB limit, `.php`/`.svg`/`.html` execution block, authenticated streaming, node thumbnails, Lightbox preview, drag-and-drop onto nodes, and clipboard image paste).
  - Cross-branch Bezier connections (`doc.connections`) with arrowheads and inline label/color/dash editor.
  - Subtree visual boundaries (`doc.boundaries`) with customizable color, label, and rounded/dashed styles.
  - Inter-map portal links (`node.portalLink`) with SQLite `map_links` index and backlinks popover (`GET /api/maps/{id}/backlinks`).
- **Custom Templates**: Built-in `WBS`, `KPT振り返り`, `SWOT分析` templates plus `TemplateController` for saving and launching custom templates from any map.
- **Export, Import & Print Engine**:
  - Export: PNG (2x HiDPI), SVG vector, Mermaid (`mindmap`), Markdown (with tasks & notes), `.matelier.json`, and portable `.matelier.zip` (with attachments via `fflate`).
  - Import: `.matelier.zip`, `.matelier.json`, Markdown indent lists, FreeMind (`.mm`), and XMind (`.xmind`).
  - Print Preview modal supporting 1-page Auto-Fit Map and Outline Minutes printing via `@media print`.
- **PWA Offline Cache**: IndexedDB local caching (`offlineCache.ts`) with automatic resync when returning online.

## [0.1.0] - 2026-12-14

### Added
- **Zero-Config PHP 8.1+ / SQLite Backend**:
  - Automatic first-run setup wizard (`/api/setup/status`, `/api/setup/complete`) with server environment & permission checks and starter welcome map generation.
  - Pure PHP backend with zero Composer dependencies, SQLite WAL mode, and FTS5 full-text search (with `LIKE` fallback).
  - Session cookie authentication (`HttpOnly`, `SameSite=Lax`), Argon2id/bcrypt password hashing, CSRF protection, and `.htaccess` hardening blocking direct `/data/` access.
- **Home Dashboard & Organization**:
  - Unlimited projects, multi-folder drag-and-drop organization, custom color tags, favorites, trash (soft-delete + restore), live SVG thumbnails, and cross-project full-text search.
  - Built-in templates (`シンプル`, `ブレスト`, `会議議事録`) and quick map creation (`新しいマップを作成`).
- **Modern Mind Mapping Editor**:
  - Pure white borderless typography (`Atelier Pure`), sweeping organic Bezier curves, clickable hollow circular junction rings (`○` / `+N`) for subtree collapse/expand, and circular blue `+` quick-add buttons.
  - 4-island floating pill workspace with icon-driven contextual node toolbar (style/shape, text formatting, Markdown notes, collapse, layout reset).
  - Hybrid Auto + Manual layout engine supporting radial mind map, top-down org chart, and right-expanding tree layouts, plus floating topics and drag-to-reparent.
  - Full keyboard-first navigation (`Tab`, `Enter`, Arrow keys, `Space`, `F6`, direct typing) with strict Japanese IME & Safari `compositionend` protection.
  - Real-time bi-directional Outline view & Split view (`Ctrl/⌘ + \`) and fuzzy Command Palette (`Ctrl/⌘ + K`).
  - Light/Dark mode (`Atelier Pure` / `Midnight Dark` + 8 presets), trackpad/mouse wheel mode toggle, mobile quick bar, PWA manifest & Service Worker, and Markdown / `.matelier.json` export.
- **Release Tooling**:
  - `scripts/build-zip.mjs` packager producing ready-to-upload `mindatelier-vX.Y.Z.zip`.
  - GitHub Actions CI & tag-triggered release workflow (`.github/workflows/release.yml`).
