# MindAtelier

> **MindMeister直系の爆速・洗練された操作感を、Zipを解凍してPHPサーバーに置くだけでセルフホストできるOSSマインドマップソフトウェア**
>
> *A self-hosted, MindMeister-inspired OSS mind mapping platform — Zero-Config PHP + SQLite deployment.*

[![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg)](./LICENSE)

---

## コンセプト・特徴

- **Zero-Config デプロイ（30秒セットアップ）**：配布Zipを解凍し、PHP 8.1+ 対応の共有レンタルサーバー（エックスサーバー、さくら、ロリポップ、ConoHa WING 等）へアップロードするだけ。MySQL・Node.js・Docker・SSH すべて不要。
- **完全無制限（No Artificial Limits）**：プロジェクト数・キャンバス広さ・ノード数の制限なし。
- **MindMeister直系のキーボード操作＆日本語IME完全対応**：
  - `Tab`（子追加）、`Enter`（兄弟追加）、`↑↓←→`（空間フォーカス移動）、`Space`（開閉）、`F6`（中心復帰）
  - 日本語IME変換確定時の誤発火を徹底ガード
- **ハイブリッドレイアウト（自動整列 ＋ 手動配置）**：
  - テキスト量・開閉に応じた自動衝突回避レイアウト（マインドマップ / 組織図 / ツリー）と、自由ドラッグによる手動オフセット配置・フローティングトピックを両立。
- **双方向アウトライン同期 ＆ コマンドパレット (`Ctrl/⌘ + K`)**：マップ表示と箇条書きアウトラインを0msで同期編集（スプリット表示対応）。
- **マルチデバイス・PWA対応**：トラックパッド慣性パン＆ピンチズーム、マウス操作、モバイルクイックバー対応。

詳細仕様・今後のロードマップ（リアルタイム共同編集、Monitor/Observerコード投影、Google AI Studio BYOK連携、印刷エンジン等）は [docs/SPECIFICATION.md](./docs/SPECIFICATION.md) をご覧ください。

---

## クイックデプロイ（サーバーへの設置方法）

1. [Releases](../../releases) から最新の `mindatelier-vX.Y.Z.zip` をダウンロードして解凍します。
2. 解凍された `mindatelier/` の中身一式を、FTP/SFTP等でサーバーの公開ディレクトリ（ルートまたは `/mindmap/` などのサブディレクトリ）へアップロードします。
3. ブラウザで設置URLにアクセスすると **初回セットアップウィザード** が表示されます。管理者アカウント等を入力すれば即利用開始できます。

> **動作要件**: PHP 8.1 以上（`pdo_sqlite`, `json`, `mbstring`, `fileinfo`, `openssl`）、Apache（`.htaccess` 同梱）または Nginx

---

## ローカル開発手順

```bash
# 1. フロントエンド依存インストール＆開発ビルド
cd frontend
npm install
npm run build

# 2. PHPビルトインサーバー起動（別ターミナル）
cd ..
php -S 127.0.0.1:8787 -t server server/router.php

# 3. Vite開発サーバー起動（HMR利用時）
cd frontend
npm run dev
```

- 配布用Zipの生成：`node scripts/build-zip.mjs`（`releases/mindatelier-vX.Y.Z.zip` を出力）

---

## ライセンス

[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)
