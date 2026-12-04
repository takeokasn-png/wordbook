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
