# Changelog

All notable changes to **MindAtelier** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
