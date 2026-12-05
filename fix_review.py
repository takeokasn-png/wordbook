#!/usr/bin/env python3
"""2026-12 内容チェック：イディオム・文法CSVの英文修正と、文法の単元追加。
実行すると idiom.csv / grammar.csv を書き換え、修正メモ.md を出力する。"""
import csv, os

ROOT = os.path.dirname(os.path.abspath(__file__))
HEAD = ["FrontText", "BackText", "Comment", "FrontTextLanguage", "BackTextLanguage"]

# id(行番号) -> {front/back/comment: 新しい値}
IDIOM = {
    "001": {"back": "Thank you for helping me.\nDon’t mention it.\nYou’re welcome.\nNo problem."},
    "005": {"back": "As I said, we have a meeting at 3 p.m. today."},
    "006": {"back": "I heard you had a rough day yesterday.\nIt wasn’t a big deal."},
    "007": {"back": "In Japan, they say that happiness comes to a house where a swallow builds a nest."},
    "008": {"back": "This seems like a good idea.\nBut it’s somehow unrealistic."},
    "009": {"back": "You seem tired lately.\nAre you sleeping properly?"},
    "010": {"back": "It looks like the manager is off today.\nApparently, he went to the hospital for a follow-up exam."},
    "011": {"back": "Apparently, he didn’t know anything about it."},
    "012": {"back": "It depends on the weather.\nIf it rains, I probably won’t go."},
    "013": {"back": "Are you going home by train or by bus?\nIt depends."},
    "014": {"back": "Whether this project succeeds or fails depends on you."},
    "015": {"back": "I want to be rich.\nIsn’t that up to you?"},
    "017": {"front": "このエアコン壊れてそうだ。\n全然冷えない。",
            "back": "This air conditioner seems to be broken.\nIt doesn’t cool the room at all."},
    "018": {"back": "My bike has already broken down.\nI just bought it two weeks ago."},
    "019": {"back": "All the machines are in working order."},
    "020": {"back": "Did you eat sweets again?\nI know, but I couldn’t help it."},
    "022": {"back": "Should I get coffee or tea?\nIf I were you, I would get coffee."},
    "023": {"back": "I wish I could live abroad like this.\nI hope you can find a job here."},
    "025": {"back": "I never expected to be able to eat such a delicious meal."},
    "026": {"back": "Are you Japanese, by any chance?"},
    "027": {"back": "Please don’t fool around in class."},
    "028": {"back": "He is always making fun of his little brother."},
    "030": {"back": "Why don’t you apply for a new job?"},
    "031": {"back": "Why don’t we go for lunch?"},
    "032": {"back": "Why didn’t you tell me to study harder when I was a kid?"},
    "033": {"back": "Before the meeting, you might want to read this document carefully."},
    "034": {"back": "If you want to be friends with him, you might as well go out to eat with him.",
            "comment": "※ might as well ＝「（他に良い手もないし）〜した方がいい」。軽い提案のニュアンス。"},
    "035": {"back": "Should we get this meat?\nMight as well."},
    "036": {"front": "私はスーパーに向かっています。", "back": "I’m heading to the supermarket."},
    "038": {"back": "Don’t you get tired of watching the same movie ten times?"},
    "042": {"front": "お腹空いてる？\nお腹空いてないの？\n（どちらでも）空いてる → Yes／空いてない → No",
            "back": "Are you hungry?\nAren’t you hungry?\nYes, I’m hungry.\nNo, I’m not hungry.",
            "comment": "※ 英語は質問の形に関係なく、空いていれば Yes、空いていなければ No。"},
    "045": {"back": "Guess what? I heard Ohtani is getting married."},
    "046": {"back": "Please chase the dog away."},
    "049": {"back": "Social media plays a role in spreading news.",
            "comment": "※ play a role in ～ ＝ ～において役割を果たす／～に一役買う"},
    "053": {"back": "Young people are likely to use AI tools.",
            "comment": "※ be likely to ～ ＝ ～する可能性が高い"},
    "058": {"back": "Companies need to deal with complaints quickly."},
    "059": {"back": "The company addressed the issue immediately.",
            "comment": "※ address ＝ 〜に対処する・〜を取り上げる（問題を扱って解決しようとする）\n※ combat ＝ 〜と戦う・撲滅しようとする（積極的に食い止める）"},
    "070": {"back": "City life is more stressful compared to life in the countryside."},
    "073": {"back": "Sales dropped. As a result, workers were laid off."},
    "076": {"back": "Cars are fast but bad for the environment. On the other hand, trains are fast and eco-friendly."},
    "080": {"front": "汚染は気候変動の一因だ。"},
    "097": {"back": "She is more likely to succeed than he is."},
    "098": {"back": "The jacket just gets in the way."},
    "102": {"back": "I enjoy hiking, as well as cycling on weekends.",
            "comment": "※ and だと2つが対等。as well as だと前側（hiking）に重みが置かれる。"},
}

GRAMMAR = {
    "002": {"back": "I like cocoa.\nCocoa contains a lot of polyphenols and is good for your health."},
    "003": {"back": "I wake up at 6 a.m. every morning and study English."},
    "004": {"back": "I always drink cocoa before breakfast."},
    "005": {"back": "I leave home at 9 a.m. for work."},
    "006": {"back": "He comes to the condominium at 1 p.m. for a meeting."},
    "008": {"back": "past tense"},
    "009": {"back": "My branch had a conference room until two years ago."},
    "010": {"back": "We went abroad last month."},
    "011": {"back": "Yesterday, we were playing in a park where we could see planes."},
    "013": {"front": "電話鳴ってるよ。\n誰か出られる？\n私が出ます。",
            "back": "The phone is ringing.\nCan anyone get it?\nI’ll get it."},
    "014": {"back": "I’m going to go out for sushi today because I don’t have any ingredients to cook with at home."},
    "015": {"back": "Five years from now, I will be working in Hawaii."},
    "018": {"back": "I haven’t had a drink for two years."},
    "019": {"front": "彼女は去年から産休（育休）中です。",
            "back": "She has been on maternity leave since last year."},
    "024": {"back": "My wife and I have known each other for 11 years."},
    "025": {"front": "ここでどのくらい勉強し続けているんですか？"},
    "026": {"back": "I have been studying at this café for two hours, from 9 to 11 a.m."},
    "027": {"back": "I haven’t seen any employees from other branches lately."},
    "030": {"back": "The construction had already been finished when I arrived at the site."},
    "032": {"front": "私は2009年のサマーソニックに行くまで、海外アーティストのライブを見たことがありませんでした。",
            "back": "I had never seen a foreign artist live until I went to Summer Sonic in 2009."},
    "033": {"back": "I had been sleeping for two hours when we arrived at Ise Jingu."},
    "034": {"back": "auxiliary verbs"},
    "035": {"back": "I can speak a little English.\nBut I can’t speak it fluently."},
    "037": {"back": "Can you pass me that book?"},
    "039": {"back": "If I keep studying English, I’m sure I’ll be able to speak it."},
    "040": {"back": "It’s hard to read the book, so could you turn on the light?"},
    "041": {"back": "May I help you?\nHow can I help you?"},
    "042": {"front": "あなたは1時のミーティングに参加しなければいけません。（現在）",
            "back": "You must attend the 1 p.m. meeting."},
    "044": {"front": "昨日あなたは会議に参加しなければいけませんでした。（過去）"},
    "045": {"back": "If you want to stay healthy, you should (ought to) exercise every day."},
    "046": {"back": "You should stop watching TV while you eat."},
    "048": {"back": "It would be fun if they came."},
    "049": {"back": "It’s sure to be fun if they come."},
    "050": {"back": "This restaurant has good reviews, so it should be delicious."},
    "051": {"back": "Would you be quiet for a moment?"},
    "054": {"front": "一緒に写真を撮りましょうか？"},
    "055": {"back": "I used to go to the gym after work, but now I don’t."},
    "056": {"back": "I didn’t use to drink coffee, but now I drink a lot."},
    "058": {"back": "I might have left my umbrella at the movie theater."},
    "059": {"back": "He must have lied to me.\nBut I don’t know why he lied to me."},
    "060": {"back": "My colleague must have said that he would be absent from work today."},
    "061": {"back": "If you were sick, you should have taken some medicine and gone to bed."},
    "063": {"back": "Mt. Fuji is a high mountain."},
    "064": {"back": "Mt. Fuji is higher than Mt. Ikoma."},
    "065": {"back": "Mt. Fuji is the highest mountain in Japan."},
    "067": {"back": "This car is more expensive than that one."},
    "068": {"back": "This car is the most expensive one in this showroom."},
    "072": {"back": "My brother is as tall as my father."},
    "073": {"back": "My colleague is not as efficient at work as I am."},
    "077": {"back": "I have a meeting, so please complete this document as soon as possible."},
    "078": {"back": "This problem is more difficult than the one that came up last year."},
    "080": {"back": "He can’t be younger than my father."},
    "082": {"back": "My car is less expensive than the one that was released last month."},
    "083": {"back": "People say I look much younger than I really am."},
    "086": {"back": "Although he is the tallest of the three, he is the shortest in his school."},
    "088": {"front": "この部屋はホテルの中でも良い部屋のひとつです。",
            "back": "This is one of the best rooms in the hotel."},
    "089": {"back": "Sushi is one of my favorite Japanese foods."},
    "090": {"front": "A社は日本で2番目に有名な会社だ。",
            "back": "Company A is the second most famous company in Japan."},
    "091": {"back": "This burger is bigger than the ones at other restaurants."},
    "099": {"back": "It’s becoming more and more important to understand English."},
}

# 文法：追加する単元。(挿入位置＝この行番号の「後」, [(日本語, 英語, メモ)...])
ADD = [
    ("007", [
        ("現在進行形", "present progressive", ""),
        ("今、事務所で書類を作っています。", "I’m making some documents at the office now.", ""),
        ("妻は今キッチンでココアを作っています。", "My wife is making cocoa in the kitchen right now.", ""),
        ("最近、毎朝英語のポッドキャストを聞いています。", "These days, I’m listening to an English podcast every morning.", "※ 一時的に続けている習慣にも進行形を使う。"),
        ("明日の午後、マンションの理事会に出席します。", "I’m attending the condominium board meeting tomorrow afternoon.", "※ 予定が決まっている近い未来も進行形で言える。"),
    ]),
    ("011", [
        ("あなたが電話をくれた時、シャワーを浴びていました。", "I was taking a shower when you called me.", "※ 過去進行形：過去のある時点でしていた最中のこと。"),
        ("昨夜10時ごろ、何をしていましたか？", "What were you doing around 10 last night?", ""),
    ]),
    ("015", [
        ("会議は30分後に始まります。（時刻表・予定）", "The meeting starts in 30 minutes.", "※ 時刻表や公式の予定は現在形で未来を表せる。"),
        ("雨が降りそうだ。（空を見て）", "It’s going to rain.", "※ be going to は目の前の根拠がある予測にも使う。"),
    ]),
    ("033", [
        ("未来完了形", "future perfect", ""),
        ("来年の3月で、この会社に10年勤めたことになります。", "I will have worked for this company for ten years by next March.", ""),
        ("あなたが着くころには、私は仕事を終えているでしょう。", "I will have finished my work by the time you arrive.", ""),
        ("年末までに、この単語帳を全部覚えているだろう。", "I will have memorized this whole wordbook by the end of the year.", ""),
    ]),
    ("099", [
        ("受動態", "passive voice", ""),
        ("このマンションは1998年に建てられました。", "This condominium was built in 1998.", ""),
        ("エレベーターは今、点検されています。", "The elevator is being inspected now.", ""),
        ("総会の資料はすでに全戸に配布されています。", "The materials for the general meeting have already been distributed to all units.", ""),
        ("英語は世界中で話されています。", "English is spoken all over the world.", ""),
        ("私はその知らせに驚きました。", "I was surprised at the news.", "※ be surprised at / be interested in など、感情は受け身で表す。"),

        ("不定詞", "to-infinitive", ""),
        ("私は海外で働くために英語を勉強しています。", "I’m studying English to work abroad.", "※ 副詞的用法（〜するために）"),
        ("今日はやることがたくさんあります。", "I have a lot of things to do today.", "※ 形容詞的用法（〜するべき）"),
        ("私の夢はハワイに住むことです。", "My dream is to live in Hawaii.", "※ 名詞的用法（〜すること）"),
        ("あなたに会えてうれしいです。", "I’m glad to see you.", "※ 感情の原因（〜して）"),
        ("どこで降りればいいか教えてもらえますか？", "Could you tell me where to get off?", "※ 疑問詞＋to不定詞"),

        ("動名詞", "gerund", ""),
        ("英語を話すことは楽しいです。", "Speaking English is fun.", ""),
        ("彼女は料理をするのが好きです。", "She enjoys cooking.", "※ enjoy / finish / stop / mind の後は動名詞。"),
        ("窓を開けてもかまいませんか？", "Do you mind opening the window?", ""),
        ("あなたに会えるのを楽しみにしています。", "I’m looking forward to seeing you.", "※ look forward to の to は前置詞なので -ing。"),
        ("タバコをやめました。", "I stopped smoking.", "※ stop to smoke だと「タバコを吸うために立ち止まった」。"),

        ("分詞", "participles", ""),
        ("あそこで走っている男の子は私の息子です。", "The boy running over there is my son.", "※ 現在分詞（〜している）"),
        ("これは日本で作られた車です。", "This is a car made in Japan.", "※ 過去分詞（〜された）"),
        ("その映画はわくわくするものでした。", "The movie was exciting.", ""),
        ("私はその映画にわくわくしました。", "I was excited about the movie.", "※ 人の気持ちは -ed、物事の性質は -ing。"),

        ("関係代名詞", "relative pronouns", ""),
        ("私には東京に住んでいる友達がいます。", "I have a friend who lives in Tokyo.", ""),
        ("これは私が昨日買った本です。", "This is the book that I bought yesterday.", ""),
        ("私は父親が医者をしている友達がいます。", "I have a friend whose father is a doctor.", "※ whose ＝ 〜の"),
        ("あなたが言ったことは本当です。", "What you said is true.", "※ what ＝ 〜すること・もの"),

        ("関係副詞", "relative adverbs", ""),
        ("ここは私が生まれた町です。", "This is the town where I was born.", ""),
        ("妻と初めて会った日を覚えています。", "I remember the day when I first met my wife.", ""),
        ("彼が遅れた理由を知っていますか？", "Do you know the reason why he was late?", ""),
        ("こうやって私は英語を勉強しています。", "This is how I study English.", "※ the way how とは言わない。"),

        ("仮定法", "subjunctive mood", ""),
        ("もしお金持ちだったら、ハワイに家を買うのに。", "If I were rich, I would buy a house in Hawaii.", "※ 仮定法過去：今の事実と違うこと。"),
        ("もっと早く起きていたら、電車に間に合ったのに。", "If I had gotten up earlier, I would have caught the train.", "※ 仮定法過去完了：過去の事実と違うこと。"),
        ("英語がペラペラ話せたらいいのに。", "I wish I could speak English fluently.", ""),
        ("あの時もっと勉強しておけばよかった。", "I wish I had studied harder back then.", ""),
        ("あなたの助けがなければ、成功しなかったでしょう。", "Without your help, I wouldn’t have succeeded.", ""),

        ("間接疑問文", "indirect questions", ""),
        ("駅がどこにあるか知っていますか？", "Do you know where the station is?", "※ 疑問詞の後は「主語＋動詞」の順。"),
        ("彼が何時に来るかわかりません。", "I don’t know what time he will come.", ""),
        ("彼女が来るかどうか教えてください。", "Please let me know if she is coming.", "※ 疑問詞がないときは if / whether。"),

        ("使役動詞・知覚動詞", "causative and perception verbs", ""),
        ("上司は私に報告書を書き直させた。", "My boss made me rewrite the report.", "※ make ＝（強制的に）させる"),
        ("両親は私を一人で旅行に行かせてくれた。", "My parents let me travel alone.", "※ let ＝（許可して）させてあげる"),
        ("業者に給水ポンプを修理してもらいました。", "I had the contractor repair the water pump.", "※ have ＝（頼んで）してもらう"),
        ("髪を切ってもらいました。", "I got my hair cut.", "※ get / have ＋物＋過去分詞 ＝ 〜してもらう"),
        ("彼が部屋から出ていくのを見ました。", "I saw him leave the room.", "※ see / hear / feel ＋人＋動詞の原形"),

        ("付加疑問文", "tag questions", ""),
        ("今日は暑いですね。", "It’s hot today, isn’t it?", ""),
        ("あなたは会議に来ないんですよね？", "You aren’t coming to the meeting, are you?", ""),
        ("ちょっと手伝ってくれるよね？", "Help me for a moment, will you?", ""),

        ("分詞構文", "participial construction", ""),
        ("駅に着いて、彼に電話しました。", "Arriving at the station, I called him.", ""),
        ("疲れていたので、早く寝ました。", "Being tired, I went to bed early.", ""),
        ("音楽を聞きながら、英語を勉強しています。", "I study English, listening to music.", ""),
    ]),
]


def rw(path, fixes, add=()):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    log = []
    for i, r in enumerate(rows, 1):
        k = f"{i:03d}"
        if k in fixes:
            for fld, v in fixes[k].items():
                col = {"front": "FrontText", "back": "BackText", "comment": "Comment"}[fld]
                old = r[col].replace("\r", "")
                if old != v:
                    log.append((k, fld, old, v))
                r[col] = v
            r["FrontTextLanguage"], r["BackTextLanguage"] = "", ""  # build.pyで自動判定
    out, added = [], 0
    pos = {k: v for k, v in add}
    for i, r in enumerate(rows, 1):
        out.append(r)
        for ja, en, cm in pos.get(f"{i:03d}", []):
            out.append({"FrontText": ja, "BackText": en, "Comment": cm,
                        "FrontTextLanguage": "ja-JP", "BackTextLanguage": "en-US"})
            added += 1
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=HEAD, quoting=csv.QUOTE_MINIMAL)
        w.writeheader()
        for r in out:
            w.writerow({h: r.get(h, "") for h in HEAD})
    return log, added, len(out)


if __name__ == "__main__":
    li, _, ni = rw(os.path.join(ROOT, "idiom.csv"), IDIOM)
    lg, ag, ng = rw(os.path.join(ROOT, "grammar.csv"), GRAMMAR, ADD)
    fl = lambda s: s.replace("\n", " / ")
    lab = {"front": "日本語", "back": "英語", "comment": "メモ"}
    md = ["# 単語帳 内容チェックの修正メモ（2026-12）", "",
          f"- イディオム、型：{len(li)}か所修正（{ni}枚）",
          f"- 文法：{len(lg)}か所修正、{ag}枚追加（{ng}枚）", ""]
    for name, log in (("イディオム、型", li), ("文法（元のカード番号）", lg)):
        md += [f"## {name}", "", "| No. | 面 | 修正前 | 修正後 |", "|---|---|---|---|"]
        md += [f"| {k} | {lab[fld]} | {fl(o)} | {fl(v)} |" for k, fld, o, v in log]
        md.append("")
    open(os.path.join(ROOT, "修正メモ.md"), "w", encoding="utf-8").write("\n".join(md))
    print(f"idiom: {len(li)} fixes / grammar: {len(lg)} fixes, +{ag} cards -> {ng}")
