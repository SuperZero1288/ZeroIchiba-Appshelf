# ZeroIchiba-Appshelf

ぜろくんが作ったアプリのカタログです。公開先は <https://superzero1288.github.io/ZeroIchiba-Appshelf/> です。

ここでは配布をしません。ダウンロードやくわしい説明は、アプリごとのリポジトリの GitHub Pages に置き、Appshelf からはそこへ案内します。

ページは `docs/` にまとめています。`docs/` の外は公開されません。

| 場所 | 中身 |
|---|---|
| `docs/index.html`・`docs/shelf.css`・`docs/shelf.js` | 店先とアプリごとのページ（見た目と動き） |
| `docs/apps.js` | F Launcher・DroidHub の画面の見本の動き |
| `docs/flauncher.css`・`docs/droidhub.css` | F Launcher・DroidHub の画面の見本の見た目 |
| `docs/soniva.css`・`docs/mversexr.css` | Soniva・MverseXR の画面の見本の見た目（動きは `shelf.js`） |
| `docs/icons/` | Appshelf のタブのアイコン（`appshelf.svg`。古いブラウザ用の `.ico` と、ホーム画面に追加したとき用の `-touch.png`）と、F Launcher・Soniva・MverseXR のアイコン |
| `docs/404.html` | `/ZeroIchiba-Appshelf/` の中にないページを開いたときの表示（本体の 404 と同じ） |
| `docs/tests/` | 自動テスト（Playwright） |

前の `/apps/` を開いた人は、本体のリポジトリにある転送ページからここへ移ります。

## 公開のしくみ

- Settings → Pages で `main` の `/docs` を選んでいます。`main` に入れると、GitHub Pages が `https://superzero1288.github.io/ZeroIchiba-Appshelf/` に公開します。リポジトリの名前がそのままアドレスになるので、名前は変えないでください。
- Appshelf は自分の CSS と JS だけで動きます。本体からは、図形（`/site/shapes.css`）だけを読み込みます。404 のページは、本体の共通デザイン（`/site/`）を使います。どちらも、本体の [superzero1288.github.io](https://github.com/SuperZero1288/superzero1288.github.io) にあるものをそのまま読み込みます。
- 本体で `/site/` のファイルを変えて `?v=` の番号を上げたときは、`docs/index.html` と `docs/404.html` の番号も同じにします。
- CSS や JS を変えたときは、読み込んでいるページの `?v=` の番号を上げます。

## 手元での確認とテスト

`docs/` の中で実行します。`npm run site` が、本体のサイトを `.site/` に取ってきて、その中の `/ZeroIchiba-Appshelf/` を `docs/` につなぎます。

```sh
cd docs
npm ci
npx playwright install chromium
npm run site
python3 -m http.server 8000 --directory .site   # http://127.0.0.1:8000/ZeroIchiba-Appshelf/
```

テストは `npm test`（本体の最新版を取り直してから実行します）。`docs/` を変えたとき・PR・毎週月曜の朝に、GitHub Actions でも同じテストが動きます。

## Appshelf（`/ZeroIchiba-Appshelf/`）

アプリストアの見た目です。店先（カードの扇と一覧）と、アプリごとのページが `docs/index.html` の1枚に入っていて、アドレスの `#`（例：`#droidhub`）で切り替わります。ブラウザの「戻る」やブックマークもそのまま使えます。

- 店先：4枚のアプリのカードが扇のように並びます。広い画面では4枚とも見えて、カーソルを乗せたカードが持ち上がり、となりが場所をゆずります。開いたときは、カードがそれぞれの場所で左から順に浮き上がります（重ねた束から広げると、読み込みが重いときに乱れて見えるため）。760px より狭い画面では、指で1枚ずつ送ります（下に `01/04` と前後のボタン）。その下の「すべてのアプリ」は、すべて・Android・Windows で絞りこめます。
- アプリを開くと、上から波が通り、ページ全体がそのアプリの色に置きかわります。閉じるときは下から上へ波が戻ります。押したカードは見本の面へ、アイコンと名前は見出しへつながって動きます（View Transitions）。閉じると、店先の同じ場所と、押したカードや行へ戻ります。Esc でも閉じます。
- 色はアプリごとに `shelf.css` の `[data-tone]` にまとめています。カード・一覧・アプリのページで同じ色を使います。
- 見本：アプリのスクリーンショットと同じ色・並びで作った、画面の見本です。どれも文字は使わず、文字の場所は横線にしています。Soniva は曲が終わると次の曲に進んで色が変わり、左のスマホはホームと検索を行き来します。MverseXR はヘッドセット・ランタイム・VR アプリの順に動き出します。1つの見本を、カードとアプリのページのあいだで移して使います。止めるボタンは、すべての見本に効きます。
- 店先はダークで始まり、右上のボタンでライト（うすい灰色の地に白いカード）にできます。選んだ明るさは、その端末に保存されます。アプリのページは、いつもそのアプリの色です。
- 「動きを減らす」設定のときは、波や扇の動きをやめてすぐに切り替え、見本は止めた状態から始まります。

アプリを足す・直すとき（`docs/index.html`）：

1. 扇のカード（`.fan` の `li`）、一覧の行（`.all .rows` の `li`）、アプリのページ（`<article class="app">`）、ほかのアプリの「ほかのアプリ」の行を足します。`id`・`href="#…"`・`data-tone` は同じ名前にします。
2. `shelf.css` に、その名前の `[data-tone]` の色を足します。扇の枚数が変わったら `--n` と `/04` も直します。
3. アプリのリポジトリに配布ページができたら、「配布ページは準備中」のボタン（`<button class="pill pill-main" type="button" disabled>`）を、そのページへのリンク（`<a class="pill pill-main" href="…">配布ページを見る</a>`）にし、バージョンを書きかえます。アドレスは、リポジトリ名と大文字・小文字までそろえます。今つながっているのは F Launcher（`/F-Launcher/`、[F-Launcher](https://github.com/SuperZero1288/F-Launcher) のリポジトリ）です。

**アプリのアイコン**（`docs/icons/`）は、F Launcher と Soniva はアプリの本物です。`f-launcher.png` は F-Launcher リポジトリの `docs/images/launcher.png` のコピー、`soniva.svg` は Soniva リポジトリの `ic_launcher_bg.xml`・`ic_launcher_fg.xml` を、画面に見える範囲（中央の 72）で SVG にしたものです。アプリの方で変えたら、ここも入れかえます。MverseXR はスクリーンショットから描き直したものなので、元の画像があれば差しかえます。

Soniva にはまだ配布ページがないので、ボタンは GitHub の Releases へつないでいます。配布ページができたら「配布ページを見る」に変えます。Soniva の説明は「YouTube Music の外部クライアント」だけにしてあり、あとで書き直します。

## F Launcher の見本

- 色と形は、F Launcher と同じ Material 3 Expressive（M3E）のルールでそろえています（`flauncher.css`）。色は F Launcher の画面（設定・はじめの設定）から取り、足りない色は Google の Material Color Utilities で、近い色（`#5874c4`）から作ったダークテーマ（SchemeNeutral）です。名前は Material 3 のトークン（`--md-sys-color-*`）のとおりです。
- ホーム画面の見本は、F Launcher のスクリーンショットに合わせています。文字は使わず、時計や日付などの文字の場所は横線で表しています。
- セカンドスペース（上半分）とアイコンの場所（下半分）は、どちらも F Launcher と同じ横4・縦3の正方形のマスで組んでいます。1x1・2x2・3x3 のように縦横が同じものは正方形になります。
- ホーム画面の見本は、壁紙・テーマ・テンプレート・アイコンの配置が、それぞれ別々の間隔で自動でランダムに切り替わります（切り替えの動きは短め）。
  - 壁紙（5種類：ぷっくり・夕暮れ・ミント・モノクロ・朝焼け）：図形が M3E の形を変えながら次の壁紙になります。明るい壁紙では、ステータスバーの記号が暗くなります。
  - テーマ（マテリアル・ブラー・Liquid Glass）：タイルと一緒にアイコンも変わります（マテリアルは丸、ブラーは丸みの強い四角、Liquid Glass は角の丸い四角）。変わるときはアイコンが順に小さく弾みます。
  - テンプレート（デッキ・空白・時計・ストライプと検索・枕元・3段時計とアプリ・放射時計・ドット時計とアプリ）：編集画面のように、ガラスの枠とマスの点が出てから入れかわります。はじめはデッキです。
  - アイコンの並び：下半分のアイコンとウィジェット（1x1・2x1・2x2）は、すき間なくランダムに並びかわり、ドックのアイコンも順番が入れかわります。上半分と下半分・ドックは別々の場所なので、入れかわるときも、それぞれの場所の中だけで動きます（FLIP）。

## DroidHub の見本

- 色は、Google の Material Color Utilities で、DroidHub の画面に合う元の色（`#00876f`）から作ったダークテーマ（TonalSpot）です。ボタンやタイトルのミント色（`#5bdbae`）だけは、DroidHub の画面から取った少し鮮やかな色です。`droidhub.css` の `--dh-*` にまとめています。
- ダウンロード → 検証 → インストールの進行（M3E の波の形のプログレスバー）、エミュレーターの起動と右の画面のパネル（端末の画面が映る）、メニュー（ドロワーとレール）の開閉が、それぞれ自動で切り替わります。
