# YouTube は配信中のページだけ

YouTube のページの判定を触るときに読む。

## YouTube は配信中のページだけ

**YouTube の配信だけを対象にし、通常の動画・ショートには反応しない。**「配信」は**今配信中**(`isLive`)とした。
アーカイブ(配信が終わったもの。`isLiveContent` は true だが `isLive` は false)も対象外。

### 配信かどうかの読み方

URL(`/watch?v=…`)もタブのタイトルも、通常の動画と配信で区別がつかない。ページの要素の属性も当てにならない
(`ytd-watch-flexy` の `live-chat-present-and-expanded` はチャット欄の開閉で変わる。ライブバッジは表示の都合で出たり消えたり)。
**プレイヤー `#movie_player` の `getVideoData()`** が `{ video_id, isLive, title }` を返すので、これを使う(実機で確認)。

- `getVideoData()` はページの JS のメソッドなので **MAIN world**(`content_scripts` の `"world": "MAIN"`)でしか呼べない。
  MAIN world からは `chrome.runtime` を呼べないので、ISOLATED world の `yt-bridge.js` が `CustomEvent` を受けて background へ `page-report` メッセージで送る(core が `reports` に置いて判定し直す)。
  `detail` は world をまたぐとオブジェクトが渡らないことがあるので JSON 文字列にしている
- 報告のきっかけ: `yt-navigate-finish` / `yt-page-data-updated` / 初回読み込み。プレイヤーの中身は遷移の完了より遅れて
  入れ替わるので、そのあと 10 秒だけ 0.5 秒おきに見て、内容が変わったら報告する
- **前の動画の情報が残る対策**: `/watch?v=ID` と `/live/ID` はプレイヤーの `video_id` がその ID になるまで報告しない。
  `/@channel/live` は URL に ID が無いので、遷移(`yt-navigate-start`)から 3 秒は前と同じ動画のままなら報告しない。
  判定でも `reportMatches` で、報告の URL(と `/watch` なら動画 ID)が今のタブと合うかを確かめる
- タイトルもプレイヤーのものを使う(末尾の ` - YouTube` や通知件数が付かない)。タブのタイトルは使わない。
  遷移の仕方によって URL とタイトルのどちらが先に変わるかが入れ替わり(通常は URL が先、ブラウザの「戻る」ではタイトルが先)、
  前のページのタイトルで判定してしまうため

### 判定(`yt-rules.js` の `resolveYouTube`。flavor の `resolve` として core から呼ばれる)

- YouTube 以外: `undefined` を返し、core が URL パターンだけで決める
- YouTube で `isYouTubeVideoPage` でないページ(トップ・検索・チャンネルの動画一覧・**ショート**など): 対象外(`notLive`)。
  **ショートは別のプレイヤーで再生され、`#movie_player` には前に見ていた配信の情報(`isLive: true`)が残っている**
  (E2E で確認)。報告だけを信じると誤って当てるので、URL の時点で外している
- YouTube の配信があり得るページ(`/watch`、`/live/ID`、`/@…/live` など): 今のページの報告が届くまで `pending`(何も決めない)。
  届いて `isLive` でなければ対象外(`notLive`)。配信なら URL パターンとタイトルのキーワードの両方の候補から選ぶ
- `pending` の間に `applied` を消さないのは、縦型配信から縦型配信へ移ったときに一度「当たらない」扱いになり、
  手で調整したウィンドウを当て直してしまうから。`notLive` では消す(次に配信へ来たらまた当てる)
