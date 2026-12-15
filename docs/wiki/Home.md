# MindAtelier 公式 Wiki

**Zipを解凍してPHPサーバーに置くだけ。完全無制限のセルフホスト型OSSマインドマップ**

MindAtelier（マインドアトリエ）は、MySQL・Node.js・Docker・Composer を一切使わずに、PHP 8.1+ と SQLite（WAL + FTS5）だけで動作するセルフホスト型マインドマップ・ワークスペースです。

---

## オンラインデモ（インストール不要）

サーバーへデータを送信せず、ブラウザ内の `localStorage` だけで操作感やエクスポート・プレゼン・タイムマシン履歴を体験できます。

- **ライブデモ**: https://mindatelier.vercel.app/
- **リポジトリ**: https://github.com/Ryuto-dev/mindatelier
- **リリース一覧（配布Zip）**: https://github.com/Ryuto-dev/mindatelier/releases

---

## 主な特徴

- **Zero-Config 30秒デプロイ**: 配布Zip（`mindatelier-vX.Y.Z.zip`）を解凍してサーバーへアップロードするだけ。初回アクセス時のセットアップウィザードで即時稼働します。
- **完全無制限（No Artificial Limits）**: プロジェクト数・ノード数・キャンバスサイズに上限はありません。仮想化描画と差分同期により大規模マップも快適に動作します。
- **思考を止めないエディタ ＆ 日本語IME保護**: `Tab`（子追加）・`Enter`（兄弟追加）・空間方向キー移動・`Space`（開閉）・`Ctrl/⌘ + K`（コマンドパレット）を備え、日本語変換中の誤爆を徹底ガードします。
- **ハイブリッドレイアウト**: 基本は自動整列で美しく展開し、ノード単位の「自動整列」トグルをOFFにすることでドラッグによる自由配置も併用できます。
- **リッチノード ＆ ナレッジ連携**: Markdownノート、アイコン＆`:emoji:`、画像/ファイル添付、タスク進捗集計リング、複数ノード境界線、中継点＆両端マーカー付き関連線、マップ間ポータルリンク＆バックリンクを搭載。
- **共同編集・Monitor投影・Observer / Embed**: `Yjs` CRDT（個人別Undo/Redo）＋ WebRTC P2P ＋ 適応型 HTTP Delta Sync、5段階権限リンク共有、`<iframe>` 埋め込み、6桁コード＆QRで即投影する **Monitorモード**、**Observerモード**、同期タイマー＆ライブ投票を統合。
- **Google AI Studio (BYOK) ＆ タイムマシン履歴**: ブラウザローカル直結またはサーバー暗号化共有キーによるGemini連携（5機能・1手Undo対応）と、バージョン履歴タイムマシン再生＆復元を備えています。
- **タブレット・トラックパッド最適化 ＆ PWA**: トラックパッドのピンチズーム時にページ全体が拡大されない制御、タブレット横画面対応レスポンシブバー、`y-indexeddb`＋Service Workerによるオフライン編集に対応。

---

## ドキュメント一覧

| ページ | 主な内容 |
|---|---|
| [インストールとデプロイ](Installation-and-Deployment) | 動作要件、Zip解凍30秒導入、レンタルサーバー別手順、Apache / Nginx設定、サブディレクトリ運用、アップデート |
| [基本操作とショートカット](User-Guide-and-Shortcuts) | 基本操作、ショートカット一覧、IME保護、自動整列/手動切替、空白ノード削除、中心トピック＝プロジェクト名同期、境界線・関連線（12色/両端形状/中継点）、タスク・アウトライン・タブレット操作 |
| [共有・Observer・Monitor・共同編集](Sharing-Observer-and-Monitor) | 5段階権限リンク、パスワード/期限、Observer（Guided/Free）、`<iframe>`埋め込みとCSP、Monitor 6桁コード大画面投影、Yjs＋WebRTC同期、タイマー＆ライブ投票 |
| [AIアシスタント設定 (BYOK)](AI-Assistant-Setup) | Google AI Studio (Gemini API) キー取得、ブラウザローカル保存とサーバー共有プロキシ、日次上限、5つのAI思考支援機能 |
| [インポート・エクスポートとバックアップ](Import-Export-and-Backup) | PNG/SVG/印刷PDF/Markdown/Mermaid/`.matelier.zip`出力、FreeMind(`.mm`)/XMind(`.xmind`)/Markdown/Zip読込、タイムマシン履歴、管理者Zipバックアップ＆復元、PWAオフライン |
| [トラブルシューティング・FAQ](Troubleshooting-and-FAQ) | PHP・SQLite WAL/FTS5・パーミッション問題、トラックパッド/タブレットTips、よく使う設定確認、AGPL-3.0ライセンス |

---

## 関連ドキュメント（リポジトリ内）

- 技術仕様書: `docs/SPECIFICATION.md`
- 変更履歴: `CHANGELOG.md`
- コントリビュートガイド: `CONTRIBUTING.md`
- セキュリティポリシー: `SECURITY.md`
- ライセンス: `LICENSE`（GNU Affero General Public License v3.0）
