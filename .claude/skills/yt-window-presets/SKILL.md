---
name: yt-window-presets
description: YouTube Window Presets(登録した URL を開いたらウィンドウの位置とサイズを自動で合わせる Chrome 拡張)を改修・デバッグするときに使う。適用のタイミングの設計、URL パターンの仕様、YouTube の配信判定(プレイヤーから読む)、E2E で踏んだ落とし穴を記録している。
---

# YouTube Window Presets 開発メモ

## 読み方

この SKILL.md には、どの作業でも要ることだけを書いている。詳しいことは `references/` に分けてあるので、**触る場所に合うファイルだけを読む**。

| 読むとき | 読むファイル |
|---|---|
| YouTube のページの判定を触るときに読む | `references/youtube.md` |
| 動作を確かめるときに読む | `references/testing.md` |

`references/` に書き足すときも、コードを読めばわかる値(色・大きさ・並び)は書かず、理由・ハマりどころ・採らなかった案を書く。SKILL.md は 20KB を超えないようにする。

## 名前と色

YouTube の配信に特化しているので、表示名は `YouTube Window Presets`、リポジトリは `yt-window-presets`。
色は YouTube Live Helper に合わせた赤系: アイコンの線 `#E0234C`、ポップアップ・設定画面の `--accent` はライト `#e0234c` / ダーク `#ff3d6b`。

エクスポートの形式名は `format: "yt-window-presets"`。ほかの形式名のファイルは読み込まない(`window-presets` の形式との互換は持たない)。

## コードにコメントを書かない

JS・CSS・HTML・テストにコメントは書かない。設計の理由やハマりどころは
コードに書かず、このスキルに書く。改修でもコメントを足さない。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `background.js` | service worker。タブの遷移・切り替えを見て、当たったらウィンドウの位置とサイズを変える |
| `yt-main.js` | YouTube のページの MAIN world。プレイヤーから「配信中か・タイトル」を読み、CustomEvent で `yt-bridge.js` へ |
| `yt-bridge.js` | ISOLATED world。`yt-main.js` の報告を `chrome.runtime.sendMessage` で background へ渡す。適用したときの通知も出す |
| `rules.js` | 設定のデフォルト、URL パターンの判定、表示用の整形。chrome API に依存しない(Node から単体テストする) |
| `popup.*` | 今のウィンドウの登録、今のタブの URL の紐づけ、適用・上書き。見出しは小さいグレーの名前 + バージョン、右上に ON/OFF と設定画面への歯車(Bookmark Set Opener と同じ配置) |
| `options.*` | 名前・位置とサイズ・URL・キーワードの編集と削除、カードのドラッグでの並べ替え(= 優先度)。説明文は置かない。削除はゴミ箱アイコンの枠付きボタンで、ホバーで赤く塗る(Bookmark Set Opener と同じ)。`popup.css` を `@import` しているので、ポップアップ専用の見出しは `.bar` / `.gear-btn` と名前を分けている。`options.css` は `popup.css` を `@import` している |
| `export-file.js` | エクスポート先(選んだフォルダ + ファイル名)への上書き。Bookmark Set Opener と同じもの(ファイル名の初期値だけ `yt-window-presets-<ブラウザ>.json`) |
| `icons/icon.svg` | アイコンの原本(タイトルバー付きの窓に斜めの矢印。横型への振り分けにも使うので、縦長専用に見える図案にはしない)。PNG はここから `rsvg-convert` で書き出す |

## ストレージ

- `chrome.storage.sync`: `enabled`(既定 true)、`notify`(適用したときの通知。既定 true)、`presets: [{ id, name, left, top, width, height, urls: [], keywords: [], isDefault?, portrait? }]`。**配列の順が優先度**(先頭ほど優先)。`isDefault` は多くても1つ
- `chrome.storage.session`: `applied: { [windowId]: presetId }` — ウィンドウごとに最後に当てたプリセット
- `chrome.storage.session`: `ytReports: { [tabId]: { url, videoId, isLive, title, orientation } }` — YouTube のページからの最新の報告。ポップアップも読む

## 中心にある設計判断

### 「設定(位置とサイズ)」に URL をぶら下げる

縦型配信・横長など**見せ方ごとに1つの位置とサイズ**があり、そこにチャンネルを足していく使い方なので、
URL ごとに位置とサイズを持たせず、プリセット1つに URL を複数紐づける形にした。登録は数値を打たせず、
今のウィンドウから `chrome.windows.getCurrent()` で読み取る。

### 当てるのは「当たるページに来たとき」の1回だけ

対象はアクティブなタブ(`tab.active`)。`tabs.onUpdated`(`changeInfo.url`)と `tabs.onActivated` で判定する。
YouTube はページを読み込み直さずに遷移する(pushState)が、`changeInfo.url` は来る。YouTube ではさらに、ページ内の
`yt-main.js` からの報告(`yt-report` メッセージ)を受けたときにも判定する(youtube.md の「YouTube は配信中のページだけ」の節)。

毎回当てると、適用後に手で調整したウィンドウが同じサイト内の遷移のたびに戻されて邪魔になる。そこでウィンドウごとに
`applied` を持ち、**同じプリセットなら当て直さない**。当たらないページがアクティブになったら `applied` を消すので、
他のページを挟んで戻ってくれば、また当たる。ウィンドウを閉じたら消す。

元のサイズへ戻す機能は付けていない(要望になかった)。付けるなら、当てる直前の位置とサイズを `applied` と一緒に持つ。

### イベントは1本の列で処理する

`/other` → `/target` のように遷移が続くと、「当たらない」判定の `applied` 消去と、「当たる」判定の読み取りが
並行すると入れ違い、再適用されなくなる。そのため `enqueue()` で直列化している。
ポップアップの「適用」メッセージも同じ列に並べる。

### 最大化・フルスクリーンは先に normal に戻す

その状態のまま `left/top/width/height` は指定できない。`state: "normal"` にしてから、state が normal になるまで
最大 2 秒待ち、フルスクリーンからだった場合は macOS のアニメーションのぶん 400ms 足してから位置とサイズを当てる。

### 「適用」はポップアップでなく background で行う

ウィンドウが動くとポップアップは閉じるので、処理はメッセージで background に渡す。

### 権限は `tabs` と `storage`、YouTube への content script

`webNavigation` にすると `host_permissions` が要る。`tabs` があれば `tab.url` と `changeInfo.url` を読める。
`chrome.windows` に権限は要らない。YouTube の配信判定のため `www.youtube.com` に content script を入れている(次の節)。

## URL パターンの仕様(`rules.js`)

- 前方一致。ただしパターンの続きが `/` `?` `#` か末尾のときだけ当たる(`…/live` が `…/livestream` に当たらないように)。
  パターンが `/ ? # & = *` で終わるなら、続きは何でもよい
- `*` は任意の文字列。`*` だけ(全ページ)は受け付けない
- スキームを省くと `https?://` を補う。大文字小文字は区別しない
- 複数のプリセットに当たったときの選び方は「優先度(並び順)」の節
- ポップアップの紐づけ欄の初期値(`suggestPattern`)はハッシュを落とし、`?si=` のような付け足しのクエリも落とす。
  ただし `/watch` など、クエリが本体のパスでは残す

YouTube の `https://www.youtube.com/@<channel>/live` は、配信ページを開いたあとも URL がそのまま残る。
ただし、チャンネルページから配信のサムネイルを押して入ると `/watch?v=…` になるので、`/live` のパターンには当たらない。
これはタイトルのキーワード(次の節)や縦長の配信のトグルで拾う。

## タイトルのキーワード(`keywords`)

縦型配信を拾うためのもの(縦型配信のタイトルには `#縦型配信` などが入る)。プリセットごとに `keywords: []` を持つ
(項目が無いプリセットもあり得るので、常に `p.keywords || []` で読む)。

- YouTube の配信のタイトルでだけ見る(全ページのタブのタイトルで見ると「縦型」で検索した Google の結果などにも当たる)
- 部分一致。`foldText`(NFKC + 小文字)で全角半角・大文字小文字をそろえる。正規表現は入れていない
- キーワードの行頭 `#` はコメント扱いにしない(URL パターンとは逆)

## 縦長の配信(`portrait`)

タイトルに「縦型」が無い縦型配信を拾うためのもの。
カードの「縦長の配信」トグル。設定ごとにしたのは、キーワードと同じ「候補の1つ」として並び順の仕組みに乗せるため。

- 向きは `#movie_player video` の `videoWidth` / `videoHeight`(`videoHeight > videoWidth` で `portrait`)。
  実機で 480×854 → 1080×1920 → 720×1280 と画質で変わるが、比率は変わらない
- `yt-main.js` の報告の `orientation`: `portrait` / `landscape` / `null`(まだ分からない)/ `unknown`(バースト 10 秒が終わっても分からない)。
  広告中(`#movie_player.ad-showing`)と解像度 0 の間は `null`。`<video>` の `loadedmetadata` / `resize` / `playing` を
  capture で拾って報告し直すので、広告が終わったあとやバーストの後でも向きが入る
- `resolve`: 向きが `null`(項目が無い報告も同じ)の間は、`portrait` の設定が URL・タイトルで当たった候補より上にある
  (または候補が無い)ときだけ `pending`。デフォルトを先に当ててから縦に当て直すのを防ぐ。`unknown` は縦長でない扱い
- 16:9 の中に縦の映像を置いた配信(ピラーボックス)は横長になる。キーワードで拾う
- E2E: 縦長の設定(`portrait`)と横型のデフォルトで、`4IzRFBsUsrY`(縦)→ `/@LofiGirl/live`(横)→ 縦、と移り、
  それぞれ 640×1000 / 1200×700 になり途中で逆を挟まないことを確認。広告が流れる経路は再現できず未確認

## 優先度(並び順)

想定している使い方: **縦型配信は設定1、残りの配信は設定2 に振り分ける。**
設定1 = キーワード `#縦型配信`(+ 縦型のチャンネルの `/live`)、設定2 = 「デフォルトを有効」(URL もキーワードも無し)。

- URL で当たった候補(`urlCandidates`)と、YouTube の配信のタイトルで当たった候補(`titleCandidates`)のうち、
  **`presets` 配列で前にある(= 設定画面で上にある)方**を `pick` で選ぶ。同じ設定に URL とタイトルの両方で当たったら表示は URL
- 優先度は**カードのドラッグによる並び順**だけで決まる。長いパターンを優先する規則は無い
  (チャンネル単位の URL を広い URL に勝たせたいなら上に置く)。縦長の配信(`portrait`)の候補も同じ並び順で比べる
- 数値の `priority` を持つ設定(古い形式)があれば、`migratePriority` が優先度の高い順(同点は元の順)に並べて `priority` を消す。
  `onInstalled` / `onStartup` で一度だけ走る
- 新しく登録した設定は末尾(いちばん低い優先度)に入る

### デフォルト(`isDefault`)

大半の配信は横型なので、縦型以外は URL を書かずに横型へ切り替える。カードの「デフォルトを有効」トグル。

- **YouTube の配信中のページで、URL にもキーワードにも当たらなかったときだけ**使う(`resolve` の最後。`by: "default"`)。
  並び順より弱い(デフォルトの設定が上にあっても、下の設定に当たればそちらが勝つ)。YouTube 以外・通常の動画には使わない
- 1つだけ。設定画面でオンにすると、ほかの設定の `isDefault` を false にして描き直す
- 横型の設定に `www.youtube.com/watch` や `www.youtube.com/@*/live` を書いて下に置く必要はない(書いてあっても同じ結果になる)

### 並べ替えの UI(`options.js`)

- HTML5 の drag and drop。カードを常に `draggable` にすると入力欄の文字を選べなくなるので、
  **つまみ(`.grip`)を `pointerdown` した間だけ `draggable = true`** にする
- `dragover` でポインタより下にある最初のカード(中心線で判定)の前へ DOM を直接動かして行き先を見せ、
  `dragend` で DOM の並びを読んで保存する
- `storage.onChanged` の描き直し判定(`shape`)に id の並びが入っているので、別タブで並べ替えても反映される。
  自分の保存は先に `presets` を更新してあるので描き直さない(入力中の欄を壊さない)

## 適用したときの通知(YouTube)

設定を当てたら、配信画面の右上に `設定「<名前>」を適用しました` を 4 秒出し、0.3 秒で消す。
左上に小さく(10px・グレー)アプリ名 `YouTube Window Presets` を入れている。
見た目は yt-live-helper のお気に入りの配信へ移る前の通知(`fav-watch.js` の `ylh-fav-toast`)に合わせた
(黒・1px の文字の影・名前はピンク `#ff8fab`)。背景は文字を読みやすくするため、yt-live-helper(`.35`)より濃い `rgba(15,15,15,.75)` にしている。位置は右下でなく右上(`right:12px; top:52px`)。
上端から 8〜44px にはプレイヤーの「i」ボタン(`.ytp-cards-button`)があるので、重ならないよう `top:52px` にしている。

- background が `applyBounds` のあとに `chrome.tabs.sendMessage(tabId, { type: "applied-toast", name })` を送り、
  `yt-bridge.js`(ISOLATED world)が `#movie_player` の中に出す(全画面でも見える。プレイヤーが無ければ `position:fixed`)。
  自動の適用とポップアップの「適用」(そのウィンドウのアクティブなタブへ)の両方で出す
- content script は YouTube にしか入れていないので、YouTube 以外では送っても届かず何も出ない(`catch` で握りつぶす)
- ポップアップ下部の「適用したときに通知を出す」トグル(`notify`)でオフにできる。オフなら background が送らない。エクスポート・インポートにも入れている
- `pointer-events:none` なので、通知の上をクリックしてもプレイヤーに届く
- E2E: Lofi Girl の `/@LofiGirl/live`(24 時間配信)をデフォルトの設定で開き、プレイヤーの右上(右 12px・上 52px)に出て 4.6 秒後に消えること、
  ポップアップと同じ `apply` メッセージでも出ることを確かめた

## エクスポート・インポート

Bookmark Set Opener と同じ作りにした(設定画面の右上にボタン、その下にエクスポート先)。

- 形式は `rules.js` の `exportData` / `importData`: `{ format: "yt-window-presets", version: 1, enabled, notify, presets: [...] }`
- **インポートは置き換え**(Bookmark Set Opener は id で足し合わせる)。並び順が優先度なので、足し合わせると並びが崩れる。
  `importData` は形式名を確かめ、位置とサイズが数値でない設定があれば全体を拒否する。名前・URL・キーワードは
  設定画面と同じ正規化をかけ、幅と高さは下限に寄せ、重複した id は振り直し、`isDefault` は最初の1つだけ残す
- エクスポート先: `showDirectoryPicker` でフォルダを選び、そのハンドルとファイル名を IndexedDB(拡張機能のオリジン)に覚える。
  使えないブラウザ(Brave。テスト用の Brave Nightly も)ではダウンロードになる
- E2E: Brave ではダウンロードを CDP の `Browser.setDownloadBehavior` で受けて中身を確かめ、そのファイルをインポートして元に戻ることを確認した。
  フォルダを選ぶ経路は、`showDirectoryPicker` を書き込みを記録するだけの偽物に差し替えて確かめた。偽物のハンドルは
  IndexedDB に保存できない(関数を持つので複製できない)ので、テストでは `IDBObjectStore.prototype.put` で名前だけに置き換える
