'use strict';

const $ = (id) => document.getElementById(id);
const au = $('au');      // 連続再生用
const au2 = $('au2');    // 単語帳タブの単発再生用
const JP = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

let decks = [];        // [{id,title,count}]
let deck = null;       // 現在のdeck.json
let tracks = [];       // 再生用 [{cardIdx, side}]
let cur = 0;           // 現在のtrackインデックス
let ci = 0;            // 現在のカード
let playing = false;
let gapTimer = null;
let revealed = false;
let tab = 'study';
let grp = '';          // 開いているフォルダのパス（例 'レアジョブ/言い直し'、''=ホーム）

/* ---------- 設定（端末に保存） ---------- */
const opt = Object.assign({
  first: 'ja',   // 先に読む言語 ja / en
  ja: 1,         // 日本語の読み上げ回数
  en: 1,         // 英語の読み上げ回数
  gap: 0.8,      // カード間の間隔(秒)
  loop: 0,
  hide: 0,
  q: 'ja',       // 単語帳タブで問題として出す言語
  // 英語↔英語の教材用（ja=表「言った文」、en=裏「言い直し」）
  ee_first: 'ja', ee_ja: 1, ee_en: 2, ee_q: 'ja',
  think: 3,      // 言い直し：日本語のあと答える時間(秒)
}, load('wb:opt', {}));
const isRedo = () => !!(deck && deck.mode === 'redo');
const REDO_GROUP = 'レアジョブ/言い直し';

/* ---------- 覚えた／まだ（端末に保存） ---------- */
// marks = { <deckId>: { <cardId>: 1(覚えた) | 0(まだ) } }
let marks = load('wb:marks', {});
function markOf(src, id) { return marks[src] ? marks[src][id] : undefined; }
function setMark(i, v) {
  const c = deck.cards[i], src = c.src || deck.id;
  (marks[src] || (marks[src] = {}))[c.id] = v;
  save('wb:marks', marks);
}
const isEE = () => !!(deck && deck.mode === 'ee');
// 英語↔英語の教材では別の設定を使う
function okey(k) { return isEE() && ['first', 'ja', 'en', 'q'].includes(k) ? 'ee_' + k : k; }
function O(k) { return opt[okey(k)]; }
function saveOpt() { save('wb:opt', opt); }

/* ---------- 編集データ（端末に保存） ---------- */
// edits = { <deckId>: { title?: string, cards: { <cardId>: {front, back, comment} } } }
let edits = load('wb:edits', {});
function deckEdits(id) { return edits[id] || (edits[id] = { cards: {} }); }
function saveEdits() { save('wb:edits', edits); renderExportBtn(); }
function deckTitle(d) { return (edits[d.id] && edits[d.id].title) || d.title; }

function load(k, def) { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

function langOf(text, fallback) {
  if (!text) return fallback || 'en';
  return JP.test(text) ? 'ja' : 'en';
}

// 編集を反映したカード
function card(i) {
  const c = deck.cards[i];
  const src = c.src || deck.id;   // 復習モードでは元の教材
  const e = (edits[src] && edits[src].cards[c.id]) || null;
  const front = e ? e.front : c.front;
  const back = e ? e.back : c.back;
  return {
    id: c.id, front, back,
    comment: e ? e.comment : c.comment,
    said: e && e.said !== undefined ? e.said : (c.said || ''),
    src, from: c.from || '', mark: markOf(src, c.id),
    edited: !!e,
    frontAudio: front === c.front ? c.frontAudio : null,  // 文を変えた面は端末の読み上げ
    backAudio: back === c.back ? c.backAudio : null,
    frontLang: langOf(front), backLang: langOf(back),
  };
}
function sideText(c, s) { return s === 'f' ? c.front : s === 'b' ? c.back : ''; }
function sideLang(c, s) { return s === 'f' ? c.frontLang : c.backLang; }
function sideAudio(c, s) { return s === 'f' ? c.frontAudio : s === 'b' ? c.backAudio : `decks/silence/${opt.think}s.m4a`; }
// 日本語の面・英語の面を決める（両面が同じ言語なら表を先として扱う）
function sidesByLang(c) {
  if (isEE()) return { ja: 'f', en: 'b' };
  let ja = c.frontLang === 'ja' ? 'f' : (c.backLang === 'ja' ? 'b' : null);
  let en = c.frontLang === 'en' ? 'f' : (c.backLang === 'en' ? 'b' : null);
  if (ja === en || !ja || !en) { ja = ja || 'b'; en = en || 'f'; if (ja === en) { ja = 'b'; en = 'f'; } }
  return { ja, en };
}

/* ---------- 教材一覧 ---------- */
async function loadDecks() {
  try {
    const res = await fetch('decks/index.json', { cache: 'no-store' });
    decks = await res.json();
  } catch (e) {
    $('deckList').innerHTML = '<div class="loading">教材が読み込めませんでした</div>';
    return;
  }
  renderDecks();
}

// フォルダ（グループ）の名前。g は 'レアジョブ/言い直し' のようなパス。編集は edits['g:<パス>'].title
function groupTitle(g) { if (isSection(g)) return sectionOf(g).title; return (edits['g:' + g] && edits['g:' + g].title) || g.split('/').pop(); }
const inGroup = (d, g) => (d.group || '') === g;
const under = (d, g) => !g || (d.group || '') === g || (d.group || '').startsWith(g + '/');

// ホームの3つの入口（path = その中身のフォルダ）
const SECTIONS = [
  { path: '単語帳', icon: '📚', title: '単語帳', sub: 'フレーズ・文法・イディオム' },
  { path: 'レアジョブ/言い直し', icon: '🗣️', title: 'レアジョブ 言い直し', sub: 'レッスンで言えなかった表現' },
  { path: 'TOEIC', icon: '📝', title: 'TOEIC 練習問題', sub: '' },
  { path: 'お話', icon: '📖', title: '英語で読むお話', sub: '' },
];
// 専用画面を持つ入口（データは端末に読み込んで使う）
const APPS = {
  'TOEIC': { mod: TOEIC, empty: '問題ファイルを読み込んで使います' },
  'お話': { mod: STORY, empty: 'お話ファイルを読み込んで使います' },
};
const isSection = g => SECTIONS.some(x => x.path === g);
function sectionOf(g) { return SECTIONS.find(x => x.path === g); }

function renderHome() {
  $('deckList').innerHTML = SECTIONS.map(x => {
    const n = decks.filter(d => under(d, x.path)).length;
    const a = APPS[x.path];
    if (a) {
      return `<div class="deck sec" data-g="${x.path}"><div class="ic">${x.icon}</div>
        <div class="dt"><div class="t">${x.title}</div><div class="s">${a.mod.summary() || a.empty}</div></div><div class="chev">›</div></div>`;
    }
    return `<div class="deck sec" data-g="${esc(x.path)}">
      <div class="ic">${x.icon}</div>
      <div class="dt"><div class="t">${x.title}</div><div class="s">${n ? (x.sub || '') + (x.sub ? ' ・ ' : '') + n + '件' : '準備中'}</div></div>
      <div class="chev">›</div>
    </div>`;
  }).join('');
  $('homeLabel').textContent = 'メニュー';
  document.querySelectorAll('.deck').forEach(el => el.addEventListener('click', () => openGroup(el.dataset.g)));
  renderExportBtn();
}

function renderDecks() {
  if (!grp) return renderHome();
  let rows = '';
  {
    // 今のフォルダ直下のサブフォルダ
    const groups = [];
    decks.forEach(d => {
      const dg = d.group || '';
      if (dg === grp || !under(d, grp)) return;
      const rest = grp ? dg.slice(grp.length + 1) : dg;
      const g = (grp ? grp + '/' : '') + rest.split('/')[0];
      if (!groups.includes(g)) groups.push(g);
    });
    rows = groups.map(g => {
      const subs = new Set(decks.filter(d => under(d, g) && !inGroup(d, g)).map(d => d.group.slice(g.length + 1).split('/')[0]));
      const n = subs.size + decks.filter(d => inGroup(d, g)).length;
      return `<div class="deck grp" data-g="${esc(g)}">
        <div class="ic">📁</div>
        <div class="dt"><div class="t">${esc(groupTitle(g))}</div><div class="s">${n}フォルダ</div></div>
        <button class="ren" data-g="${esc(g)}" aria-label="名前を変更">✏️</button>
      </div>`;
    }).join('') + decks.filter(d => inGroup(d, grp)).map(deckRow).join('');
  }
  if (grp === REDO_GROUP) rows = reviewRow() + rows;
  $('deckList').innerHTML = rows || '<div class="loading">教材がありません</div>';
  $('homeLabel').textContent = grp ? groupTitle(grp) : 'フォルダ';
  document.querySelectorAll('.deck').forEach(el =>
    el.addEventListener('click', () => el.dataset.rev ? openReview() : el.dataset.g ? openGroup(el.dataset.g) : openDeck(el.dataset.id)));
  document.querySelectorAll('.ren').forEach(el =>
    el.addEventListener('click', (ev) => { ev.stopPropagation(); el.dataset.g ? renameGroup(el.dataset.g) : renameDeck(el.dataset.id); }));
  renderExportBtn();
}
/* ③ 復習：全レッスンの「覚えた」以外をまとめて */
function reviewRow() {
  const ds = decks.filter(d => under(d, REDO_GROUP));
  if (!ds.length) return '';
  const done = ds.reduce((n, d) => n + Object.values(marks[d.id] || {}).filter(v => v === 1).length, 0);
  const total = ds.reduce((n, d) => n + d.count, 0);
  return `<div class="deck rev" data-rev="1">
      <div class="ic">🔁</div>
      <div class="dt"><div class="t">復習（まだのカード）</div><div class="s">残り ${total - done}枚 ／ 覚えた ${done}枚</div></div>
    </div>`;
}
async function openReview() {
  const ds = decks.filter(d => under(d, REDO_GROUP));
  const all = await Promise.all(ds.map(d => fetch(`decks/${d.id}/deck.json`, { cache: 'no-store' }).then(r => r.json())));
  const cards = [];
  all.forEach(dk => dk.cards.forEach(c => { if (markOf(dk.id, c.id) !== 1) cards.push(Object.assign({}, c, { src: dk.id, from: dk.title })); }));
  if (!cards.length) { alert('全部「覚えた」になっています 🎉'); return; }
  showDeck({ id: '__review', title: '復習（まだのカード）', mode: 'redo', group: REDO_GROUP, cards });
}

function deckRow(d) {
  return `<div class="deck" data-id="${d.id}">
      <div class="ic">📘</div>
      <div class="dt"><div class="t">${esc(deckTitle(d))}</div><div class="s">${d.count}語</div></div>
      <button class="ren" data-id="${d.id}" aria-label="名前を変更">✏️</button>
    </div>`;
}
function openGroup(g) {
  if (APPS[g]) { APPS[g].mod.open(); return; }
  grp = g;
  $('backBtn').style.display = 'block';
  $('title').textContent = groupTitle(g);
  renderDecks();
}
function renameGroup(g) {
  const k = 'g:' + g;
  openSheet(`
    <h3>フォルダ名を変更</h3>
    <input id="fTitle" value="${esc(groupTitle(g))}">
    <div class="sbtns">
      ${edits[k] && edits[k].title ? '<button id="sReset" class="ghost">元に戻す</button>' : ''}
      <button id="sCancel" class="ghost">キャンセル</button>
      <button id="sSave" class="pri">保存</button>
    </div>`);
  $('fTitle').focus();
  const done = () => { saveEdits(); closeSheet(); renderDecks(); if (grp === g) $('title').textContent = groupTitle(g); };
  $('sSave').onclick = () => {
    const v = $('fTitle').value.trim();
    const e = deckEdits(k);
    if (v && v !== g.split('/').pop()) e.title = v; else delete e.title;
    done();
  };
  if ($('sReset')) $('sReset').onclick = () => { delete deckEdits(k).title; done(); };
  $('sCancel').onclick = closeSheet;
}

/* ⑴ フォルダ名の編集 */
function renameDeck(id) {
  const d = decks.find(x => x.id === id);
  openSheet(`
    <h3>フォルダ名を変更</h3>
    <input id="fTitle" value="${esc(deckTitle(d))}">
    <div class="sbtns">
      ${edits[id] && edits[id].title ? '<button id="sReset" class="ghost">元に戻す</button>' : ''}
      <button id="sCancel" class="ghost">キャンセル</button>
      <button id="sSave" class="pri">保存</button>
    </div>`);
  $('fTitle').focus();
  $('sSave').onclick = () => {
    const v = $('fTitle').value.trim();
    const e = deckEdits(id);
    if (v && v !== d.title) e.title = v; else delete e.title;
    saveEdits(); closeSheet(); renderDecks();
    if (deck && deck.id === id) $('title').textContent = deckTitle(d);
  };
  if ($('sReset')) $('sReset').onclick = () => { delete deckEdits(id).title; saveEdits(); closeSheet(); renderDecks(); };
  $('sCancel').onclick = closeSheet;
}

/* ---------- deckを開く ---------- */
async function openDeck(id) {
  const res = await fetch(`decks/${id}/deck.json`, { cache: 'no-store' });
  showDeck(await res.json());
}
function showDeck(d) {
  deck = d;
  ci = 0; cur = 0; revealed = false;
  buildTracks();
  $('home').style.display = 'none';
  $('deckView').style.display = 'flex';
  $('backBtn').style.display = 'block';
  $('title').textContent = deckTitle(deck);
  syncSettingsUI();
  renderList();
  setTab(tab);
  showCard();
}

// 戻る：教材 → フォルダ → 上のフォルダ → … → ホーム
function backHome() {
  const a = Object.values(APPS).find(x => x.mod.isOpen());
  if (a) {
    if (a.mod.back()) return;
    grp = '';
    $('title').textContent = '英語学習';
    renderDecks();
    return;
  }
  if (deck) {
    stop();
    deck = null;
    $('deckView').style.display = 'none';
    $('home').style.display = 'block';
  } else {
    grp = isSection(grp) || !grp.includes('/') ? '' : grp.slice(0, grp.lastIndexOf('/'));  // 1つ上のフォルダへ（入口の次はホーム）
  }
  $('backBtn').style.display = grp ? 'block' : 'none';
  $('title').textContent = grp ? groupTitle(grp) : '英語学習';
  renderDecks();
}

/* ⑵ タブ切り替え */
function setTab(t) {
  tab = t;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ['study', 'audio', 'list'].forEach(k => $('tab-' + k).style.display = k === t ? 'block' : 'none');
  if (t === 'list') highlightList(ci, true);
}

/* ---------- 再生トラック生成 ⑶ 日本語○回・英語○回 ---------- */
function buildTracks() {
  tracks = [];
  const order = O('first') === 'ja' ? ['ja', 'en'] : ['en', 'ja'];
  deck.cards.forEach((_, idx) => {
    const c = card(idx);
    const sides = sidesByLang(c);
    order.forEach((lang, k) => {
      const s = sides[lang];
      if (!sideText(c, s)) return;
      // ④ 言い直し：日本語を聞いたあと、英語の前に答える時間（無音）を入れる
      if (k === 1 && isRedo() && lang === 'en' && opt.think && O('ja') > 0 && O('en') > 0)
        tracks.push({ cardIdx: idx, side: 's' });
      for (let r = 0; r < O(lang); r++) tracks.push({ cardIdx: idx, side: s });
    });
  });
  const ti = tracks.findIndex(t => t.cardIdx === ci);
  cur = ti >= 0 ? ti : 0;
}

/* ---------- 表示 ---------- */
function showCard() {
  if (!deck) return;
  const c = card(ci);
  const n = deck.cards.length;
  // 音声タブ
  $('cFront').textContent = c.front;
  $('cBack').textContent = c.back;
  $('cBack').className = 'back' + (opt.hide ? ' hidden' : '');
  $('cCmt').textContent = c.comment || '';
  setSaid($('cSaid'), c);
  $('cEd').style.display = c.edited ? 'inline' : 'none';
  $('pos').textContent = `${ci + 1} / ${n}`;
  // 単語帳タブ
  const sides = sidesByLang(c);
  const qs = O('q') === 'ja' ? sides.ja : sides.en;
  const as = qs === 'f' ? 'b' : 'f';
  $('sQ').textContent = sideText(c, qs);
  $('sA').textContent = sideText(c, as);
  $('sA').dataset.side = as; $('sQ').dataset.side = qs;
  $('sAwrap').style.display = revealed ? 'block' : 'none';
  $('reveal').style.display = revealed ? 'none' : 'block';
  $('sCmt').textContent = (c.from ? `［${c.from}］` : '') + (c.comment || '');
  setSaid($('sSaid'), c);
  $('mNo').classList.toggle('on', c.mark === 0);
  $('mYes').classList.toggle('on', c.mark === 1);
  if ($('micOut').dataset.ci !== String(ci)) { $('micOut').innerHTML = ''; $('micOut').dataset.ci = ci; }
  $('sEd').style.display = c.edited ? 'inline' : 'none';
  $('sPos').textContent = `${ci + 1} / ${n}`;
  highlightList(ci, false);
  updateMediaSession(c);
}

function setSaid(el, c) {
  el.innerHTML = c.said ? `<b>あなたの言い方：</b>${esc(c.said)}` : '';
}

function renderList() {
  $('cardList').innerHTML = deck.cards.map((_, i) => {
    const c = card(i);
    return `<div class="item" data-i="${i}">
      <div class="n">${i + 1}</div>
      <div class="tx"><div class="f">${esc(c.front)}</div><div class="b">${esc(c.back)}</div></div>
      ${c.edited ? '<span class="tag">編集済</span>' : ''}${c.mark === 1 ? '<span class="tag ok">覚えた</span>' : ''}
      <button class="edb" data-i="${i}" aria-label="編集">✏️</button>
    </div>`;
  }).join('');
  document.querySelectorAll('.item').forEach(el =>
    el.addEventListener('click', () => { jumpToCard(+el.dataset.i); }));
  document.querySelectorAll('.edb').forEach(el =>
    el.addEventListener('click', (ev) => { ev.stopPropagation(); editCard(+el.dataset.i); }));
}

function highlightList(i, scroll) {
  document.querySelectorAll('.item').forEach(el =>
    el.classList.toggle('cur', +el.dataset.i === i));
  const el = document.querySelector('.item.cur');
  if (el && (scroll || tab === 'list')) scrollInMain(el, scroll);
}

// 一覧の中(main)だけをスクロールする。scrollIntoViewはiPhoneで画面全体まで動かし、
// ヘッダー（戻るボタン）がステータスバーの下に隠れて押せなくなるため使わない。
function scrollInMain(el, center) {
  const main = document.querySelector('main');
  const mr = main.getBoundingClientRect(), er = el.getBoundingClientRect();
  const top = er.top - mr.top + main.scrollTop;
  const tabsH = (document.querySelector('.tabs') || {}).offsetHeight || 0;
  if (center) main.scrollTop = top - (main.clientHeight - er.height) / 2;
  else if (er.top < mr.top + tabsH) main.scrollTop = top - tabsH - 8;
  else if (er.bottom > mr.bottom) main.scrollTop = top - main.clientHeight + er.height + 8;
}
// 万一画面全体がずれたら元に戻す
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });

function jumpToCard(i) {
  ci = Math.max(0, Math.min(deck.cards.length - 1, i));
  revealed = false;
  const ti = tracks.findIndex(t => t.cardIdx === ci);
  if (ti >= 0) cur = ti;
  if (playing && ti >= 0) playCur(); else showCard();
}

/* ⑷ カードの編集 */
function editCard(i) {
  const c = card(i);
  const orig = deck.cards[i];
  openSheet(`
    <h3>カード ${i + 1} を編集</h3>
    <label>表</label><textarea id="eF" rows="3">${esc(c.front)}</textarea>
    <label>裏</label><textarea id="eB" rows="3">${esc(c.back)}</textarea>
    ${isRedo() ? `<label>あなたの言い方</label><textarea id="eS" rows="2">${esc(c.said)}</textarea>` : ''}
    <label>メモ</label><textarea id="eC" rows="2">${esc(c.comment)}</textarea>
    <p class="note">文を変えた面は、スマホの読み上げ声で再生されます（このスマホにだけ保存）。</p>
    <div class="sbtns">
      ${c.edited ? '<button id="sReset" class="ghost">元に戻す</button>' : ''}
      <button id="sCancel" class="ghost">キャンセル</button>
      <button id="sSave" class="pri">保存</button>
    </div>`);
  $('sSave').onclick = () => {
    const v = { front: $('eF').value.trim(), back: $('eB').value.trim(), comment: $('eC').value.trim() };
    if ($('eS')) v.said = $('eS').value.trim();
    const e = deckEdits(c.src);
    if (v.front === orig.front && v.back === orig.back && v.comment === (orig.comment || '') &&
        (v.said === undefined || v.said === (orig.said || ''))) delete e.cards[orig.id];
    else e.cards[orig.id] = v;
    afterEdit();
  };
  if ($('sReset')) $('sReset').onclick = () => { delete deckEdits(c.src).cards[orig.id]; afterEdit(); };
  $('sCancel').onclick = closeSheet;
}
function afterEdit() {
  saveEdits(); closeSheet();
  const wasPlaying = playing; if (wasPlaying) pause();
  buildTracks(); renderList(); showCard();
}

/* ---------- 書き出し（Macで音声を作り直す用） ---------- */
function hasEdits() {
  return Object.values(edits).some(e => e.title || Object.keys(e.cards || {}).length);
}
function renderExportBtn() { $('exportBox').style.display = hasEdits() ? 'block' : 'none'; }
async function exportEdits() {
  const text = JSON.stringify({ type: 'wordbook-edits', edits }, null, 1);
  try {
    if (navigator.share) {
      const file = new File([text], 'wordbook-edits.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '単語帳の編集内容' }); return; }
      await navigator.share({ title: '単語帳の編集内容', text }); return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); alert('編集内容をコピーしました。メールなどに貼り付けて送ってください。'); }
  catch (e) { alert('書き出しできませんでした'); }
}

/* ---------- シート（編集画面） ---------- */
function openSheet(html) { $('sheetBody').innerHTML = html; $('sheet').style.display = 'flex'; }
function closeSheet() { $('sheet').style.display = 'none'; $('sheetBody').innerHTML = ''; }

/* ---------- 読み上げ（音声ファイル or 端末の読み上げ） ---------- */
function speak(text, lang, onend) {
  if (!('speechSynthesis' in window)) { if (onend) onend(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'ja' ? 'ja-JP' : 'en-US';
  const v = speechSynthesis.getVoices().find(x => x.lang.replace('_', '-').startsWith(u.lang));
  if (v) u.voice = v;
  u.onend = () => onend && onend();
  u.onerror = () => onend && onend();
  speechSynthesis.speak(u);
}

// 単語帳タブ：その面を1回だけ読む
function sayOnce(side) {
  const c = card(ci);
  const a = sideAudio(c, side);
  if (a) { au2.src = a; au2.play().catch(() => {}); }
  else speak(sideText(c, side), sideLang(c, side));
}

/* ---------- 再生制御 ---------- */
function setPlayIcon() { $('playBtn').textContent = playing ? '❚❚' : '▶'; }

function playCur() {
  const t = tracks[cur];
  if (!t) return;
  ci = t.cardIdx;
  const c = card(ci);
  const a = sideAudio(c, t.side);
  playing = true; setPlayIcon();
  if (a) {
    au.src = a;
    au.play().catch(() => { playing = false; setPlayIcon(); });
  } else {
    au.pause();
    const myCur = cur;
    speak(sideText(c, t.side), sideLang(c, t.side), () => { if (playing && cur === myCur) onTrackEnd(); });
  }
  showCard();
}

function play() {
  if (!tracks.length) return;
  if (au.getAttribute('src') && au.paused && au.currentTime > 0 && au.currentTime < au.duration) {
    au.play(); playing = true; setPlayIcon();
  } else {
    playCur();
  }
}

function pause() {
  au.pause(); playing = false; setPlayIcon();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
}

function togglePlay() { playing ? pause() : play(); }

function stop() { pause(); au.removeAttribute('src'); cur = 0; }

function next() {
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
  if (cur + 1 >= tracks.length) {
    if (opt.loop) cur = 0;
    else { pause(); showCard(); return; }
  } else cur++;
  ci = tracks[cur].cardIdx;
  if (playing) playCur(); else showCard();
}

function prev() {
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
  cur = Math.max(0, cur - 1);
  ci = tracks[cur] ? tracks[cur].cardIdx : 0;
  if (playing) playCur(); else showCard();
}

// カード単位で前後（音声タブのボタン）
function nextCard() {
  const ti = tracks.findIndex((t, k) => k > cur && t.cardIdx !== ci);
  if (ti >= 0) { cur = ti; ci = tracks[ti].cardIdx; if (playing) playCur(); else showCard(); }
  else if (opt.loop) { cur = 0; ci = tracks[0].cardIdx; if (playing) playCur(); else showCard(); }
}
function prevCard() {
  const first = tracks.findIndex(t => t.cardIdx === ci);
  let ti = first;
  if (first === cur || !playing) {
    const prevIdx = tracks.slice(0, first).reverse().find(t => t.cardIdx !== ci);
    if (prevIdx) ti = tracks.findIndex(t => t.cardIdx === prevIdx.cardIdx);
  }
  if (ti < 0) ti = 0;
  cur = ti; ci = tracks[ti].cardIdx;
  if (playing) playCur(); else showCard();
}

// 1トラック終了 -> 同じカード内は短く、カードが変わるときは設定の間隔
function onTrackEnd() {
  if (!playing) return;
  const nt = tracks[cur + 1];
  const sameCard = nt && nt.cardIdx === tracks[cur].cardIdx;
  const g = sameCard ? 400 : Math.max(0, opt.gap) * 1000;
  gapTimer = setTimeout(() => { gapTimer = null; next(); }, g);
}
au.addEventListener('ended', onTrackEnd);

/* ---------- Media Session（ロック画面・バックグラウンド） ---------- */
function updateMediaSession(c) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: c.front, artist: c.back, album: deck ? deckTitle(deck) : '単語帳',
    });
    navigator.mediaSession.setActionHandler('play', () => play());
    navigator.mediaSession.setActionHandler('pause', () => pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextCard());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevCard());
  } catch (e) {}
}

/* ---------- 設定UI ---------- */
const segKeys = {};
function bindSeg(id, key, after) {
  const seg = $(id);
  segKeys[id] = key;
  seg.querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', String(O(key)) === b.dataset.v);
    b.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      opt[okey(key)] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
      saveOpt();
      if (after) after();
    });
  });
}
const rebuild = () => { if (deck) { const p = playing; if (p) pause(); buildTracks(); showCard(); } };
bindSeg('firstSeg', 'first', rebuild);
bindSeg('jaSeg', 'ja', rebuild);
bindSeg('enSeg', 'en', rebuild);
bindSeg('loopSeg', 'loop');
bindSeg('thinkSeg', 'think', rebuild);
bindSeg('hideSeg', 'hide', () => showCard());
bindSeg('qSeg', 'q', () => { revealed = false; showCard(); });
$('gap').value = opt.gap;

// 教材に合わせて設定の表示を切り替え（英語↔英語は「言った文／言い直し」）
function syncSettingsUI() {
  const ee = isEE();
  const L = ee ? { ja: '言った文', en: '言い直し' } : { ja: '日本語', en: '英語' };
  ['firstSeg', 'qSeg'].forEach(id => $(id).querySelectorAll('button').forEach(b => b.textContent = L[b.dataset.v]));
  $('qLabel').textContent = ee ? '問題に出す文' : '問題に出す言語';
  const rd = isRedo();
  $('thinkRow').style.display = rd ? '' : 'none';
  $('micRow').style.display = rd && SR ? 'block' : 'none';
  $('markRow').style.display = rd ? 'flex' : 'none';
  $('jaLabel').textContent = L.ja + 'の回数';
  $('enLabel').textContent = L.en + 'の回数';
  Object.keys(segKeys).forEach(id => $(id).querySelectorAll('button').forEach(b =>
    b.classList.toggle('on', String(O(segKeys[id])) === b.dataset.v)));
}
$('gap').addEventListener('change', e => { opt.gap = parseFloat(e.target.value) || 0; saveOpt(); });

/* ---------- ボタン ---------- */
$('playBtn').addEventListener('click', togglePlay);
$('nextBtn').addEventListener('click', nextCard);
$('prevBtn').addEventListener('click', prevCard);
$('backBtn').addEventListener('click', backHome);
$('cBack').addEventListener('click', () => { if (opt.hide) $('cBack').classList.toggle('hidden'); });
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.t)));
$('reveal').addEventListener('click', () => { revealed = true; showCard(); sayOnce($('sA').dataset.side); });
$('sCardBox').addEventListener('click', (e) => { if (e.target.closest('button')) return; if (!revealed) { revealed = true; showCard(); } });
$('sNext').addEventListener('click', () => jumpToCard(ci + 1));
$('sPrev').addEventListener('click', () => jumpToCard(ci - 1));
$('sSayQ').addEventListener('click', () => sayOnce($('sQ').dataset.side));
$('sSayA').addEventListener('click', () => sayOnce($('sA').dataset.side));
$('sEdit').addEventListener('click', () => editCard(ci));
$('cEdit').addEventListener('click', () => editCard(ci));
$('exportBtn').addEventListener('click', exportEdits);
$('mNo').addEventListener('click', () => { setMark(ci, 0); renderList(); jumpToCard(ci + 1); });
$('mYes').addEventListener('click', () => { setMark(ci, 1); renderList(); jumpToCard(ci + 1); });
$('micBtn').addEventListener('click', (e) => { e.stopPropagation(); listen(); });

/* ---------- ② マイクで発話チェック ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function words(s) { return (s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).filter(Boolean); }
function listen() {
  if (!SR) return;
  if (rec) { rec.stop(); return; }
  const c = card(ci);
  const target = sideText(c, sidesByLang(c).en);
  rec = new SR();
  rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 3;
  $('micBtn').classList.add('on'); $('micBtn').textContent = '● 聞いています…（タップで終了）';
  $('micOut').innerHTML = '';
  rec.onresult = (ev) => {
    // 候補の中から一番近いものを採用
    const alts = [...ev.results[0]].map(a => a.transcript);
    const best = alts.map(h => ({ h, r: compare(target, h) })).sort((a, b) => b.r.score - a.r.score)[0];
    $('micOut').innerHTML = best.r.html +
      `<div class="heard">一致 ${Math.round(best.r.score * 100)}%　聞き取り：「${esc(best.h)}」</div>`;
    $('micOut').dataset.ci = ci;
    revealed = true; showCard();
  };
  rec.onerror = (ev) => { $('micOut').innerHTML = `<div class="heard">${ev.error === 'not-allowed' ? 'マイクの使用が許可されていません（設定で許可してください）' : '聞き取れませんでした。もう一度どうぞ'}</div>`; };
  rec.onend = () => { rec = null; $('micBtn').classList.remove('on'); $('micBtn').textContent = '🎤 英語で言ってみる'; };
  pause();
  rec.start();
}
// 正解文の単語ごとに、言えた(緑)・抜けた/違った(赤)を付ける（最長共通部分列）
function compare(target, heard) {
  const tw = target.split(/\s+/).filter(Boolean), tn = tw.map(w => words(w).join(' ')), hn = words(heard);
  const m = tn.length, n = hn.length, L = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
    L[i][j] = tn[i] && tn[i] === hn[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ok = new Array(m).fill(false);
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (tn[i] && tn[i] === hn[j]) { ok[i] = true; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  const valid = tn.filter(Boolean).length || 1;
  return {
    score: ok.filter(Boolean).length / valid,
    html: tw.map((w, k) => `<span class="${ok[k] || !tn[k] ? 'ok' : 'ng'}">${esc(w)}</span>`).join(' '),
  };
}
$('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

/* ---------- util ---------- */
function esc(s) { return (s || '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])); }

/* ---------- 起動 ---------- */
if ('speechSynthesis' in window) speechSynthesis.getVoices();
loadDecks();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
