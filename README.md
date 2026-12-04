# 単語帳アプリ

wordholic から書き出したCSVを元に、音声付きで連続再生できる単語帳PWA。
画面オフ・バックグラウンドでも再生でき、ロック画面に操作ボタンが出る。

## 教材を追加する

1. wordholic でCSVを書き出してこのフォルダに置く（例: `grammar.csv`）
2. 音声生成＆教材化:
   ```
   python3 build.py grammar.csv grammar "文法集"
   ```
   引数: `<CSVファイル> <ID(英数字)> <表示タイトル>`
3. 変更をコミットして GitHub に push（GitHub Pages が自動更新）

## アプリの機能

- フォルダ（教材）を開くと「単語帳／音声／一覧」のタブに分かれる
- 音声タブ：先に読む言語、日本語◯回・英語◯回、間隔、ループを設定（設定は端末に保存）
- フォルダ名・カードの文は ✏️ で編集できる（その端末にだけ保存。文を変えた面は端末の読み上げ声で再生）
- ホームの「編集内容を書き出す」で JSON を送れば、Mac 側で CSV に反映して `build.py` で音声を作り直せる
- 言語は CSV の指定が空・食い違いのとき文字から自動判定（build.py / app.js とも）

## 音声

macOS の `say` で生成（英語=Samantha / 日本語=Kyoko）。
声を変えたい場合は `build.py` の `VOICE` を編集。

## 構成

```
index.html              アプリ本体
app.js / *.webmanifest  ロジック・PWA設定
sw.js                   オフライン用
build.py                CSV→教材変換スクリプト
decks/index.json        教材一覧
decks/<id>/deck.json    カードデータ
decks/<id>/audio/*.m4a  音声
```
