# MindAtelier — セルフホスト型OSSマインドマップ 正式仕様書 v1.0（確定版）

> [!NOTE]
> - **プロジェクト名**: **MindAtelier（マインドアトリエ）**
> - **ライセンス**: **GNU Affero General Public License v3.0 (AGPL-3.0)**
> - **配布形態**: ビルド済みZip（`mindatelier-vX.Y.Z.zip`）を解凍してPHP対応サーバーに置くだけで即稼働（Zero-Config）
> - **ステータス**: **仕様確定版（v1.0 Final）**

---

## 1. プロジェクト概要・ビジョン

### 1.1 ビジョン
**「思考を止めない爆速の操作感と洗練されたモダンなデザインを、Zipを解凍してサーバーに置くだけで誰でもセルフホストできる、完全無制限の高機能マインドマップソフトウェア」**

### 1.2 5つの設計原則
1. **完全無制限のセルフホスト（No Artificial Limits）**
   - プロジェクト数・キャンバスサイズ・ノード数に人為的な上限を一切設けない。大規模マップでも仮想化描画と差分同期で60fpsの軽快さを維持する。
2. **WordPress以上の手軽さ（Zero-Config Zip Deploy）**
   - MySQL・Node.js・Docker・SSHすべて不要。国内の一般的な共有レンタルサーバー（PHP 8.1+ / SQLite）へZip解凍ファイルをアップロードし、初回アクセス30秒で稼働開始。
3. **思考を止めないマルチデバイスUX（Keyboard / Trackpad / Mouse / Mobile / PWA）**
   - 日本語IME完全保護付きのキーボード操作、トラックパッド慣性パン＆ピンチズーム、モバイル親指操作、PWAアプリ化・オフライン編集を設計段階から統一設計。
4. **「創る・繋ぐ・議論する・魅せる」の一体体験**
   - リアルタイム同時編集、コード入力で別モニターに即投影する **Monitor / Observer モード**、ブレストタイマー、ライブ投票、マップ間Wikiリンク、プレゼンテーションを1つのプロダクトに統合。
5. **プライバシー優先の拡張AI（BYOK: Google AI Studio）**
   - ユーザー自身のGoogle AI Studio（Gemini API）キーを設定するだけでAI思考支援を解放。キー未設定時は完全オフライン／ローカル完結ツールとして動作。

### 1.3 ライセンス＆依存方針（AGPL-3.0）
- 個人・チーム・企業内のセルフホスト利用および改変は完全無料かつ自由。
- 改変版をネットワーク経由のSaaSとして第三者提供する場合のみソース公開義務が発生し、OSSコミュニティを保護する。
- 同梱・採用するサードパーティライブラリはすべて AGPL-3.0 互換ライセンス（MIT / Apache-2.0 / BSD / ISC）に限定する。

---

## 2. ゼロ設定デプロイ仕様（「Zipを解凍してサーバーに入れるだけ」）

### 2.1 動作環境
- **PHP**: 8.1 以上（必須拡張：`pdo_sqlite`, `json`, `mbstring`, `fileinfo`, `openssl`）
- **任意拡張**: `gd` または `imagick`（添付画像サムネイル最適化）、`apcu`（プレゼンス高速キャッシュ）
- **Webサーバー**: Apache（`.htaccess` 同梱で即稼働）／ Nginx（公式設定スニペット同梱）
- **データベース**: SQLite3（WALモード + FTS5全文検索、`data/app.sqlite` を自動生成）
- **対応ホスティング例**: エックスサーバー、さくらインターネット、ロリポップ、ConoHa WING、MixHost、VPS、自宅サーバー

### 2.2 配布Zipディレクトリ構造（`mindatelier-vX.Y.Z.zip`）
```text
mindatelier/
├── index.php                # SPAエントリ（サブディレクトリ設置自動検出 + PWA/Embedルーティング）
├── manifest.webmanifest     # PWAマニフェスト
├── sw.js                    # Service Worker（アプリシェルキャッシュ・オフライン起動）
├── .htaccess                # URLリライト + data/直アクセス遮断 + セキュリティヘッダ
├── LICENSE                  # AGPL-3.0 全文
├── api/
│   ├── index.php            # 単一フロントコントローラ
│   └── src/                 # 依存ゼロのPure PHPバックエンド（Composer実行不要）
├── assets/                  # Viteビルド済みフロントエンド（JS / CSS / SVGアイコン）
└── data/                    # 書き込み可能ディレクトリ（初回アクセス時に自動初期化）
    ├── .htaccess            # Deny from all（Apache二重防御）
    ├── app.sqlite           # メインDB（WALモード）
    ├── config.php           # 暗号化鍵・サイト設定（初回ウィザードで自動生成）
    └── uploads/             # 添付画像・ファイル（ランダムハッシュ名保存＋PHP実行無効化）
```

### 2.3 セットアップ・バックアップ・アップデート
- **初回30秒ウィザード**：`data/config.php` 未存在時に自動起動 → PHP/拡張/書き込み権限セルフチェック → 管理者作成・サイト名・新規登録ポリシー（公開 / 招待制 / 管理者のみ）設定 → 即サンプルマップ画面へ。
- **完全バックアップ**：`data/` フォルダを丸ごと保存するだけで全データ完結。管理画面からのワンクリックZipバックアップ＆リストア機能も内蔵。
- **無停止アップデート**：`data/` 以外を新Zipで上書きアップロード → 初回アクセス時にSQLiteスキーママイグレーションが自動実行。

---

## 3. ホーム画面・ダッシュボード＆プロジェクト管理

### 3.1 プロジェクト管理と整理機能
- **無制限プロジェクト**：自動生成SVGサムネイル、更新日時、共有バッジ、タグ、お気に入り星マークをカード／リスト切替で表示。
- **3軸のまとめる機能**：
  1. **多階層フォルダ / コレクション**：ドラッグ＆ドロップでプロジェクトを階層整理。
  2. **カラータグ（マルチラベル）**：1つのプロジェクトに複数タグを付与して横断フィルタ。
  3. **スマートビュー**：すべて / 最近使った / お気に入り / 共有されたマップ / テンプレート / ゴミ箱（論理削除・復元・完全削除）。
- **グローバル全文検索**：SQLite FTS5 を用い、全プロジェクトのタイトル・タグ・全ノード本文・Markdownノートを瞬時に横断検索。

### 3.2 テンプレートライブラリ＆カスタムテンプレート保存
- **内蔵テンプレート**：シンプル、ブレインストーミング、会議議事録、プロジェクトWBS、KPT振り返り、SWOT分析、読書メモ、週次計画。
- **カスタムテンプレート保存**：任意のプロジェクトを「テンプレートとして保存」（個人用 / サーバー全体共有用）可能。よく使う思考フレームワークを1クリックで何度でも複製起動。

### 3.3 インタラクティブ・チュートリアル（オンボーディング体験）
- **初回ガイドツアー**：新規ユーザーが初めてエディタを開いた際、実際のキャンバス上で `Tab`（子追加）、`Enter`（兄弟追加）、中空リングクリック（開閉）、D&D（親子付替・自由配置）、`Ctrl/⌘ + K`（コマンドパレット）をステップ形式で体験できるインタラクティブ・チュートリアルを表示。
- **スキップ＆再表示**：ワンクリックでスキップ可能。ヘッダーメニューやコマンドパレットからいつでも再起動でき、チームメンバーへの操作定着をサポート。

---

## 4. キャンバス・レイアウト・マルチデバイス操作仕様

### 4.1 無限キャンバス＆大規模パフォーマンス設計
- **無限空間**：座標上限なし、滑らかズーム（10%〜400%）。
- **無限ノード対応（60fps維持）**：
  - **HTML + SVG ハイブリッド描画**：ブランチ曲線・関連線・境界線はSVGレイヤー、ノード本体・テキスト・IME編集・絵文字・サムネイルはCSS `translate3d/scale` カメラ配下の軽量HTMLレイヤー。
  - **Viewport Culling（表示領域仮想化）**：ビューポート外のノード・エッジを描画スキップし、数千ノード規模でも軽快。
  - **LOD（詳細度制御）**：高倍率ズームアウト時は画像・バッジを軽量表現へ切替。

### 4.2 ハイブリッドレイアウト（自動整列 ＋ 手動配置）
- **自動整列（Auto Layout）**：
  - テキスト増減・開閉・画像サイズ変更に合わせてリアルタイム衝突回避＆スプリング補間アニメーションで自動整列。
  - レイアウト種別：**放射状マインドマップ（標準・左右自動バランス）**、**組織図（トップダウン）**、**右展開ツリー／リスト** をプロジェクト単位またはサブツリー単位で切替可能。
  - D&Dによる親付け替え（Reparent）・兄弟順序入替（Reorder）を吸着プレビュー付きで直感操作。
- **手動配置（Manual Positioning）**：
  - 任意のノードを自由座標へドラッグ調整可能（親からの相対オフセット `manualOffset: { dx, dy }` を保持するため、親ブランチが移動しても相対配置を維持）。
  - 水平・垂直のスナップ整列ガイドを表示。
  - キャンバス空白部へのドロップ／ダブルクリックで独立した**フローティングトピック**を作成し、そこからさらに枝を伸ばせる。
- **ワンクリック再整列**：手動調整した特定ブランチまたはマップ全体を1ボタンで自動整列へリセット（Undo対応）。

### 4.3 双方向アウトラインモード（マップ ⇔ アウトライン同期）
- ツールバーまたは `Ctrl/⌘ + \` で **マップ表示 / アウトライン表示 / スプリット表示（左右同時）** をシームレス切替。
- 同一の `Y.Doc` に直接バインドされているため、アウトライン側でのインデント変更（`Tab`/`Shift+Tab`）・並び替え・長文入力がマップ側へ0msでリアルタイム反映（同時編集メンバーにも即同期）。
- モバイルでの片手長文メモ作成や、構成案の高速ドラフトに最適。

### 4.4 キーボード操作・コマンドパレット・日本語IME完全保護

| 操作 | ショートカット（Win / Mac） | 動作 |
|---|---|---|
| **コマンドパレット** | `Ctrl/⌘ + K` | 全コマンド・ノードジャンプ・マップ切替・AI・モニター接続・テーマ変更をファジー検索＆即実行 |
| **ノード生成** | `Tab` / `Enter` | 子トピック作成 / 兄弟トピック作成（ルート時は子） |
| | `Shift + Enter` / `Esc` | ノード内改行 / 編集確定 |
| **移動・開閉** | `↑ ↓ ← →` / `Space` / `F6` | 空間方向フォーカス移動 / サブツリー開閉 / 中心復帰 |
| **編集・書式** | `Del/BS` / `Ctrl/⌘ + Z` | 削除 / 個人別Undo（`Shift+Z` でRedo） |
| | `Ctrl/⌘ + B` / `I` / `U` | 太字 / 斜体 / 下線 |
| | `Alt + Shift + ↑↓` | フォントサイズ増減 |
| **表示・集中** | `Ctrl/⌘ + \` | マップ ⇔ アウトライン表示切替 |
| | `F` | **ディープフォーカスモード**（選択ブランチ以外を暗転） |
| | `+` / `-` / `0` / `Ctrl/⌘+Shift+H` | ズーム操作 / 全体フィット |
| | `Ctrl/⌘ + F` | マップ内横断検索（本文・ノート・コメント） |

> [!WARNING]
> **日本語IME誤爆防止（必須実装要件）**
> すべてのショートカットハンドラで `event.isComposing || event.keyCode === 229` および Safari 特有の `compositionend` 直後 `keydown` ガードを徹底し、漢字変換確定の `Enter` や変換候補選択の `Tab` / 矢印キーによる誤動作を完全に防止する。

### 4.5 トラックパッド・マウス・モバイル・PWA仕様

| 入力・環境 | 最適化仕様 |
|---|---|
| **トラックパッド** | 2本指スワイプで慣性パン、ピンチイン/アウトでカーソル中心ズーム。ホイール挙動（ズーム優先 / パン優先）を設定切替可能。 |
| **マウス** | 中ドラッグ / 右ドラッグ / `Space`＋左ドラッグでパン、ホイールでカーソル中心ズーム、左ドラッグ矩形選択で複数ノード一括操作。 |
| **モバイル / タブレット** | 1本指パン、2本指ピンチズーム、タップ選択、ダブルタップ編集、長押しコンテキストメニュー。画面下部に親指操作用**モバイルクイックバー**（子追加・兄弟追加・アウトライン切替・スタイル・AI・Undo）を配置し、ソフトキーボード出現時に選択ノードが隠れないようカメラを自動オフセット。 |
| **PWA＆オフライン** | Web App Manifest + Service Worker でホーム画面追加・スタンドアロンアプリ起動。`y-indexeddb` によりオフライン中も閲覧・編集を継続でき、オンライン復帰時にCRDTで競合なくサーバーへ自動同期。 |

---

## 5. リッチノード・ナレッジ連携・アピアランス・出力＆印刷・履歴

### 5.1 リッチノード＆テキストスタイル
- **テキスト＆ノード外観**：フォント種別・サイズ、太字/斜体/下線/打消し線、文字色、背景色、枠線（色・太さ・線種）、ノード形状（角丸・ピル・矩形・下線のみ・枠なし）、ブランチ線の太さ・曲率。
- **Markdownノート**：ノード付属のリッチメモ（Markdown編集・プレビュー・チェックリスト・コードブロック・ピン留め・全文検索対応）。
- **アイコン＆絵文字**：テーマ連動ベクターアイコン（200種以上）＋ `:emoji:` インライン補完＋左右配置。
- **添付ファイル＆画像**：D&D／クリップボード貼付でアップロード。画像はリサイズ可能なサムネイル＋ライトボックス拡大、PDF等はダウンロードバッジ表示（管理画面で容量上限設定可）。
- **関連線（Connections）＆境界線（Boundaries）**：ツリー横断のベジェ矢印線（ラベル・制御点調整可）、ブランチを囲む境界枠（角丸・雲形・波線・透過色・見出しラベル）。
- **タスクチェックボックス＆進捗自動ロールアップ**：
  - 任意のノードにチェックボックス・期限・担当者を設定可能。
  - 配下にタスクを持つ親ノードへ完了進捗（例：`3/5` 進捗リング＋パーセンテージ）を自動リアルタイム集計。完了済みタスクの表示/非表示フィルタ対応。
- **マップ間リンク（Wikiリンク / ポータルノード）**：
  - 任意のノードを別プロジェクトまたは別プロジェクト内の特定ノードへ接続するポータルリンクに設定可能（クリックでスムーズ遷移、履歴バック対応）。
  - Markdownノート内の `[[プロジェクト名]]` 記法補完に対応し、リンク先プロジェクト側からは**バックリンク（被リンク一覧）**を参照可能。
- **ノードコメント**：スレッド形式の議論・解決済みマーク・未読バッジ。

### 5.2 アピアランス変更
- **アプリUIテーマ**：ライト / ダーク / OSシステム連動、カスタムアクセントカラー、UI密度（標準 / コンパクト）。
- **プロジェクト外観**：10種以上の厳選テーマプリセット（Minimal Light, Midnight Dark, Atelier Pastel, Blueprint, Warm Paper, High Contrast等）＋ キャンバス背景（無地 / ドットグリッド / 方眼 / カスタム色）。

### 5.3 エクスポート・インポート＆印刷エンジン
- **エクスポート**：
  - **ポータブルパッケージ（`.matelier.zip`）**：マップJSON＋全添付画像/ファイルを1ファイルに同梱（別サーバーへの完全移行・ローカル保存用）
  - **ネイティブJSON（`.matelier.json`）**
  - **画像・ベクター**：PNG（1x / 2x / 4x・透過背景対応）、SVG（テキスト保持ベクター）
  - **ドキュメント**：PDF、Markdownアウトライン、Mermaid（`mindmap`記法）
- **インポート**：`.matelier.zip` / `.matelier.json` / Markdownリスト / FreeMind（`.mm`） / XMind（`.xmind`）
- **印刷エンジン（Print Preview）**：
  - **1ページ自動フィット印刷**（A4/A3・縦横自動最適回転）
  - **ポスター分割印刷（タイリング）**：巨大マップを複数枚へ自動分割し、貼り合わせ用トリムマーク付きで印刷
  - **アウトライン文書印刷**：階層テキスト＋Markdownノート付きの議事録フォーマットで印刷

### 5.4 変更履歴（バージョン履歴・タイムマシン）
- 編集セッション区切り・操作数ごとに自動スナップショット＆イベントログをSQLiteへ保存。
- **タイムラインプレイバック**：スライダーおよび再生ボタンで、過去から現在への思考の成長過程をアニメーション再生（編集者・日時・変更箇所ハイライト）。
- 任意時点への**復元**（現在状態も履歴に保全）または**別プロジェクトとして複製**。

---

## 6. 共有・権限管理・ワークショップ・プレゼン＆Observer/Monitorモード

### 6.1 リンク共有・権限管理・外部埋め込み（`<iframe>`）
共有は **URLリンク発行を基本** とし、アカウント招待との併用および細かな権限制御を実現します。

| 権限レベル | 閲覧 | 検索・コピー | 投票・コメント | 編集 | 共有・設定変更 |
|---|---|---|---|---|---|
| **Owner（所有者）** | 可 | 可 | 可 | 可 | 可 |
| **Editor（編集者）** | 可 | 可 | 可 | 可 | 不可 |
| **Commenter（コメント可）** | 可 | 可 | 可 | 不可 | 不可 |
| **Viewer（閲覧専用）** | 可 | 設定による | 不可 | 不可 | 不可 |
| **Observer（観戦専用）** | 可（操作制限） | 不可 | 不可 | 不可 | 不可 |

- **リンク共有オプション**：有効/無効、権限レベル、パスワード保護、有効期限、トークン再発行（即時失効）。
- **外部サイト埋め込み（Embed `<iframe>`）**：
  - 共有設定から専用埋め込みURL（`/embed/{token}`）および `<iframe>` コードを1クリックコピー。
  - ブログ・WordPress・Notion・社内Wiki等に、最小限のズーム/フィット/フルスクリーンボタンだけを備えたインタラクティブマップを埋め込み可能。
  - 管理画面で `Content-Security-Policy: frame-ancestors`（全許可 / 指定ドメインのみ許可 / 無効）を安全に制御。

### 6.2 プレゼンテーションモード＆ワークショップ支援
- **プレゼンテーションモード**：
  - **クイックプレゼン**：ルート→主要ブランチを自動巡回して映画的なパン＆ズーム再生。
  - **カスタムスライド**：キャンバス上で複数ノードを囲んでスライド順・画角・スピーカーノートを定義しフルスクリーン再生。
- **ディープフォーカスモード**：選択中ブランチ以外を半透明暗転させ、思考や議論を一点集中。
- **ブレストタイマー（全端末＋Monitor同期）**：
  - カウントダウンタイマー（1/3/5/10分・カスタム設定、一時停止、終了サウンド）を起動すると、同時編集メンバー全員および接続中のMonitor画面の隅にリアルタイム同期表示。
- **ライブ投票（ドットボーティング）**：
  - ホストが投票セッションを開始（1人あたり票数例：3票、記名/匿名設定、タイマー連動可）。
  - 各参加者がノードをクリックして投票し、リアルタイムまたは開票タイミングで得票バッジ＆上位ランキングハイライトをキャンバス＆Monitor画面に反映。

### 6.3 Observer / Monitor モード（操作しないで見せる専用機能）

#### A. Monitorモード（ペアリングコード連携・大画面投影）
会議室の大型モニター・プロジェクター・スマートTV・配信用ブラウザ等でログイン不要のまま `/monitor` を開くだけで、手元端末から自在に投影を制御できます。

```mermaid
sequenceDiagram
  participant TV as モニター端末（/monitor）
  participant PHP as MindAtelier PHP API
  participant Host as 操作者端末（PC/スマホ）

  TV->>PHP: POST /api/monitor/register（ログイン不要）
  PHP-->>TV: 6桁ペアリングコード（例: 482-917）+ QRコード表示
  Host->>PHP: POST /api/monitor/pair（code, map_id, 投影ポリシー・権限）
  PHP-->>Host: ペアリング確立（session_token）
  PHP-->>TV: 接続承認（操作UI完全非表示で投影開始）
  loop リアルタイム投影同期（WebRTC P2P / HTTP Delta）
    Host->>TV: 投影モード・カメラ・強調ノード・タイマー・投票集計・編集差分
    TV->>TV: 60fps滑らかカメラ補間描画（Clean View / Freeze / Blackout対応）
  end
```

- **3つの投影モード（手元からワンクリック切替）**：
  1. **Follow Mode（編集追従）**：操作者が編集・移動している場所を滑らかなカメラ追従で自動映写。
  2. **Spotlight / Pin Mode（指定エリア固定）**：操作者が指定した特定ノード／ブランチ／範囲をモニターに固定表示（手元では別箇所を秘密裏に下調べ・編集可能）。
  3. **Presentation Sync Mode（スライド同期）**：手元をリモコン兼スピーカーノート表示にし、モニター側だけフルスクリーンでスライド送り。
- **投影権限＆安全制御**：
  - **Clean View**：編集ツールバー・非公開ノート・コメント・入力中カーソルを非表示にするトグル。
  - **Freeze（画面一時停止）＆ Blackout（暗転）**：ワンクリックで静止画ホールドまたはロゴ暗転。
  - **投影許可スコープ**：単一マップ限定 or ホストのマップ切替に追従許可を選択可能。ホスト切断時にモニター画面は即座に待機画面へ復帰。

#### B. Observerモード（観戦専用URL `/observe/{token}`）
- ウェビナー視聴者・生徒・クライアント向けの観戦専用リンク。編集UIを完全排除し、権限設定により **Guided Observer（ホスト視点へ強制追従）** または **Free Observer（閲覧のみの自由パン＆ズーム＋ホスト視点復帰ボタン）** を選択可能。

---

## 7. AI機能仕様（Google AI Studio / Gemini API — BYOK）

ユーザー自身の **Google AI Studio APIキー（Gemini API）** を入力するだけで、追加サーバーコストゼロでAI機能を利用できます。キー未設定時はAI関連UIを完全に隠す設定も可能です。

### 7.1 APIキー管理の2モード（プライバシー＆チーム両対応）
1. **ブラウザローカル保存モード（デフォルト推奨）**：APIキーをブラウザ内のみに保存し、ブラウザから直接 Gemini REST API へ通信。PHPサーバーには一切キーを送らないため、共有サーバー環境でも最高レベルのプライバシーを保証。
2. **サーバー暗号化共有モード（チーム用・任意）**：管理者が `data/config.php` にAES-256-GCM暗号化保存し、`/api/ai/proxy` 経由でチーム全員に提供（ユーザー別の日次利用回数制限付き）。
- **モデル自由設定**：高速ブレスト用（例：`gemini-2.5-flash`）と深い構造化用（例：`gemini-2.5-pro`）を設定画面から選択・自由文字列指定可能（新モデル登場時もコード改修不要）。

### 7.2 AI機能一覧
1. **アイデア展開（AI Brainstorm）**：選択ノードと周囲の文脈（親・兄弟）から子トピック候補を生成・選択一括追加。
2. **長文・議事録 → マインドマップ自動生成**：テキスト・会議録・記事を階層マインドマップへ一括変換。
3. **ブランチ要約＆Markdownノート自動執筆**：配下ツリーから要約・課題・アクションアイテムをMarkdownノートへ自動生成。
4. **アイデア整理・クラスタリング**：散らばったノード群を意味別に自動分類し、カテゴリ親ノードや境界線を提案。
5. **プレゼン構成＆スピーカーノート自動生成**：マップ全体から最適なスライド分割と発表台本を生成。
6. **1ステップUndo保証**：すべてのAI生成結果は単一のYjsトランザクションとして適用されるため、`Ctrl/⌘ + Z` 1回で完全に取り消し可能。

---

## 8. 技術アーキテクチャ・データモデル・API設計

### 8.1 共有レンタルサーバー × リアルタイム同時編集（3層ハイブリッド同期）

```mermaid
flowchart LR
  subgraph ClientA["編集者 / 操作者（React + TypeScript + Yjs + IndexedDB）"]
    EditorA["HTML/SVGハイブリッドキャンバス + アウトライン + Cmd+K"]
    YDocA["Y.Doc CRDT + 個人別UndoManager"]
    SyncA["Sync Engine（HTTP Delta + WebRTC）"]
    AIA["Gemini API Client（BYOK直結可）"]
    EditorA <--> YDocA <--> SyncA
    EditorA <--> AIA
  end

  subgraph Monitor["Monitor / Observer / Embed 端末"]
    ViewerM["表示専用キャンバス + カメラ補間 + タイマー/投票表示"]
    SyncM["Receiver Engine（HTTP Delta + WebRTC）"]
    ViewerM <--> SyncM
  end

  subgraph Server["共有レンタルサーバー（Pure PHP 8.1+ / SQLite WAL + FTS5）"]
    API["api/index.php（Auth / Sync / Signal / Monitor / Templates / AI Proxy）"]
    DB[("data/app.sqlite")]
    Files[("data/uploads/")]
    API <--> DB
    API <--> Files
  end

  SyncA -- "1. 永続化 & 適応型HTTP Delta Sync" --> API
  SyncM -- "1. 差分 & カメラ状態受信" --> API
  SyncA <-. "2. WebRTC DataChannel P2P（50ms未満・サーバー負荷極小）" .-> SyncM
```

- **Layer 1（確実基盤・全レンタルサーバー100%動作）**：適応型 HTTP Delta Sync + SQLite WAL（`busy_timeout=5000`）。他者同席・投影中は 300ms、アイドル時 2s、単独時 8s、タブ非表示で停止。PHPワーカーを占有せず共有サーバー規約を完全遵守。一定件数ごとにスナップショット自動コンパクション。
- **Layer 2（超低遅延ブースト）**：PHPシグナリングによる WebRTC DataChannel P2P 接続。ライブカーソル・文字入力・Monitorカメラ追従が 50ms未満＆60fps。P2P不可環境では自動フォールバック。
- **Layer 3（将来拡張）**：VPS等で任意に `y-websocket` URLを設定するだけでWebSocket同期へ切替可能。

### 8.2 CRDT（Yjs）ドキュメント構造（最終版）

```typescript
interface MindAtelierDoc {
  meta: Y.Map<any>;           // title, themeId, layoutType, canvasBg, gridType
  nodes: Y.Map<Y.Map<any>>;   // nodeId -> NodeData（フラット辞書 + サイクル自動防止）
  connections: Y.Map<any>;    // connId -> { fromId, toId, label, style, controlOffset }
  boundaries: Y.Map<any>;     // boundaryId -> { rootNodeId, shape, color, label }
  slides: Y.Array<any>;       // プレゼン用スライド配列 [{ id, nodeIds, viewport, speakerNote }]
  session: Y.Map<any>;        // timer: { running, endsAt, durationSec, label }, voteSession: { ... }
}

interface NodeData {
  id: string;
  parentId: string | null;
  isFloating?: boolean;
  positionMode: 'auto' | 'manual';
  manualOffset?: { dx: number; dy: number }; // 手動配置の相対オフセット
  x?: number;                 // フローティングトピック座標
  y?: number;
  side?: 'left' | 'right';
  order: string;              // Fractional Indexing
  text: string;
  collapsed: boolean;
  style: {
    bgColor?: string;
    textColor?: string;
    borderColor?: string;
    borderWidth?: number;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
    shape?: 'rounded' | 'pill' | 'rect' | 'underline' | 'none';
    fontFamily?: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
  };
  icons: string[];
  noteMarkdown?: string;
  task?: {
    checked: boolean;
    dueDate?: string;
    assigneeId?: string;
  };
  portalLink?: {
    targetMapId: string;
    targetNodeId?: string;
  };
  attachments: Array<{
    id: string;
    name: string;
    mime: string;
    size: number;
    isImage: boolean;
    width?: number;
  }>;
}
```

### 8.3 SQLite データベーススキーマ一覧（全18テーブル）

| テーブル名 | 役割 |
|---|---|
| `users` | ユーザーアカウント・ロール（Admin/Member）・アバター色・パスワードハッシュ |
| `folders` | ダッシュボードの多階層フォルダ |
| `maps` | プロジェクトメタデータ・サムネイルSVG・`latest_seq`・論理削除 |
| `tags` / `map_tags` | マルチカラータグ定義とプロジェクト紐付け |
| `maps_fts` | SQLite FTS5 仮想テーブル（タイトル・ノード本文・Markdownノートの横断全文検索） |
| `map_links` | マップ間ポータルリンク／Wikiリンク索引（バックリンク高速参照用） |
| `map_shares` | 招待ユーザー・共有URL・ObserverURL・EmbedURL・権限・パスワード・有効期限 |
| `map_updates` | Yjs差分バイナリログ（リアルタイム同期＆履歴再生） |
| `map_snapshots` | コンパクション済みスナップショット＆タイムマシン復元ポイント |
| `map_presence` | ライブカーソル＆選択ノードプレゼンス（短TTL） |
| `webrtc_signals` | WebRTC P2P確立用の一時シグナリングキュー |
| `comments` | ノード単位コメントスレッド＆解決状態 |
| `attachments` | 添付画像・ファイルメタデータ＆権限紐付け |
| `monitor_sessions` | 6桁ペアリングコード・投影モード・Clean View/Freeze/Blackout・カメラ状態 |
| `templates` | 内蔵・個人・全体共有のカスタムテンプレート |
| `ai_usage_logs` | サーバー共有Geminiキー利用時の日次レート制限管理 |
| `settings` | サイト名・容量上限・Embed CSPドメイン許可リスト・暗号化共有AIキー・スキーマ版 |

### 8.4 主要APIエンドポイント一覧

| カテゴリ | エンドポイント | 概要 |
|---|---|---|
| セットアップ＆認証 | `/api/setup`, `/api/auth/{login,logout,register,me}` | 初期セットアップ・セッション認証 |
| プロジェクト＆整理 | `/api/maps`, `/api/folders`, `/api/tags`, `/api/search` | CRUD・フォルダ/タグ整理・FTS5横断検索 |
| テンプレート | `/api/templates`, `/api/maps/{id}/save-as-template` | テンプレート一覧・保存・テンプレートから複製 |
| リアルタイム同期 | `/api/maps/{id}/state`, `/api/maps/{id}/sync`, `/api/maps/{id}/signal` | 状態ロード・適応型HTTP Delta同期・WebRTCシグナリング |
| リッチ要素＆履歴 | `/api/maps/{id}/attachments`, `/api/maps/{id}/comments`, `/api/maps/{id}/history`, `/api/maps/{id}/backlinks` | 添付・コメント・タイムマシン復元・バックリンク取得 |
| 共有＆Embed | `/api/maps/{id}/shares`, `/api/public/{token}`, `/api/embed/{token}` | リンク共有・Observer・Embed表示 |
| Monitor投影 | `/api/monitor/register`, `/api/monitor/pair`, `/api/monitor/{id}/control`, `/api/monitor/{id}/stream` | 6桁コード発行・ペアリング・投影制御・状態同期 |
| AIプロキシ＆管理 | `/api/ai/proxy`, `/api/admin/settings`, `/api/admin/backup` | サーバー共有Geminiプロキシ・設定・丸ごとZipバックアップ |

---

## 9. 開発ロードマップ（4フェーズ構成）

| フェーズ | マイルストーン | 実装範囲 |
|---|---|---|
| **Phase 1: MVP（爆速エディタ＋Zip即起動）** | Zip設置30秒で稼働し、直感的に描ける | Zero-Configセットアップ、認証、SQLite（WAL/FTS5）、ホーム画面＆フォルダ/タグ、HTML/SVG無限キャンバス（仮想化）、自動＆手動ハイブリッドレイアウト、キーボード全操作（IME完全保護）、コマンドパレット（`Cmd+K`）、アウトライン双方向同期、トラックパッド/マウス/モバイル基本操作、フローティングUI、アピアランス（ライト/ダーク・テーマ） |
| **Phase 2: リッチノード・知識ベース・出力＆印刷・PWA** | 単体ツール・個人ナレッジベースとして完成 | **インタラクティブ・チュートリアル**、テキスト詳細スタイル、Markdownノート、アイコン＆`:emoji:`、画像/ファイル添付、関連線・境界線、フローティングトピック、タスクチェックボックス＆進捗ロールアップ、マップ間Wikiリンク＆バックリンク、カスタムテンプレート、横断検索、全エクスポート（`.matelier.zip`/PNG/SVG/PDF/MD/Mermaid）＆印刷エンジン（自動フィット/ポスター分割/議事録印刷）、FreeMind/XMind読込、PWA＆オフライン保存 |
| **Phase 3: リアルタイム共同編集・ワークショップ・Monitor/Observer** | チーム協業＆大画面投影の圧倒的差別化 | Yjs CRDT統合、個人別Undo/Redo、適応型HTTP Delta Sync、ライブカーソル、WebRTC P2Pブースト、リンク共有＆5段階権限、外部サイトEmbed（`<iframe>`）、ノードコメント、ディープフォーカス＆同期ブレストタイマー、ライブ投票（ドットボーティング）、**Monitorモード（6桁コード投影）**、**Observerモード** |
| **Phase 4: プレゼン・履歴・AI連携＆OSS正式公開** | MindAtelier v1.0 正式リリース | プレゼンテーションモード（クイック＆カスタム）、バージョン履歴タイムマシン再生＆復元、**Google AI Studio（BYOK）全5種AI機能**、管理画面バックアップ＆セキュリティ監査、AGPL-3.0整備＆GitHub ActionsリリースZip自動ビルド、公式ドキュメント |

---

## 10. OSSリリース品質・セキュリティチェックリスト
- [ ] `data/` および `data/uploads/` への直接HTTPアクセス完全遮断（Apache `.htaccess` ＋ Nginx公式設定ガイド）
- [ ] 添付ファイルのMIME検証・拡張子ホワイトリスト・SVGサニタイズ・`uploads/`内PHP実行無効化
- [ ] セッションCookie（`HttpOnly`, `SameSite=Lax`, HTTPS時`Secure`）、CSRF検証、ログイン/ペアリングコードのブルートフォース対策レート制限
- [ ] `<iframe>` 埋め込み時の `frame-ancestors` 制御およびXSSサニタイズ（Markdown描画時のDOMPurify適用）
- [ ] GitHub Actions によるワンクリック配布Zip（`mindatelier-vX.Y.Z.zip`）自動生成＋PHP 8.1/8.2/8.3テスト＋フロントエンドビルド検証

---

## Next Steps（実装フェーズへ）

仕様書 v1.0（確定版）が完成しました。よろしければ次のステップとして、ローカル開発ディレクトリ（`/Users/ryuto/.gemini/antigravity/scratch/mindatelier`）を作成し、**Phase 1（MVP）の詳細実装計画とプロジェクト構築** へ進みます。準備ができたらお知らせください！
