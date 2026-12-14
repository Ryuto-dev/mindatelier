# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| `0.1.x` | :white_check_mark: |

## Reporting a Vulnerability

セキュリティ上の脆弱性を発見された場合は、公開 Issue には投稿せず、GitHub の **Private Vulnerability Reporting（Security Advisories）** またはメンテナー宛の連絡経路から非公開でご報告ください。再現手順と影響範囲をお知らせいただければ、迅速に確認・修正を行います。

## Self-Hosting Security Checklist（サーバー運用者向け）

- **Apache**: 同梱の `.htaccess` および `data/.htaccess` が有効（`AllowOverride All`）であることを確認してください。ブラウザから `/data/app.sqlite` や `/data/config.php` にアクセスし、`403 Forbidden` になることを推奨チェックとして確認してください。
- **Nginx**: Apache 用の `.htaccess` は無効なため、`README.md` 記載の `location ^~ /data/ { deny all; return 403; }` を必ずサーバー設定へ追加してください。
- **HTTPS**: 認証クッキーを安全に送信するため、本番環境では必ず HTTPS（SSL/TLS）を有効化してください。
