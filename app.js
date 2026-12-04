'use strict';

const $ = (id) => document.getElementById(id);
const au = $('au');

let decks = [];        // [{id,title,count}]
let deck = null;       // 現在のdeck.json
let tracks = [];       // 再生用フラット配列 [{cardIdx, side, text, lang, audio}]
let cur = 0;           // 現在のtrackインデックス
let playing = false;
let gapTimer = null;

const opt = {
  order: 'fb',   // fb / bf / f / b
  gap: 0.8,
  rep: 1,
  loop: 0,
  hide: 0,
};

/* ---------- 教材一覧 ---------- */
async function loadDecks() {
  try {
    const res = await fetch('decks/index.json', { cache: 'no-store' });
    decks = await res.json();
  } catch (e) {
    $('deckList').innerHTML = '<div class="loading">教材が読み込めませんでした</div>';
    return;
  }
  const html = decks.map(d => `
    <div class="deck" data-id="${d.id}">
      <div class="ic">📘</div>
      <div><div class="t">${esc(d.title)}</div><div class="s">${d.count}語</div></div>
    </div>`).join('');
  $('deckList').innerHTML = html || '<div class="loading">教材がありません</div>';
  document.querySelectorAll('.deck').forEach(el =>
    el.addEventListener('click', () => openDeck(el.dataset.id)));
}

/* ---------- deckを開く ---------- */
async function openDeck(id) {
  const res = await fetch(`decks/${id}/deck.json`, { cache: 'no-store' });
  deck = await res.json();
  cur = 0;
  buildTracks();
  $('home').style.display = 'none';
  $('player').style.display = 'flex';
  $('backBtn').style.display = 'block';
  $('title').textContent = deck.title;
  renderList();
  showCard();
}

function backHome() {
  stop();
  deck = null;
  $('player').style.display = 'none';
  $('home').style.display = 'block';
  $('backBtn').style.display = 'none';
  $('title').textContent = '単語帳';
}

/* ---------- 再生トラック生成（順番・繰り返しを展開） ---------- */
function buildTracks() {
  const keepCard = tracks[cur] ? tracks[cur].cardIdx : 0;
  tracks = [];
  const sideOrder = { fb: ['f', 'b'], bf: ['b', 'f'], f: ['f'], b: ['b'] }[opt.order];
  deck.cards.forEach((c, idx) => {
    for (let r = 0; r < opt.rep; r++) {
      sideOrder.forEach(side => {
        const audio = side === 'f' ? c.frontAudio : c.backAudio;
        const text = side === 'f' ? c.front : c.back;
        const lang = side === 'f' ? c.frontLang : c.backLang;
        if (audio) tracks.push({ cardIdx: idx, side, text, lang, audio });
      });
    }
  });
  // 同じカードを指し続ける
  const ti = tracks.findIndex(t => t.cardIdx === keepCard);
  cur = ti >= 0 ? ti : 0;
}

function curCardIdx() {
  return tracks[cur] ? tracks[cur].cardIdx : 0;
}

/* ---------- 表示 ---------- */
function showCard() {
  const ci = curCardIdx();
  const c = deck.cards[ci];
  $('cLang').textContent = `${c.frontLang} / ${c.backLang}`;
  $('cFront').textContent = c.front;
  $('cBack').textContent = c.back;
  $('cBack').className = 'back' + (opt.hide ? ' hidden' : '');
  $('cCmt').textContent = c.comment || '';
  $('pos').textContent = `${ci + 1} / ${deck.cards.length}`;
  highlightList(ci);
  updateMediaSession(c);
}

function renderList() {
  $('cardList').innerHTML = deck.cards.map((c, i) => `
    <div class="item" data-i="${i}">
      <div class="n">${i + 1}</div>
      <div class="tx"><div class="f">${esc(c.front)}</div><div class="b">${esc(c.back)}</div></div>
    </div>`).join('');
  document.querySelectorAll('.item').forEach(el =>
    el.addEventListener('click', () => jumpToCard(+el.dataset.i)));
}

function highlightList(ci) {
  document.querySelectorAll('.item').forEach(el =>
    el.classList.toggle('cur', +el.dataset.i === ci));
  const el = document.querySelector('.item.cur');
  if (el) el.scrollIntoView({ block: 'nearest' });
}

function jumpToCard(ci) {
  const ti = tracks.findIndex(t => t.cardIdx === ci);
  if (ti < 0) return;
  cur = ti;
  if (playing) playCur(); else showCard();
}

/* ---------- 再生制御 ---------- */
function playCur() {
  const t = tracks[cur];
  if (!t) return;
  au.src = t.audio;
  au.play().then(() => { playing = true; $('playBtn').textContent = '❚❚'; }).catch(() => {});
  showCard();
}

function play() {
  if (!tracks.length) return;
  if (au.getAttribute('src') && au.paused && au.currentTime > 0) {
    au.play(); playing = true; $('playBtn').textContent = '❚❚';
  } else {
    playCur();
  }
}

function pause() {
  au.pause(); playing = false; $('playBtn').textContent = '▶';
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
}

function togglePlay() { playing ? pause() : play(); }

function stop() {
  pause(); au.removeAttribute('src'); cur = 0;
}

function next(user) {
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
  if (cur + 1 >= tracks.length) {
    if (opt.loop) cur = 0;
    else { pause(); showCard(); return; }
  } else {
    cur++;
  }
  if (playing) playCur(); else showCard();
}

function prev() {
  if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
  cur = Math.max(0, cur - 1);
  if (playing) playCur(); else showCard();
}

// 1トラック終了 -> 間をあけて次へ
au.addEventListener('ended', () => {
  if (!playing) return;
  const g = Math.max(0, opt.gap) * 1000;
  if (g > 0) gapTimer = setTimeout(() => { gapTimer = null; next(false); }, g);
  else next(false);
});

/* ---------- Media Session（ロック画面・バックグラウンド） ---------- */
function updateMediaSession(c) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: c.front, artist: c.back, album: deck ? deck.title : '単語帳',
    });
    navigator.mediaSession.setActionHandler('play', () => play());
    navigator.mediaSession.setActionHandler('pause', () => pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => next(true));
    navigator.mediaSession.setActionHandler('previoustrack', () => prev());
  } catch (e) {}
}

/* ---------- 設定UI ---------- */
function bindSeg(id, key, after) {
  const seg = $(id);
  seg.querySelectorAll('button').forEach(b =>
    b.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      opt[key] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
      if (after) after();
    }));
}
bindSeg('orderSeg', 'order', () => { if (deck) { buildTracks(); showCard(); } });
bindSeg('loopSeg', 'loop');
bindSeg('hideSeg', 'hide', () => showCard());
$('gap').addEventListener('change', e => opt.gap = parseFloat(e.target.value) || 0);
$('rep').addEventListener('change', e => { opt.rep = parseInt(e.target.value) || 1; if (deck) { buildTracks(); showCard(); } });

/* ---------- ボタン ---------- */
$('playBtn').addEventListener('click', togglePlay);
$('nextBtn').addEventListener('click', () => next(true));
$('prevBtn').addEventListener('click', prev);
$('backBtn').addEventListener('click', backHome);
$('cBack').addEventListener('click', () => { if (opt.hide) $('cBack').classList.toggle('hidden'); });

/* ---------- util ---------- */
function esc(s) { return (s || '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])); }

/* ---------- 起動 ---------- */
loadDecks();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
