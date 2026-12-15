# インストールとデプロイ

MindAtelier は **Zero-Config（設定ファイルの手書き不要）** を目指して設計されています。配布 Zip を解凍して PHP 8.1+ 対応サーバーへ置くだけで、30 秒ほどで稼働を開始できます。

---

## 1. 動作要件

| 項目 | 要件 |
|---|---|
| **PHP** | **8.1 以上**（推奨: 8.2 / 8.3） |
| **必須 PHP 拡張** | `pdo_sqlite`, `json`, `mbstring`, `fileinfo`, `openssl` |
| **任意 PHP 拡張** | `zip`（管理画面からのサーバー丸ごと Zip バックアップ／復元）、`gd` または `imagick`（画像最適化） |
| **データベース** | **SQLite3**（WAL モード＋FTS5 全文検索を `data/app.sqlite` に自動生成。MySQL 不要） |
| **Web サーバー** | Apache（`.htaccess` 同梱で即動作）または Nginx |
| **対応環境例** | エックスサーバー、さくらインターネット、ロリポップ！、ConoHa WING、MixHost、VPS、自宅サーバー |

---

## 2. クイックデプロイ（Zip 解凍 30 秒導入）

### ステップ 1: 配布 Zip をダウンロード＆解凍
1. [GitHub Releases](https://github.com/Ryuto-dev/mindatelier/releases) から最新の `mindatelier-vX.Y.Z.zip` をダウンロードします。
2. お使いの PC で Zip を解凍します。展開される主な構成は次のとおりです。

```text
mindatelier/
├── index.php                # SPA エントリ（サブディレクトリ自動検出）
├── manifest.webmanifest     # PWA マニフェスト
├── sw.js                    # Service Worker
├── .htaccess                # Apache 用リライト ＆ data/ 遮断ルール
├── LICENSE                  # AGPL-3.0 ライセンス
├── api/
│   ├── index.php            # Pure PHP API フロントコントローラ
│   └── src/                 # バックエンド本体（Composer 不要）
├── assets/                  # ビルド済みフロントエンド資産
└── data/                    # データ保存先（自動生成・HTTP 直アクセス遮断）
    ├── .htaccess            # Deny from all（Apache 二重防御）
    ├── app.sqlite           # SQLite データベース（初回ウィザードで生成）
    ├── config.php           # 暗号化鍵・サイト設定（初回ウィザードで生成）
    ├── sessions/            # セッション保存先
    └── uploads/             # 添付画像・ファイル保存先
```

### ステップ 2: サーバーへアップロード
FTP / SFTP クライアント（FileZilla / Cyberduck 等）またはサーバー管理パネルのファイルマネージャを使い、解凍した中身一式を Web 公開ディレクトリへアップロードします。

- ドメイン直下に置く場合: `public_html/` などへ展開
- サブディレクトリに置く場合: `public_html/mindmap/` などへ展開（後述の「サブディレクトリ運用」参照）

> [!IMPORTANT]
> ドットから始まる `.htaccess` および `data/.htaccess` も必ずアップロードしてください。FTP ソフトによっては隠しファイルが非表示になることがあります。

### ステップ 3: 初回セットアップウィザードを完了
ブラウザで設置先の URL（例: `https://example.com/` または `https://example.com/mindmap/`）にアクセスすると、**初回セットアップウィザード**が自動起動します。

1. **サーバー環境チェック**: PHP バージョン・必須拡張・`data/` の書き込み権限がすべて緑色（OK）であることを確認します。
2. **サイト設定と管理者アカウント作成**:
   - **サイト名**（例: `MindAtelier` やチーム名）
   - **新規ユーザー登録の許可**: 公開登録を許可するか、管理者による登録・招待制にするかを選択（後から管理画面で変更可能）
   - **管理者アカウント**: 表示名（80文字以内）、メールアドレス、パスワード（8文字以上）
3. 「セットアップを完了」を押すと `data/config.php` と `data/app.sqlite` が生成され、スターターフォルダとウェルカムマップが開いた状態で利用を開始できます。

---

## 3. レンタルサーバー別導入ヒント

日本の主要な共有レンタルサーバーでは、標準状態で Apache + `.htaccess` が有効です。

### エックスサーバー（Xserver）
1. サーバーパネルの **「PHP Ver.切替」** で対象ドメインの PHP を **8.1 以上**（推奨 8.2 / 8.3）に設定します。
2. `public_html/`（または `public_html/mindmap/`）へファイル一式をアップロードします。
3. `data/` のパーミッションが `755`（書き込み不可の場合は `707` または `775`）になっていることを確認し、ブラウザでアクセスします。

### さくらのレンタルサーバ
1. サーバコントロールパネルの **「PHPのバージョン選択」** で **PHP 8.1 以上（モジュール版または CGI 版）** を選択します。
2. `www/` 配下の公開ディレクトリへ `.htaccess` を含めてアップロードします。
3. パーミッションエラーが出る場合は `data/`、`data/uploads/`、`data/sessions/` を `755` または `705` に調整してください。

### ロリポップ！（LOLIPOP!）
1. ユーザー専用ページの **「PHP設定」** で対象ドメインの PHP を **8.1 以上（モジュール版推奨）** に設定します。
2. ロリポップ！FTP または SFTP で公開ディレクトリへアップロードします。
3. PHP が CGI 版で動作している環境でも `.htaccess` はそのまま動作します。

### ConoHa WING
1. コントロールパネルの **「サイト管理」→「応用設定」→「PHP設定」** で PHP **8.1 以上** を選択します。
2. `public_html/<ドメイン>/` 配下へアップロードすれば、`.htaccess` が自動で有効になります。

---

## 4. Web サーバー設定（Apache / Nginx）

### Apache の場合
配布 Zip に含まれるルートの `.htaccess` と `data/.htaccess` をそのまま配置するだけで動作します（`mod_rewrite` と `mod_headers` が有効である必要があります）。

同梱 `.htaccess` の主な役割：
- `^data(/|$)` への直接 HTTP リクエストを `403 Forbidden` で遮断
- 実在する静的ファイル以外の `/api/...` を `api/index.php` へルーティング
- その他の SPA パス（`/observe/...`、`/monitor`、`/embed/...` 等）を `index.php` へルーティング
- `/embed/` 以外のルートに `X-Frame-Options: SAMEORIGIN` と `X-Content-Type-Options: nosniff` を付与

### Nginx の場合
Nginx は `.htaccess` を読み込まないため、サーバーブロックへ以下を追加してください。**`data/` への直アクセス拒否設定は必須です。**

```nginx
server {
    listen 80;
    server_name mindmap.example.com;
    root /var/www/mindatelier;
    index index.php;

    client_max_body_size 20M;

    # data/ および隠しファイルへのアクセスを完全遮断
    location ^~ /data/ {
        deny all;
        return 403;
    }
    location ~ /\. {
        deny all;
        return 403;
    }

    # API ルーティング
    location ^~ /api/ {
        try_files $uri /api/index.php?$query_string;
    }

    # SPA ルーティング
    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
    }
}
```

---

## 5. サブディレクトリ運用

`https://example.com/mindmap/` のようなサブディレクトリに設置しても、`index.php` が `$_SERVER['SCRIPT_NAME']` からベースパス（`window.__MINDATELIER_BASE__`）を自動検出し、API・アセット・共有 URL・Service Worker を自動で切り替えます。

- **Apache**: 同梱の `.htaccess` は相対ターゲット（`api/index.php` / `index.php`）を使用しているため、特別な書き換えなしにサブディレクトリでもそのまま動作します。
- **Nginx（サブディレクトリ `/mindmap/` に置く場合）**:

```nginx
location ^~ /mindmap/data/ {
    deny all;
    return 403;
}

location ^~ /mindmap/api/ {
    try_files $uri /mindmap/api/index.php?$query_string;
}

location /mindmap/ {
    try_files $uri $uri/ /mindmap/index.php?$query_string;
}
```

---

## 6. アップデート手順

MindAtelier は **`data/` ディレクトリにすべてのデータと設定が集約** されています。

1. 念のため管理画面（`管理設定` → `バックアップ / 復元`）または FTP で `data/` フォルダ全体のバックアップを取得します。
2. 新しいバージョンの `mindatelier-vX.Y.Z.zip` をダウンロードして解凍します。
3. 解凍したファイルのうち、**`data/` を除いたすべてのファイル（`index.php`, `sw.js`, `manifest.webmanifest`, `.htaccess`, `api/`, `assets/`）** をサーバーへ上書きアップロードします。
4. ブラウザでアクセスすると、必要に応じて SQLite スキーマのマイグレーションが自動実行されます。

> [!CAUTION]
> アップデート時にサーバー上の `data/` を削除・上書きしないようご注意ください。`data/config.php` や `data/app.sqlite` が上書きされるとデータが失われます。

---

## 7. ローカル開発・ソースからのビルド

ソースコードを編集してビルドやパッケージングを行う場合の手順です（サーバー本番運用のみであれば不要です）。

```bash
# 1. フロントエンドビルド
cd frontend
npm install
npm run build

# 2. PHP ビルトインサーバーで起動
cd ..
php -S 127.0.0.1:8787 -t server server/router.php
# => http://127.0.0.1:8787

# 3. 配布用 Zip パッケージを生成
node scripts/build-zip.mjs
# => releases/mindatelier-vX.Y.Z.zip
```
