<div align="center">

![MindAtelier Hero Banner](docs/images/hero-banner.svg)

<p align="center">
  <strong>Zipを解凍してPHPサーバーに置くだけ。完全無制限のセルフホスト型OSSマインドマップ</strong><br/>
  <sub>A Zero-Config, Self-Hosted, High-Functionality OSS Mind Mapping Workspace (PHP 8.1+ &amp; SQLite)</sub>
</p>

<p align="center">
  <a href="https://mindatelier.vercel.app/"><img src="https://img.shields.io/badge/Live%20Demo-mindatelier.vercel.app-2563eb?style=flat-square&logo=vercel&logoColor=white" alt="Live Demo" /></a>
  <a href="https://github.com/Ryuto-dev/mindatelier/wiki"><img src="https://img.shields.io/badge/Wiki-Documentation-0ea5e9?style=flat-square&logo=bookstack&logoColor=white" alt="Wiki Documentation" /></a>
  <a href="https://github.com/Ryuto-dev/mindatelier/releases"><img src="https://img.shields.io/github/v/release/Ryuto-dev/mindatelier?style=flat-square&color=4f46e5&label=Release" alt="Release" /></a>
  <a href="https://github.com/Ryuto-dev/mindatelier/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/Ryuto-dev/mindatelier/release.yml?branch=main&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-7c3aed?style=flat-square" alt="License AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/PHP-8.1%2B-4F5B93?style=flat-square&logo=php&logoColor=white" alt="PHP 8.1+" />
  <img src="https://img.shields.io/badge/SQLite-WAL%20%2B%20FTS5-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite WAL + FTS5" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="React 19 + TypeScript" />
  <img src="https://img.shields.io/badge/PWA-Ready-10b981?style=flat-square" alt="PWA Ready" />
</p>

</div>

---

## オンラインデモ（インストール不要・ローカル保存のみ）

👉 **[MindAtelier オンラインデモを今すぐ体験する (https://mindatelier.vercel.app/)](https://mindatelier.vercel.app/)**

サーバーへデータを一切送信せず、お使いのブラウザ内（`localStorage`）だけで MindAtelier の操作感・プレゼン・履歴タイムマシン・テンプレート・エクスポートをそのまま体験できます（右上の「リセット」でいつでも初期状態へ戻せます）。

> 本番セルフホスト（PHP 8.1+ / SQLite / リアルタイム共同編集 / Monitor 投影 / 共有リンク等）には [Releases](https://github.com/Ryuto-dev/mindatelier/releases) の Zip パッケージをご利用ください。

- **自分用のデモをワンクリックでデプロイ**:
  [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FRyuto-dev%2Fmindatelier)

---

## スクリーンショット

<table>
  <tr>
    <td align="center" width="50%">
      <strong>ライトモード（Atelier Pure）</strong><br/>
      <img src="docs/images/editor-light.png" alt="MindAtelier Editor Light Mode" />
    </td>
    <td align="center" width="50%">
      <strong>ダークモード（Midnight Dark）</strong><br/>
      <img src="docs/images/editor-dark.png" alt="MindAtelier Editor Dark Mode" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>ホーム・プロジェクト管理ダッシュボード（フォルダ / カラータグ / 全文検索 / SVGサムネイル）</strong><br/>
      <img src="docs/images/dashboard.png" alt="MindAtelier Dashboard" width="82%" />
    </td>
  </tr>
</table>

---

## 主な特徴

- **Zero-Config デプロイ（30秒セットアップ）**
  - [Releases](https://github.com/Ryuto-dev/mindatelier/releases) から Zip をダウンロードして解凍し、PHP 8.1+ 対応の共有レンタルサーバー（エックスサーバー、さくら、ロリポップ、ConoHa WING 等）へアップロードするだけ。
  - MySQL設定・Node.js・Docker・SSH・Composer はすべて不要です（SQLite WAL + FTS5 自動構成）。
- **完全無制限のセルフホスト（No Artificial Limits）**
  - プロジェクト数・キャンバスサイズ・ノード数に人為的な上限はありません。データはすべて自分のサーバーの `data/` に保存されます。
- **洗練されたフローティングUI ＆ 直感操作**
  - 純白＆ボーダーレス・タイポグラフィ、有機的なベジェ曲線と折りたたみ可能な中空リング `○`、選択ノード横のダイレクト `+` クイック追加ボタン、4アイランド構成のフローティングピルUIを採用。
- **ハイブリッドレイアウト（自動整列デフォルト × トグル手動配置）**
  - マインドマップ（放射状）・組織図（上下）・右展開ツリーの3構造に対応。通常時は自動整列を維持しつつノードの `...` メニューから「自動整列」トグルをOFFにするとドラッグで自由に配置でき、余白ダブルクリックでフローティングトピックも作成できます。
  - **中心トピック＝プロジェクト名双方向同期**、空白ノード確定時の即時削除（ルート保護）、`Shift`+クリック/`Shift`+ドラッグ＆タップ選択モードでの**複数ノード一括境界線**、両端6種マーカー・12色・**線上ダブルクリックでの中継点自由変形**に対応した横断接続線を搭載。
- **日本語IME完全保護 ＆ キーボードファースト**
  - `Tab`（子追加）・`Enter`（兄弟追加）・矢印移動・`Space`（開閉）・`F6`（中心復帰）を爆速実行。漢字変換確定の `Enter` や Safari の `compositionend` 直後誤爆を徹底ガード。
- **双方向アウトライン同期 ＆ コマンドパレット (`Ctrl/⌘ + K`)**
  - マップ表示・アウトライン表示・分割表示（左右同時）をリアルタイム同期。`Ctrl/⌘ + K` から全コマンド・ノードジャンプ・テーマ切替を即実行可能。
- **リッチノード ＆ ナレッジ連携**
  - アイコン＆絵文字（`:emoji:`補完対応）、タスクチェックボックス＆親ノード進捗集計リング、画像/ファイル添付（D&D・クリップボード貼付対応）、Markdownノート、ブランチを囲む境界線、横断関連線、別マップへのポータルリンク＆被リンク（バックリンク）表示。
- **豊富な入出力・印刷・カスタムテンプレート・PWAオフライン**
  - PNG (2x) / SVG / 印刷・PDF / Markdown / Mermaid / `.matelier.zip` 出力、`.matelier.zip` / `.mm` (FreeMind) / `.xmind` (XMind) / Markdown インポート、自作マップのテンプレート保存、IndexedDBオフライン編集キャッシュ、初回インタラクティブ・チュートリアル搭載。
- **リアルタイム共同編集・Monitorコード投影・Observer / Embed・ワークショップ**
  - `Yjs` CRDT（個人別 Undo/Redo）＋ PHP適応型 HTTP Delta Sync ＋ WebRTC DataChannel P2P 同期によるライブカーソル共同編集。
  - **5段階権限リンク共有**（パスワード保護・有効期限・即失効再発行）、**Observer観戦リンク（`/observe/{token}`）**、外部Wiki/ブログ向け **`<iframe>` Embed（`/embed/{token}`）**。
  - **Monitor 大画面投影モード（`/monitor`）**：ログイン不要で6桁コード＆QRコードを表示し、手元の「共有する」から即接続（Follow追従 / Spotlight固定 / Clean View / Freeze / Blackout）。
  - ノードコメントスレッド＆解決管理、全端末同期ブレストタイマー、ライブ投票（ドットボーティング）搭載。
- **プレゼンモード・タイムマシン履歴・Google AI Studio (BYOK) 連携・管理バックアップ**
  - クイック自動巡回＆カスタムスライド対応の**プレゼンテーションモード**（Monitor同期対応）。
  - 自動/手動スナップショットによる**バージョン履歴（タイムマシン再生・復元・別マップ複製）**。
  - **Google AI Studio (Gemini API)** 連携（ブラウザローカル直結 / サーバーAES-256-GCM暗号化共有プロキシ）：アイデア展開・長文→マップ生成・ブランチ要約・自動クラスタリング・プレゼン構成の5機能を搭載（全操作1手Undo可）。
  - 管理者専用設定（登録ポリシー・Embed `frame-ancestors`・添付容量上限）＆**ワンクリック丸ごとZipバックアップ/復元**。

---

## クイックデプロイ（Zipを解凍して置くだけ）

1. [Releases](https://github.com/Ryuto-dev/mindatelier/releases) から最新の `mindatelier-vX.Y.Z.zip` をダウンロードして解凍します。
2. 解凍された `mindatelier/` の中身一式を、FTP/SFTP等でサーバーの公開ディレクトリ（ルートまたは `/mindmap/` などのサブディレクトリ）へアップロードします。
3. ブラウザで設置URLにアクセスすると **初回セットアップウィザード** が表示されます。環境チェックを確認し、管理者アカウントを作成すれば即利用開始できます。

> **動作要件**: PHP 8.1 以上（`pdo_sqlite`, `json`, `mbstring`, `fileinfo`, `openssl`）／ Apache（`.htaccess` 同梱で即動作）または Nginx

<details>
<summary>Nginx を利用する場合の設定例</summary>

```nginx
location / {
    try_files $uri $uri/ /index.php?$query_string;
}

location ^~ /data/ {
    deny all;
    return 403;
}

location ^~ /api/ {
    try_files $uri /api/index.php?$query_string;
}
```

</details>

---

## キーボードショートカット

| ショートカット（Win / Mac） | 動作 |
|---|---|
| `Tab` | 子トピックを追加して即入力 |
| `Enter` | 兄弟トピックを追加して即入力 |
| `Shift + Enter` | ノード内で改行 |
| `↑` `↓` `←` `→` | 空間方向に基づき隣接ノードへ移動 |
| `Space` | サブツリーの折りたたみ / 展開 |
| `Ctrl/⌘ + K` | コマンドパレットを開く |
| `Ctrl/⌘ + \` | マップ / アウトライン表示切替 |
| `Ctrl/⌘ + F` | マップ内ノード検索 |
| `F` | ディープフォーカスモード（選択ブランチ以外を暗転） |
| `F6` / `Ctrl/⌘ + Shift + H` | 中心トピックへ戻る / 全体フィット |
| `Ctrl/⌘ + Z` / `Ctrl/⌘ + Shift + Z` | 元に戻す / やり直す |

---

## 開発ロードマップ

| フェーズ | マイルストーン | 主な内容 |
|---|---|---|
| **Phase 1 (v0.1.0)** | **MVP・Zip即起動＆爆速エディタ** ✅ | Zero-Configセットアップ、認証、SQLite（WAL/FTS5）、ダッシュボード（フォルダ/タグ/検索）、無限キャンバス、自動＆手動ハイブリッドレイアウト、日本語IME完全保護、コマンドパレット、アウトライン同期、ライト/ダーク＋8種テーマ、PWA |
| **Phase 2 (v0.2.0)** | **チュートリアル・リッチノード・入出力＆印刷** ✅ | インタラクティブ・チュートリアル、アイコン＆絵文字、画像・ファイル添付、関連線・境界線、タスク進捗集計、マップ間リンク＆バックリンク、カスタムテンプレート、PNG/SVG/PDF・印刷/Mermaid/`.matelier.zip`出力、FreeMind/XMind/MD読込、オフラインキャッシュ |
| **Phase 3 (v0.3.0)** | **リアルタイム共同編集・Monitor/Observer** ✅ | Yjs CRDT同期（PHP適応型HTTP Delta + WebRTC P2P）・個人別Undo/Redo、ライブカーソル、5段階権限リンク共有＆外部埋め込み（`<iframe>`）、ノードコメント、ライブ投票＆タイマー、**Monitorモード（6桁コード大画面投影）**・**Observerモード** |
| **Phase 4 (v1.0.0)** | **プレゼン・履歴タイムマシン・BYOK AI 正式版** ✅ | プレゼンテーションモード（クイック＆カスタム＋Monitor同期）、バージョン履歴タイムマシン再生＆復元、**Google AI Studio（BYOK）5種AI機能**、管理画面＆丸ごとZipバックアップ/復元 |

詳細仕様は [docs/SPECIFICATION.md](./docs/SPECIFICATION.md) を、各種使い方・運用ガイドは **[GitHub Wiki](https://github.com/Ryuto-dev/mindatelier/wiki)**（リポジトリ内ソース: [docs/wiki/Home.md](./docs/wiki/Home.md)）を参照してください。

---

## ローカル開発 ＆ 配布Zipビルド

```bash
# 1. フロントエンドの依存関係インストール＆ビルド
cd frontend
npm install
npm run build

# 2. PHPビルトインサーバー起動（別ターミナル）
cd ..
php -S 127.0.0.1:8787 -t server server/router.php

# 3. ブラウザで http://127.0.0.1:8787 を開く
```

配布用Zipパッケージを手元で生成する場合：
```bash
node scripts/build-zip.mjs
# => releases/mindatelier-vX.Y.Z.zip が出力されます
```

---

## コントリビュート ＆ セキュリティ

- コントリビュートガイド: [CONTRIBUTING.md](./CONTRIBUTING.md)
- 変更履歴: [CHANGELOG.md](./CHANGELOG.md)
- セキュリティポリシー: [SECURITY.md](./SECURITY.md)
- ライセンス: [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)
