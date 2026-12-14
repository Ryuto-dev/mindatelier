# Contributing to MindAtelier

MindAtelier へのコントリビュートを歓迎します！バグ報告、機能提案、ドキュメント改善、Pull Request のいずれも大歓迎です。

## 開発環境のセットアップ

### 必要要件
- PHP 8.1 以上（`pdo_sqlite`, `json`, `mbstring`, `fileinfo`, `openssl`）
- Node.js 20 以上 / npm

### 起動手順
```bash
git clone https://github.com/Ryuto-dev/mindatelier.git
cd mindatelier

# フロントエンドの依存インストール＆ビルド
cd frontend
npm install
npm run build

# PHPビルトインサーバー起動
cd ..
php -S 127.0.0.1:8787 -t server server/router.php
```

Vite の HMR を使う場合は、別ターミナルで `cd frontend && npm run dev` を実行し、`http://127.0.0.1:5173` にアクセスしてください（`/api` は自動で `127.0.0.1:8787` にプロキシされます）。

## テスト・検証チェック

Pull Request 作成前に以下がパスすることを確認してください：

```bash
# PHP 構文チェック
find server -name "*.php" -exec php -l {} +

# TypeScript 型検査 & Vite ビルド
cd frontend && npx tsc -b --noEmit && npm run build

# 配布Zipビルド確認
cd .. && node scripts/build-zip.mjs
```

## 設計上の原則

1. **Zero-Config の維持**: PHPバックエンドは Composer 実行や外部DBを必要としない Pure PHP 8.1+ で実装します。
2. **日本語IMEの保護**: キーボード操作ハンドラには必ず `ime.ts` の IME 判定を組み込んでください。
3. **ライセンス互換性**: 新規に導入する依存パッケージはすべて **AGPL-3.0** と互換性のあるライセンス（MIT / Apache-2.0 / BSD / ISC 等）に限定してください。

## ライセンスについて

本プロジェクトにコントリビュートされたコードは [AGPL-3.0](./LICENSE) の下で公開されることに同意したものとみなされます。
