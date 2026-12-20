---
name: yt-window-presets
description: YouTube Window Presets(登録した URL を開いたらウィンドウの位置とサイズを自動で合わせる Chrome 拡張の YouTube 配信向けの版)を改修・デバッグするときに使う。共通部分 core を submodule で取り込む構成と、YouTube の配信判定・キーワード・縦長・デフォルト・通知の仕様を記録している。
---

# YouTube Window Presets 開発メモ

## 読み方

この SKILL.md には、どの作業でも要ることだけを書いている。詳しいことは `references/` に分けてあるので、**触る場所に合うファイルだけを読む**。

| 読むとき | 読むファイル |
|---|---|
| YouTube のページの判定を触るときに読む | `references/youtube.md` |
| 動作を確かめるときに読む | `references/testing.md` |
| core(適用の処理・URL パターン・ポップアップ・設定画面・エクスポート)を触るとき | `window-presets/.claude/skills/window-presets/SKILL.md` と、その `references/flavor.md` |

`references/` に書き足すときも、コードを読めばわかる値(色・大きさ・並び)は書かず、理由・ハマりどころ・採らなかった案を書く。SKILL.md は 20KB を超えないようにする。

## core を submodule で取り込む構成

汎用の拡張 **Window Presets**(`huro3h/window-presets`、手元は `~/projects/window-presets`)が共通部分 `core/` を持ち、
このリポジトリはそれを **`window-presets/` に git submodule で取り込み**、YouTube の部品を `flavor.js` で差し込んでいる。

- 分けた理由: 仕事でも使える汎用版を、趣味の色が濃い YouTube 版と別の拡張にするため。依存はこのリポジトリ → window-presets の一方向で、
  **window-presets 側(コード・README・skill・コミットメッセージ)には YouTube 版の名前や中身を書かない**(clone した人に見えないように)。
  1つのリポジトリから2つを書き出す案は、汎用版を clone すると YouTube 版が見えるので採らなかった
- manifest の popup・options・service worker は `window-presets/core/…` を直接指す。core は拡張のルートの `/flavor.js` と `/theme.css` を絶対パスで読むので、
  このリポジトリの `flavor.js`(YouTube の判定と欄)と `theme.css`(赤)が使われる。submodule の中の `window-presets/manifest.json` などは使われない
- YouTube のために core を直すときは、core に YouTube を書かず、window-presets 側に汎用の差し込み口を足してから、ここの `flavor.js` で埋める
- clone は `git clone --recurse-submodules`。submodule が空だと拡張を読み込めない

### core を更新する手順

1. `~/projects/window-presets` で直してコミット・push する(そちらのテストと E2E も流す)
2. ここで `git submodule update --remote window-presets` → `node --test test/` と E2E(`references/testing.md`)
3. `git add window-presets` して、submodule の参照を進めたコミットを作る

展開して読み込んだ拡張の ID はフォルダのパスで決まり、`chrome.storage` の設定は ID ごとに残る。このフォルダの場所を変えると今の設定が引き継がれない。

## 名前と色

YouTube の配信に特化しているので、表示名は `YouTube Window Presets`、リポジトリは `yt-window-presets`。
色は YouTube Live Helper に合わせた赤系: アイコンの線 `#E0234C`、`theme.css` の `--accent` はライト `#e0234c` / ダーク `#ff3d6b`。

エクスポートの形式名は `format: "yt-window-presets"`。ほかの形式名のファイル(Window Presets の `window-presets` を含む)は読み込まない。

## コードにコメントを書かない

JS・CSS・HTML・テストにコメントは書かない。設計の理由やハマりどころは
コードに書かず、このスキルに書く。改修でもコメントを足さない。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `window-presets/`(submodule) | 共通部分。`core/` の background・popup・options・rules・export-file を使う |
| `flavor.js` | core への差し込み。名前・形式名・`notify` の既定値・判定(`resolveYouTube`)・設定画面のキーワード欄とトグル・ポップアップの通知トグル・適用後の通知の送信 |
| `yt-rules.js` | YouTube の判定(配信ページか・報告が今のページのものか・タイトルのキーワード・縦長・デフォルト)、古い `priority` の移行、設定ごとの項目のエクスポート・インポート。chrome API に依存しない(Node から単体テストする) |
| `yt-main.js` | YouTube のページの MAIN world。プレイヤーから「配信中か・タイトル・映像の向き」を読み、CustomEvent で `yt-bridge.js` へ |
| `yt-bridge.js` | ISOLATED world。`yt-main.js` の報告を `page-report` メッセージで background へ渡す。適用したときの通知も出す |
| `theme.css` | `--accent` の色 |
| `icons/icon.svg` | アイコンの原本(タイトルバー付きの窓に斜めの矢印。横型への振り分けにも使うので、縦長専用に見える図案にはしない)。PNG はここから `rsvg-convert` で書き出す |

## ストレージ

core の項目(`enabled`・`presets`・`applied`・`reports`)は core の skill を見る。YouTube 版で足しているもの:

- `chrome.storage.sync`: `notify`(適用したときの通知。既定 true)、設定ごとの `keywords: []`・`isDefault?`・`portrait?`。`isDefault` は多くても1つ
- `chrome.storage.session` の `reports[tabId]` には `yt-main.js` の報告 `{ url, videoId, isLive, title, orientation }` が入る

## タイトルのキーワード(`keywords`)

縦型配信を拾うためのもの(縦型配信のタイトルには `#縦型配信` などが入る)。
項目が無いプリセットもあり得るので、常に `p.keywords || []` で読む。

- YouTube の配信のタイトルでだけ見る(全ページのタブのタイトルで見ると「縦型」で検索した Google の結果などにも当たる)
- 部分一致。`foldText`(NFKC + 小文字)で全角半角・大文字小文字をそろえる。正規表現は入れていない
- キーワードの行頭 `#` はコメント扱いにしない(URL パターンとは逆)

YouTube の `https://www.youtube.com/@<channel>/live` は、配信ページを開いたあとも URL がそのまま残る。
ただし、チャンネルページから配信のサムネイルを押して入ると `/watch?v=…` になるので、`/live` のパターンには当たらない。
これはタイトルのキーワードや縦長の配信のトグルで拾う。

## 縦長の配信(`portrait`)

タイトルに「縦型」が無い縦型配信を拾うためのもの。
カードの「縦長の配信」トグル。設定ごとにしたのは、キーワードと同じ「候補の1つ」として並び順の仕組みに乗せるため。

- 向きは `#movie_player video` の `videoWidth` / `videoHeight`(`videoHeight > videoWidth` で `portrait`)。
  実機で 480×854 → 1080×1920 → 720×1280 と画質で変わるが、比率は変わらない
- `yt-main.js` の報告の `orientation`: `portrait` / `landscape` / `null`(まだ分からない)/ `unknown`(バースト 10 秒が終わっても分からない)。
  広告中(`#movie_player.ad-showing`)と解像度 0 の間は `null`。`<video>` の `loadedmetadata` / `resize` / `playing` を
  capture で拾って報告し直すので、広告が終わったあとやバーストの後でも向きが入る
- `resolveYouTube`: 向きが `null`(項目が無い報告も同じ)の間は、`portrait` の設定が URL・タイトルで当たった候補より上にある
  (または候補が無い)ときだけ `pending`。デフォルトを先に当ててから縦に当て直すのを防ぐ。`unknown` は縦長でない扱い
- 16:9 の中に縦の映像を置いた配信(ピラーボックス)は横長になる。キーワードで拾う
- E2E: 縦長の設定(`portrait`)と横型のデフォルトで、`4IzRFBsUsrY`(縦)→ `/@LofiGirl/live`(横)→ 縦、と移り、
  それぞれ 640×1000 / 1200×700 になり途中で逆を挟まないことを確認。広告が流れる経路は再現できず未確認

## 優先度(並び順)の使い方

想定している使い方: **縦型配信は設定1、残りの配信は設定2 に振り分ける。**
設定1 = キーワード `#縦型配信`(+ 縦型のチャンネルの `/live`)、設定2 = 「デフォルトを有効」(URL もキーワードも無し)。

- URL で当たった候補、YouTube の配信のタイトルで当たった候補、縦長の候補のうち、**並び順で上にある方**を core の `pick` で選ぶ
- 数値の `priority` を持つ設定(古い形式)があれば、`migratePriority` が優先度の高い順(同点は元の順)に並べて `priority` を消す。
  flavor の `migrate` として `onInstalled` / `onStartup` で走る

### デフォルト(`isDefault`)

大半の配信は横型なので、縦型以外は URL を書かずに横型へ切り替える。カードの「デフォルトを有効」トグル。

- **YouTube の配信中のページで、URL にもキーワードにも縦長にも当たらなかったときだけ**使う(`resolveYouTube` の最後。`by: "default"`)。
  並び順より弱い(デフォルトの設定が上にあっても、下の設定に当たればそちらが勝つ)。YouTube 以外・通常の動画には使わない
- 1つだけ。設定画面でオンにすると、ほかの設定の `isDefault` を false にして描き直す(`replaceAll`)。インポートでも最初の1つだけ残す
- 横型の設定に `www.youtube.com/watch` や `www.youtube.com/@*/live` を書いて下に置く必要はない(書いてあっても同じ結果になる)

## 適用したときの通知(YouTube)

設定を当てたら、配信画面の右上に `設定「<名前>」を適用しました` を 4 秒出し、0.3 秒で消す。
左上に小さく(10px・グレー)アプリ名 `YouTube Window Presets` を入れている。
見た目は yt-live-helper のお気に入りの配信へ移る前の通知(`fav-watch.js` の `ylh-fav-toast`)に合わせた
(黒・1px の文字の影・名前はピンク `#ff8fab`)。背景は文字を読みやすくするため、yt-live-helper(`.35`)より濃い `rgba(15,15,15,.75)` にしている。位置は右下でなく右上(`right:12px; top:52px`)。
上端から 8〜44px にはプレイヤーの「i」ボタン(`.ytp-cards-button`)があるので、重ならないよう `top:52px` にしている。

- core が当てたあとに flavor の `onApplied` を呼び、`notify` がオンなら `chrome.tabs.sendMessage(tabId, { type: "applied-toast", name })` を送る。
  `yt-bridge.js`(ISOLATED world)が `#movie_player` の中に出す(全画面でも見える。プレイヤーが無ければ `position:fixed`)。
  自動の適用とポップアップの「適用」(そのウィンドウのアクティブなタブへ)の両方で出る
- content script は YouTube にしか入れていないので、YouTube 以外では送っても届かず何も出ない(core が失敗を無視する)
- ポップアップ下部の「適用したときに通知を出す」トグル(`notify`。flavor の `popup` で足している)でオフにできる。エクスポート・インポートにも入れている
- `pointer-events:none` なので、通知の上をクリックしてもプレイヤーに届く

## エクスポート・インポート

仕組みは core の skill を見る。YouTube 版では設定の `notify` と、設定ごとの `keywords`・`isDefault`・`portrait` を足している(`yt-rules.js` の `exportPreset` / `importPreset`)。
