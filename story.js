'use strict';
/* 英語で読むお話
   お話データは公開サイトに置かず、スマホでファイルを読み込んで端末内(IndexedDB)にだけ保存する。 */
const STORY = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => (s || '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const ld = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  let meta = ld('wb:storyMeta', []);               // ホーム表示用 [{id,title,n}]
  let st = ld('wb:story', { pos: {}, done: {}, rate: 1 });  // pos: 読みかけの段落 / done: 読み終わった / rate: 速さ
  let view = null;                                 // null | 'menu' | 'read'
  let list = [], si = 0, tab = 'text', para = -1, url = null;
  const key = (s) => s.pack + '/' + s.id;
  const au = new Audio();
  au.preload = 'auto';

  /* ---------- 端末内の保存場所 ---------- */
  function db() {
    return new Promise((ok, ng) => {
      const r = indexedDB.open('wb-story', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('packs', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ng(r.error);
    });
  }
  async function tx(mode, fn) {
    const d = await db();
    try {
      return await new Promise((ok, ng) => {
        const t = d.transaction('packs', mode), q = fn(t.objectStore('packs'));
        t.oncomplete = () => ok(q.result);
        t.onerror = t.onabort = () => ng(t.error || new Error('保存できませんでした'));
      });
    } finally { d.close(); }
  }
  const getPacks = () => tx('readonly', s => s.getAll());
  function saveMeta(packs) { meta = packs.map(p => ({ id: p.id, title: p.title, n: p.stories.length })); sv('wb:storyMeta', meta); }

  function show(v) {
    view = v;
    $('home').style.display = v ? 'none' : 'block';
    $('storyView').style.display = v ? 'block' : 'none';
    $('backBtn').style.display = v ? 'block' : 'none';
    document.querySelector('main').scrollTop = 0;
  }

  /* ---------- 一覧 ---------- */
  async function open() {
    stop();
    show('menu'); $('title').textContent = '英語で読むお話';
    const box = $('storyView');
    box.innerHTML = '<div class="loading">読み込み中…</div>';
    let packs = [];
    try { packs = await getPacks(); } catch (e) {}
    if (view !== 'menu') return;
    saveMeta(packs);
    list = packs.flatMap(p => p.stories.map(s => Object.assign(s, { pack: p.id })));
    let h = '', i = 0;
    if (!packs.length) h += `<div class="tq-empty"><p>お話データがまだありません。</p>
      <p class="tq-note">下のボタンから、お話のファイル（.json）を読み込んでください。<br>データはこのスマホの中にだけ保存され、ネットには公開されません。</p></div>`;
    packs.forEach((p, pi) => {
      h += `<div class="st-pt">${esc(p.title)}<span>読了 ${p.stories.filter(s => st.done[key(s)]).length} / ${p.stories.length}</span></div>`;
      h += p.stories.map(s => {
        const k = key(s), tag = st.done[k] ? '<em class="ok">読了</em>' : st.pos[k] > 0 ? '<em>読みかけ</em>' : '';
        return `<div class="st-card" data-i="${i++}"><img src="data:image/jpeg;base64,${s.pic}" alt="">
          <div class="dt"><div class="s">${esc(s.date)}・${esc(s.work)}</div><div class="t">${esc(s.title)}</div><div class="s">約${Math.max(1, Math.round(s.dur / 60))}分 ${tag}</div></div></div>`;
      }).join('');
      h += `<div class="st-del"><button class="lnk" data-del="${pi}">このお話集を削除</button></div>`;
    });
    h += `<label class="tq-import">📂 お話ファイルを読み込む<input type="file" id="stFile" accept=".json,.txt,application/json,text/plain" hidden></label>`;
    box.innerHTML = h;
    box.querySelectorAll('.st-card').forEach(b => b.onclick = () => read(+b.dataset.i));
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const p = packs[+b.dataset.del];
      if (!confirm(`「${p.title}」をこのスマホから削除しますか？（もう一度読み込めば戻せます）`)) return;
      await tx('readwrite', s => s.delete(p.id)); open();
    });
    $('stFile').onchange = importFile;
  }

  async function importFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.type !== 'story-pack' || !Array.isArray(d.stories)) throw new Error(d.type === 'toeic-pack' ? 'TOEICの問題ファイルです' : '形式が違います');
      await tx('readwrite', s => s.put({ id: d.id, title: d.title, stories: d.stories }));
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      alert(`「${d.title}」を読み込みました（${d.stories.length}話）`);
    } catch (err) { alert('読み込めませんでした：' + err.message); }
    open();
  }

  /* ---------- 読む ---------- */
  const TABS = [['text', '英文'], ['sum', 'あらすじ'], ['vocab', '表現'], ['quiz', 'クイズ'], ['page', '原本']];

  function read(i) {
    stop();
    si = i; tab = 'text'; para = -1;
    const s = list[si];
    show('read'); $('title').textContent = s.title;
    const bin = atob(s.audio), u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([u8], { type: 'audio/mp4' }));
    au.src = url; au.defaultPlaybackRate = au.playbackRate = st.rate;
    $('storyView').innerHTML = `
      <img class="st-pic" src="data:image/jpeg;base64,${s.pic}" alt="">
      <div class="st-h"><div class="s">${esc(s.date)}・${esc(s.work)}</div><div class="t">${esc(s.title)}</div></div>
      <div class="st-tabs">${TABS.map(t => `<button data-t="${t[0]}">${t[1]}</button>`).join('')}</div>
      <div id="stBody"></div>
      <div class="st-bar"><button id="stRate" aria-label="速さ"></button><button id="stPrev" aria-label="前の段落">⏮</button>
        <button id="stPlay" class="play" aria-label="再生">▶</button><button id="stNext" aria-label="次の段落">⏭</button>
        <button id="stTop" aria-label="最初から">↺</button></div>`;
    $('storyView').querySelectorAll('.st-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
    $('stPlay').onclick = toggle;
    $('stPrev').onclick = () => jump(Math.max(0, (para < 0 ? 0 : para) - 1));
    $('stNext').onclick = () => jump(Math.min(s.text.length - 1, para + 1));
    $('stTop').onclick = () => jump(0);
    $('stRate').onclick = () => {
      const R = [0.7, 0.85, 1, 1.15];
      st.rate = R[(R.indexOf(st.rate) + 1) % R.length]; sv('wb:story', st);
      au.defaultPlaybackRate = au.playbackRate = st.rate; rateLabel();
    };
    rateLabel();
    setTab('text');
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.work });
      navigator.mediaSession.setActionHandler('play', () => au.play());
      navigator.mediaSession.setActionHandler('pause', () => au.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => $('stPrev') && $('stPrev').click());
      navigator.mediaSession.setActionHandler('nexttrack', () => $('stNext') && $('stNext').click());
    }
    // 読みかけの段落から再開
    const p = st.pos[key(s)] || 0;
    if (p > 0 && p < s.text.length) { mark(p); seek(s.starts[p]); }
  }
  function rateLabel() { $('stRate').textContent = st.rate + '×'; }

  function setTab(t) {
    tab = t;
    const s = list[si], b = $('stBody');
    document.querySelectorAll('.st-tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
    if (t === 'text') {
      b.innerHTML = `<div class="st-note">段落をタップすると、そこから読み上げます。<u>下線</u>をタップすると意味が出ます。</div>
        <div class="st-text">${s.text.map((p, i) => `<p data-p="${i}">${withVocab(p, s.vocab)}</p>`).join('')}</div>${foot(s)}`;
      b.querySelectorAll('p[data-p]').forEach(p => p.onclick = () => jump(+p.dataset.p));
      b.querySelectorAll('u[data-v]').forEach(u => u.onclick = (ev) => { ev.stopPropagation(); gloss(u); });
      $('stDone').onclick = () => { const k = key(s); st.done[k] ? delete st.done[k] : st.done[k] = 1; sv('wb:story', st); doneLabel(s); };
      doneLabel(s);
      if ($('stPrevS')) $('stPrevS').onclick = () => read(si - 1);
      if ($('stNextS')) $('stNextS').onclick = () => read(si + 1);
      if (para >= 0) mark(para);
    } else if (t === 'sum') {
      b.innerHTML = `<ol class="st-sum">${s.sum.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
    } else if (t === 'vocab') {
      b.innerHTML = s.vocab.map((v, i) => `<div class="st-v"><div class="w">${esc(v.w)}<button data-s="${i}" aria-label="例文を聞く">🔊</button></div>
        <div class="j">${esc(v.ja)}</div><div class="n">${esc(v.note)}</div><div class="e">例）${esc(v.ex)}</div></div>`).join('');
      b.querySelectorAll('[data-s]').forEach(x => x.onclick = () => {
        au.pause(); speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(s.vocab[+x.dataset.s].ex); u.lang = 'en-AU';   // 本文の音声（Karen）に合わせる
        const kv = speechSynthesis.getVoices().find(v => /^Karen/.test(v.name)); if (kv) u.voice = kv;
        u.rate = 0.9 * st.rate; speechSynthesis.speak(u);
      });
    } else if (t === 'quiz') quiz(s, b);
    else b.innerHTML = `<img class="st-page" src="data:image/jpeg;base64,${s.page}" alt="原本のページ">`;
    const tabs = document.querySelector('.st-tabs'), main = document.querySelector('main');
    if (t !== 'text' && main.scrollTop > tabs.offsetTop) main.scrollTop = tabs.offsetTop;
  }
  const foot = () => `<div class="st-foot"><button id="stDone"></button><div class="r">
      ${si > 0 ? '<button id="stPrevS">← 前のお話</button>' : ''}${si < list.length - 1 ? '<button id="stNextS">次のお話 →</button>' : ''}</div></div>`;
  function doneLabel(s) { const d = st.done[key(s)]; $('stDone').textContent = d ? '✓ 読了' : '読み終わった'; $('stDone').classList.toggle('on', !!d); }

  // 重要表現に下線（各表現は最初に出てきた1か所）
  function withVocab(p, vocab) {
    const hits = vocab.map((v, i) => ({ i, at: p.indexOf(v.m), len: v.m.length })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at);
    let h = '', k = 0;
    hits.forEach(x => {
      if (x.at < k) return;
      h += esc(p.slice(k, x.at)) + `<u data-v="${x.i}">${esc(p.slice(x.at, x.at + x.len))}</u>`; k = x.at + x.len;
    });
    return h + esc(p.slice(k));
  }
  function gloss(u) {
    const p = u.closest('p'), old = p.nextElementSibling, same = old && old.classList.contains('st-g') && old.dataset.v === u.dataset.v;
    document.querySelectorAll('.st-g').forEach(x => x.remove());
    if (same) return;
    const v = list[si].vocab[+u.dataset.v], d = document.createElement('div');
    d.className = 'st-g'; d.dataset.v = u.dataset.v;
    d.innerHTML = `<b>${esc(v.w)}</b>　${esc(v.ja)}<div>${esc(v.note)}</div>`;
    d.onclick = () => d.remove();
    p.after(d);
  }

  function quiz(s, b) {
    b.innerHTML = s.quiz.map((q, i) => {
      const o = q.c.map((c, k) => [c, k]);
      for (let k = o.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [o[k], o[r]] = [o[r], o[k]]; }
      return `<div class="st-q" data-q="${i}"><div class="tq-q"><b>${i + 1}.</b> ${esc(q.q)}</div>
        <div class="tq-choices">${o.map(x => `<button class="tq-c" data-k="${x[1]}">${esc(x[0])}</button>`).join('')}</div><div class="tq-exp"></div></div>`;
    }).join('');
    b.querySelectorAll('.st-q').forEach(d => {
      const q = s.quiz[+d.dataset.q];
      d.querySelectorAll('.tq-c').forEach(x => x.onclick = () => {
        const ok = +x.dataset.k === q.a;
        d.querySelectorAll('.tq-c').forEach(y => { y.disabled = true; if (+y.dataset.k === q.a) y.classList.add('ok'); });
        if (!ok) x.classList.add('ng');
        d.querySelector('.tq-exp').innerHTML = `<div class="tq-res ${ok ? 'ok' : 'ng'}">${ok ? '⭕ 正解' : '❌ 不正解'}</div><div class="tq-et">${esc(q.exp)}</div>`;
      });
    });
  }

  /* ---------- 読み上げ ---------- */
  function seek(t) {
    if (au.readyState >= 1) au.currentTime = t;
    else au.addEventListener('loadedmetadata', () => { au.currentTime = t; }, { once: true });
  }
  function toggle() {
    if (!au.paused) { au.pause(); return; }
    speechSynthesis.cancel();
    au.play().catch(() => {});
  }
  function jump(i) {
    speechSynthesis.cancel();
    mark(i); seek(list[si].starts[i]);
    au.play().catch(() => {});
  }
  function mark(i) {
    if (i !== para) { para = i; st.pos[key(list[si])] = i; sv('wb:story', st); }
    if (tab !== 'text') return;
    document.querySelectorAll('.st-text p').forEach(p => p.classList.toggle('on', +p.dataset.p === i));
    const p = document.querySelector('.st-text p.on');
    if (p) p.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  au.addEventListener('timeupdate', () => {
    if (view !== 'read' || au.paused || au.seeking) return;
    const s = list[si]; let i = -1;
    while (i + 1 < s.starts.length && s.starts[i + 1] <= au.currentTime + 0.05) i++;
    if (i >= 0 && i !== para) mark(i);
  });
  const icon = () => { if ($('stPlay')) $('stPlay').textContent = au.paused ? '▶' : '⏸'; };
  au.addEventListener('play', icon); au.addEventListener('pause', icon);
  au.addEventListener('ended', () => {
    icon();
    if (view !== 'read') return;
    const s = list[si], k = key(s);
    st.done[k] = 1; delete st.pos[k]; sv('wb:story', st); para = -1; au.currentTime = 0;
    document.querySelectorAll('.st-text p.on').forEach(p => p.classList.remove('on'));
    if ($('stDone')) doneLabel(s);
  });
  function stop() { au.pause(); if (window.speechSynthesis) speechSynthesis.cancel(); }

  /* ---------- 戻る（ヘッダー） ---------- */
  function back() {
    if (view === 'read') { open(); return true; }
    stop(); show(null);
    return false;   // ホームへの戻りは app.js 側で処理
  }
  const summary = () => meta.length ? `${meta.reduce((n, p) => n + p.n, 0)}話` : '';

  return { open, back, summary, isOpen: () => !!view };
})();
