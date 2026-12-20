# テスト

動作を確かめるときに読む。

## テスト

```sh
node --test test/
```

`test/yt-rules.test.mjs` は YouTube の判定とエクスポート・インポートを、core の `resolve` / `exportData` / `importData` にこのリポジトリの `flavor.js` を渡して確かめる。
URL パターンなど core だけのテストは window-presets 側にある。

E2E は `browser-testing` skill の手順(Playwright + Brave Nightly をバックグラウンドで起動)で、スクラッチパッドに書いて回す。
ポップアップと設定画面は `chrome-extension://<id>/window-presets/core/popup.html` などを直接開く。
core の共通の項目(URL で当たる・同じ設定の中では当て直さない・当たらないページを挟むと当て直す)は window-presets の skill の testing.md と同じ。

YouTube 版で足して確かめる項目: `/@LofiGirl/live`(24 時間配信)をデフォルトの設定で開いて当たること・プレイヤーの右上に通知が出ること・
`reports` に報告が入ること / ポップアップに通知のトグルとキーワードの件数が出ること / 設定画面にキーワード欄と2つのトグルが出て、
デフォルトをオンにするとほかの設定のデフォルトが外れること / コンソールにエラーが出ないこと。

実際の YouTube で振り分けを確かめるときは、縦型配信の設定(キーワード `#縦型配信`)を上、横型の設定(`www.youtube.com/watch`・`www.youtube.com/@*/live`)を下に置き、
縦型配信 → 通常の動画(関連動画のリンクを `click()`)→ 24 時間配信している横型のチャンネルの `/@…/live`→ ショート(`/shorts` を開くと適当な1本へ飛ぶ)
→ 縦型配信、の順に移って、ウィンドウのサイズを 0.1 秒ごとに見る。縦型配信は縦、通常の動画とショートは何もしない(適用の記録だけ消える)、
横型の配信は横、になり、途中で逆の設定を挟まないこと。関連動画が配信のこともあるので、移動先が配信だったら「通常の動画」の確認はスキップする。
並べ替えは Playwright の `locator.dragTo()`(HTML5 のドラッグイベントが飛ぶ)で、つまみで上下に動かせること、
名前欄からドラッグしても並べ替わらないことを確かめる。

E2E のハマりどころは window-presets の skill の testing.md にある(起動後の外からの最大化、Brave の最小幅など)。
