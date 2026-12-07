#!/usr/bin/env python3
"""CSV(wordholic書き出し)を単語帳教材に変換する。
使い方:
    python3 build.py atsueigo.csv atsueigo "Atsueigo フレーズ集"
    言い直し形式のCSV（列: Japanese,Said,Natural,Point）は自動で「言い直し」モードになる。
    python3 build.py rarejob/2026-12-03.csv rarejob-20261203 "2026/12/3" レアジョブ/言い直し
    （4つ目を付けるとそのフォルダの中に入る。/ で区切ると フォルダ>フォルダ）
"""
import csv, json, os, re, sys, subprocess, hashlib

JP = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]")


def detect_lang(text, given):
    """CSVの言語指定が空/中身と食い違うときは文字から判定する。"""
    is_ja = bool(JP.search(text))
    if given and given.startswith("ja") == is_ja:
        return given
    return "ja-JP" if is_ja else "en-US"

ROOT = os.path.dirname(os.path.abspath(__file__))
DECKS_DIR = os.path.join(ROOT, "decks")

# 言語コード -> 音声
VOICE = {
    "en-US": "Samantha",
    "en-GB": "Daniel",
    "en":    "Samantha",
    "ja-JP": "Kyoko",
    "ja":    "Kyoko",
}
DEFAULT_VOICE = "Samantha"


def make_audio(text, lang, out_path):
    """textを音声化してm4aで保存。既に同内容があれば再生成しない。
    sayが稀にハングするためタイムアウト+リトライで対応。"""
    if not text.strip():
        return None
    voice = VOICE.get(lang, DEFAULT_VOICE)
    if os.path.exists(out_path):
        return os.path.relpath(out_path, ROOT)
    aiff = out_path + ".aiff"
    for attempt in range(4):
        if os.path.exists(aiff):
            os.remove(aiff)
        try:
            subprocess.run(["say", "-v", voice, "-o", aiff, text],
                           check=True, timeout=20,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(["afconvert", aiff, out_path, "-f", "m4af", "-d", "aac"],
                           check=True, timeout=20)
            os.remove(aiff)
            return os.path.relpath(out_path, ROOT)
        except subprocess.TimeoutExpired:
            subprocess.run(["pkill", "say"], stderr=subprocess.DEVNULL)
            print(f"    (retry {attempt+1}: {text[:20]})", flush=True)
            continue
    raise RuntimeError(f"音声生成に失敗: {text[:30]}")


def build(csv_path, deck_id, title, group=None):
    deck_dir = os.path.join(DECKS_DIR, deck_id)
    audio_dir = os.path.join(deck_dir, "audio")
    os.makedirs(audio_dir, exist_ok=True)

    cards = []
    redo = False
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        redo = "Natural" in (reader.fieldnames or [])
        for i, row in enumerate(reader, 1):
            if redo:
                # 言い直し形式: Japanese(言いたかったこと) / Said(実際に言った文) / Natural(自然な英文) / Point
                front = (row.get("Japanese") or "").strip()
                back = (row.get("Natural") or "").strip()
                comment = (row.get("Point") or "").strip()
                said = (row.get("Said") or "").strip()
            else:
                front = (row.get("FrontText") or "").strip()
                back = (row.get("BackText") or "").strip()
                comment = (row.get("Comment") or "").strip()
            flang = detect_lang(front, (row.get("FrontTextLanguage") or "").strip())
            blang = detect_lang(back, (row.get("BackTextLanguage") or "").strip())
            cid = f"{i:03d}"
            fa = make_audio(front, flang, os.path.join(audio_dir, f"{cid}_f.m4a"))
            ba = make_audio(back, blang, os.path.join(audio_dir, f"{cid}_b.m4a"))
            c = {
                "id": cid, "front": front, "back": back, "comment": comment,
                "frontLang": flang, "backLang": blang,
                "frontAudio": fa, "backAudio": ba,
            }
            if redo:
                c["said"] = said
            cards.append(c)
            print(f"  {cid}: {front[:30]}", flush=True)

    deck = {"id": deck_id, "title": title, "count": len(cards), "cards": cards}
    # 両面とも英語の教材（英語↔英語）
    ee = not redo and all(not c["frontLang"].startswith("ja") and not c["backLang"].startswith("ja") for c in cards)
    if ee:
        deck["mode"] = "ee"
    if redo:
        deck["mode"] = "redo"
    if group:
        deck["group"] = group
    with open(os.path.join(deck_dir, "deck.json"), "w", encoding="utf-8") as f:
        json.dump(deck, f, ensure_ascii=False, indent=1)

    # decks/index.json を更新
    index_path = os.path.join(DECKS_DIR, "index.json")
    index = []
    if os.path.exists(index_path):
        with open(index_path, encoding="utf-8") as f:
            index = json.load(f)
    index = [d for d in index if d["id"] != deck_id]
    entry = {"id": deck_id, "title": title, "count": len(cards)}
    if group:
        entry["group"] = group
    index.append(entry)
    index.sort(key=lambda d: d["id"])
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)

    print(f"\n完成: {title} ({len(cards)}語) -> decks/{deck_id}/")


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        print("使い方: python3 build.py <csv> <deck_id> <タイトル> [フォルダ名]")
        sys.exit(1)
    build(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) == 5 else None)
