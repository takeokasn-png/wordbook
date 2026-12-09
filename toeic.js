'use strict';
/* TOEIC 練習問題
   問題データは公開サイトに置かず、スマホでファイルを読み込んで端末内(localStorage)にだけ保存する。 */
const TOEIC = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => (s || '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const L = 'ABCD';
  const ld = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  let packs = ld('wb:toeic', []);      // [{id,title,sets:[{id,part,title,docs,qs:[{n,q,c,a,exp}]}]}]
  let res = ld('wb:toeicRes', {});     // {packId: {n: {ok, pick}}}
  let view = null;                     // null | 'menu' | 'quiz'
  let pack = null, queue = [], qi = 0, answered = false, sessionOk = 0, sessionDone = 0, mode = '';
  let picks = {};                      // このセッションでの解答 {qi: 選んだ番号}
  let pos = ld('wb:toeicPos', {});     // 途中再開用 {packId: {mode, ns:[問題番号], qi, picks}}

  const allQs = (p) => p.sets.flatMap((s, si) => s.qs.map((q, k) => ({ si, k, n: q.n, part: s.part })));
  const R = (p) => res[p.id] || (res[p.id] = {});

  function show(v) {
    view = v;
    $('home').style.display = v ? 'none' : 'block';
    $('toeicView').style.display = v ? 'block' : 'none';
    $('backBtn').style.display = v ? 'block' : 'none';
    document.querySelector('main').scrollTop = 0;
  }

  /* ---------- メニュー ---------- */
  function open() { show('menu'); $('title').textContent = 'TOEIC 練習問題'; renderMenu(); }

  function renderMenu() {
    const box = $('toeicView');
    let h = '';
    if (!packs.length) {
      h += `<div class="tq-empty">
        <p>問題データがまだありません。</p>
        <p class="tq-note">Macから送った問題ファイル（.json）を読み込んでください。<br>データはこのスマホの中にだけ保存され、ネットには公開されません。</p>
      </div>`;
    }
    packs.forEach((p, pi) => {
      const r = R(p), qs = allQs(p);
      const done = qs.filter(x => r[x.n]).length, ok = qs.filter(x => r[x.n] && r[x.n].ok).length;
      const cnt = (f) => qs.filter(f).length;
      const btn = (m, label, n) => `<button class="tq-mode" data-p="${pi}" data-m="${m}" ${n ? '' : 'disabled'}>${label}<span>${n}問</span></button>`;
      const ps = pos[p.id];
      h += `<div class="tq-pack">
        <div class="tq-ph"><div class="t">📝 ${esc(p.title)}</div>
          <div class="s">解答 ${done}/${qs.length}問${done ? `　正解率 ${Math.round(ok / done * 100)}%` : ''}</div></div>
        ${ps ? `<button class="tq-resume" data-resume="${pi}">▶ 続きから再開<span>${MODE_NAME[ps.mode] || ps.mode}・${ps.qi + 1} / ${ps.ns.length}問目</span></button>` : ''}
        <div class="tq-modes">
          ${btn('p5', 'Part 5 短文穴埋め', cnt(x => x.part === 5))}
          ${btn('p6', 'Part 6 長文穴埋め', cnt(x => x.part === 6))}
          ${btn('p7', 'Part 7 読解', cnt(x => x.part === 7))}
          ${btn('all', '全問 通し', qs.length)}
          ${btn('new', 'まだ解いていない問題', cnt(x => !r[x.n]))}
          ${btn('ng', '間違えた問題', cnt(x => r[x.n] && !r[x.n].ok))}
        </div>
        <div class="tq-sub"><button class="lnk" data-reset="${pi}">記録をリセット</button><button class="lnk" data-del="${pi}">この問題集を削除</button></div>
      </div>`;
    });
    h += `<label class="tq-import">📂 問題ファイルを読み込む<input type="file" id="tqFile" accept=".json,.txt,application/json,text/plain" hidden></label>`;
    box.innerHTML = h;
    box.querySelectorAll('.tq-mode').forEach(b => b.onclick = () => {
      const p = packs[+b.dataset.p];
      if (pos[p.id] && !confirm('途中の続きがあります。新しく始めると続きは消えますが、いいですか？')) return;
      start(+b.dataset.p, b.dataset.m);
    });
    box.querySelectorAll('[data-resume]').forEach(b => b.onclick = () => resume(+b.dataset.resume));
    box.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
      if (confirm('この問題集の解答記録を消しますか？')) { const id = packs[+b.dataset.reset].id; delete res[id]; delete pos[id]; sv('wb:toeicRes', res); sv('wb:toeicPos', pos); renderMenu(); }
    });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const p = packs[+b.dataset.del];
      if (confirm(`「${p.title}」をこのスマホから削除しますか？（もう一度読み込めば戻せます）`)) {
        delete pos[p.id]; sv('wb:toeicPos', pos);
        packs.splice(+b.dataset.del, 1); sv('wb:toeic', packs); renderMenu();
      }
    });
    $('tqFile').onchange = importFile;
  }

  async function importFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.type !== 'toeic-pack' || !Array.isArray(d.sets)) throw new Error('形式が違います');
      packs = packs.filter(p => p.id !== d.id);
      packs.push({ id: d.id, title: d.title, sets: d.sets });
      if (!sv('wb:toeic', packs)) throw new Error('保存できませんでした（容量不足）');
      alert(`「${d.title}」を読み込みました（${allQs(d).length}問）`);
    } catch (err) { alert('読み込めませんでした：' + err.message); }
    renderMenu();
  }

  /* ---------- 出題 ---------- */
  const MODE_NAME = { p5: 'Part 5', p6: 'Part 6', p7: 'Part 7', all: '全問', new: '未解答', ng: '間違えた問題' };
  function start(pi, m, list) {
    pack = packs[pi]; mode = m;
    const r = R(pack);
    const f = { p5: x => x.part === 5, p6: x => x.part === 6, p7: x => x.part === 7, all: () => true,
      new: x => !r[x.n], ng: x => r[x.n] && !r[x.n].ok }[m];
    queue = list || allQs(pack).filter(f);
    if (!queue.length) return;
    qi = 0; picks = {}; answered = false;
    enter();
  }

  function enter() {
    show('quiz'); $('title').textContent = `${pack.title.replace(/ Reading$/, '')}・${MODE_NAME[mode] || mode}`;
    savePos(); renderQ();
  }

  // 途中再開
  function savePos() {
    pos[pack.id] = { mode, ns: queue.map(x => x.n), qi, picks };
    sv('wb:toeicPos', pos);
  }
  function resume(pi) {
    pack = packs[pi];
    const ps = pos[pack.id], byN = {};
    allQs(pack).forEach(x => byN[x.n] = x);
    queue = ps.ns.map(n => byN[n]).filter(Boolean);
    if (!queue.length) { delete pos[pack.id]; sv('wb:toeicPos', pos); renderMenu(); return; }
    mode = ps.mode; picks = ps.picks || {}; qi = Math.min(ps.qi, queue.length - 1);
    enter();
  }
  function tally() {
    sessionDone = 0; sessionOk = 0;
    for (const k in picks) {
      const it = queue[k]; if (!it) continue;
      sessionDone++; if (picks[k] === pack.sets[it.si].qs[it.k].a) sessionOk++;
    }
  }

  // 本文：[131] などの空所・[1]〜[4]の挿入位置を見やすく
  function passageHtml(text, cur) {
    return esc(text).replace(/\[(\d{1,3})\]/g, (m, n) =>
      `<span class="tq-blank${+n === cur ? ' cur' : ''}">${n.length === 3 ? '(' + n + ')' : '[' + n + ']'}</span>`);
  }

  function renderQ() {
    const it = queue[qi], set = pack.sets[it.si], q = set.qs[it.k];
    answered = false; tally();
    let h = `<div class="tq-top"><span>${qi + 1} / ${queue.length}</span><span>Part ${set.part}・No.${q.n}</span><span>正解 ${sessionOk}/${sessionDone}</span></div>`;
    if (set.docs.length) {
      h += `<div class="tq-passage">${set.title ? `<div class="tq-st">${esc(set.title)}</div>` : ''}` +
        set.docs.map(d => `<div class="tq-doc">${d.label ? `<div class="tq-dl">${esc(d.label)}</div>` : ''}<div class="tq-dt">${passageHtml(d.text, q.n)}</div></div>`).join('') +
        `</div>`;
    }
    h += `<div class="tq-q"><b>${q.n}.</b> ${q.q ? esc(q.q).replace(/-------/g, '<span class="tq-blank cur">-------</span>').replace(/\n/g, '<br>') : '本文の空所 (' + q.n + ') に入るものは？'}</div>
      <div class="tq-choices">${q.c.map((c, i) => `<button class="tq-c" data-i="${i}"><b>(${L[i]})</b> ${esc(c)}</button>`).join('')}</div>
      <div class="tq-exp" id="tqExp"></div>
      <div class="tq-nav"><button id="tqPrev" ${qi ? '' : 'disabled'}>← 前へ</button><button id="tqNext">${qi + 1 < queue.length ? '次へ →' : '結果を見る'}</button></div>`;
    const box = $('toeicView');
    box.innerHTML = h;
    box.querySelectorAll('.tq-c').forEach(b => b.onclick = () => choose(+b.dataset.i));
    $('tqNext').onclick = next;
    $('tqPrev').onclick = prev;
    if (picks[qi] !== undefined) showAnswer(picks[qi], false);
    // 同じ本文の続きなら本文の位置はそのまま、新しい本文なら先頭へ
    const pv = queue[qi - 1];
    if (!pv || pv.si !== it.si) document.querySelector('main').scrollTop = 0;
    else { const qq = box.querySelector('.tq-q'); if (qq) qq.scrollIntoView({ block: 'nearest' }); }
  }

  function choose(i) {
    if (answered) return;
    const it = queue[qi], q = pack.sets[it.si].qs[it.k];
    R(pack)[q.n] = { ok: i === q.a, pick: i };
    sv('wb:toeicRes', res);
    picks[qi] = i; savePos(); tally();
    const top = document.querySelector('.tq-top span:last-child');
    if (top) top.textContent = `正解 ${sessionOk}/${sessionDone}`;
    showAnswer(i, true);
  }

  function showAnswer(i, scroll) {
    answered = true;
    const it = queue[qi], q = pack.sets[it.si].qs[it.k], ok = i === q.a;
    document.querySelectorAll('.tq-c').forEach((b, k) => {
      b.disabled = true;
      if (k === q.a) b.classList.add('ok');
      else if (k === i) b.classList.add('ng');
    });
    $('tqExp').innerHTML = `<div class="tq-res ${ok ? 'ok' : 'ng'}">${ok ? '⭕ 正解' : '❌ 不正解'}　正解は (${L[q.a]})</div>
      <div class="tq-et">${esc(q.exp).replace(/\n/g, '<br>')}</div>`;
    if (scroll) $('tqExp').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function prev() { if (qi > 0) { qi--; savePos(); renderQ(); } }

  function next() {
    if (qi + 1 < queue.length) { qi++; savePos(); renderQ(); return; }
    const left = queue.length - Object.keys(picks).length;
    if (left > 0 && !confirm(`まだ解いていない問題が ${left}問 あります。結果を見ますか？`)) return;
    // 結果（ここで途中再開データは消す）
    tally(); delete pos[pack.id]; sv('wb:toeicPos', pos);
    const wrong = queue.filter((x, k) => picks[k] !== undefined && picks[k] !== pack.sets[x.si].qs[x.k].a);
    const pct = sessionDone ? Math.round(sessionOk / sessionDone * 100) : 0;
    $('toeicView').innerHTML = `<div class="tq-end">
      <div class="big">${sessionOk} / ${sessionDone}</div><div class="s">正解率 ${pct}%</div>
      ${wrong.length ? `<button class="tq-mode" id="tqRetry">間違えた ${wrong.length}問 を解き直す</button>` : '<p>全問正解です 🎉</p>'}
      <button class="tq-mode" id="tqMenu">メニューへ戻る</button></div>`;
    if ($('tqRetry')) $('tqRetry').onclick = () => start(packs.indexOf(pack), mode, wrong);
    $('tqMenu').onclick = () => open();
    document.querySelector('main').scrollTop = 0;
  }

  /* ---------- 戻る（ヘッダー） ---------- */
  function back() {
    if (!view) return false;
    if (view === 'quiz') { open(); return true; }   // 位置は保存済み。メニューの「続きから再開」で戻れる
    show(null);
    return false;   // ホームへの戻りは app.js 側で処理
  }

  function summary() {
    if (!packs.length) return '';
    const n = packs.reduce((s, p) => s + allQs(p).length, 0);
    return `${packs.length}冊・${n}問`;
  }

  return { open, back, summary, isOpen: () => !!view };
})();
