'use strict';
/* ===== データ ===== */
const KEY = 'kakeibo-v1';
const COLORS = ['#e0604f','#f0a33a','#e8c547','#8cc152','#2f9e7a','#3bafda','#4a6bd6','#967adc','#d770ad','#a0826d','#8a8a86','#5d9cec'];
const DEFAULT = () => ({
  version: 1,
  entries: [],   // {id,date,type:'out'|'in',amount,cat,memo,fixedId?}
  cats: {
    out: ['食費','日用品','交通費','交際費','趣味','衣服','美容','医療','通信費','住居費','光熱費','その他']
      .map((n,i)=>({name:n,color:COLORS[i%COLORS.length]})),
    in: ['給料','賞与','臨時収入','その他'].map((n,i)=>({name:n,color:COLORS[(i+4)%COLORS.length]})),
  },
  fixed: [],     // {id,type,amount,cat,memo,day,start:'YYYY-MM',end:'YYYY-MM'|'',done:['YYYY-MM']}
  lastBackup: 0,
});
let S;
function load(){
  try{ S = JSON.parse(localStorage.getItem(KEY)) || DEFAULT(); }catch(e){ S = DEFAULT(); }
  const d = DEFAULT();
  for (const k in d) if (S[k] === undefined) S[k] = d[k];
}
function save(){ localStorage.setItem(KEY, JSON.stringify(S)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

/* ===== 日付・表示 ===== */
const pad = n => String(n).padStart(2,'0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const ym = s => s.slice(0,7);
const addMonth = (m, k) => { const [y,mo] = m.split('-').map(Number); const d = new Date(y, mo-1+k, 1); return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; };
const addDay = (s, k) => { const [y,m,d] = s.split('-').map(Number); return ymd(new Date(y, m-1, d+k)); };
const daysIn = m => { const [y,mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const WD = ['日','月','火','水','木','金','土'];
const dateLabel = s => { const [y,m,d] = s.split('-').map(Number); return `${m}月${d}日(${WD[new Date(y,m-1,d).getDay()]})`; };
const monthLabel = m => { const [y,mo] = m.split('-'); return `${y}年${Number(mo)}月`; };
const yen = n => '¥' + Number(n).toLocaleString('ja-JP');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const catColor = (type, name) => (S.cats[type].find(c => c.name === name) || {}).color || '#bbb';
const $ = s => document.querySelector(s);
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(()=>t.classList.remove('show'), 1600); }

/* ===== 固定収支の自動登録 ===== */
function applyFixed(){
  const today = todayStr(), cur = ym(today);
  let added = 0;
  for (const f of S.fixed){
    let m = f.start;
    while (m <= cur && (!f.end || m <= f.end)){
      if (!f.done.includes(m)){
        const date = `${m}-${pad(Math.min(f.day, daysIn(m)))}`;
        if (date > today) break;
        S.entries.push({id:uid(), date, type:f.type, amount:f.amount, cat:f.cat, memo:f.memo, fixedId:f.id});
        f.done.push(m); added++;
      }
      m = addMonth(m, 1);
    }
  }
  if (added) save();
  return added;
}

/* ===== 画面状態 ===== */
let tab = 'input';
let month = ym(todayStr());
let reportType = 'out';
let form = newForm();
function newForm(type){ type = type || 'out'; return {id:null, type, date:todayStr(), amount:'', cat:S ? S.cats[type][0]?.name : '', memo:''}; }

function go(t){ tab = t; render(); window.scrollTo(0,0); }
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  if (b.dataset.tab === 'input' && tab !== 'input') form = form.id ? newForm() : form;
  go(b.dataset.tab);
});

function render(){
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').style.paddingBottom = '';
  document.body.classList.remove('typing');
  ({input:renderInput, list:renderList, report:renderReport, settings:renderSettings})[tab]();
}

/* ===== 入力 ===== */
function renderInput(){
  const editing = !!form.id;
  // 支出/収入の切替はヘッダーに置き、下の電卓と重ならないよう縦を節約
  $('#top').innerHTML = `${editing ? '<b>編集</b>' : ''}<div class="seg" id="type" style="flex:1">
        <button data-v="out" class="out ${form.type==='out'?'on':''}">支出</button>
        <button data-v="in" class="in ${form.type==='in'?'on':''}">収入</button></div>${editing ? '<button class="mini" id="cancel">キャンセル</button>' : ''}`;
  const days = S.lastBackup ? Math.floor((Date.now() - S.lastBackup)/864e5) : null;
  const needBk = S.entries.length > 0 && (days === null || days >= 30);
  $('#view').innerHTML = `
    ${needBk ? `<div class="banner">${days === null ? 'まだバックアップがありません' : `最後のバックアップから${days}日たちました`}。設定 → バックアップ から保存しておきましょう。</div>` : ''}
    <div class="card">
      <div class="datebar">
        <button id="prevD">‹</button>
        <input type="date" id="date" value="${form.date}">
        <button id="nextD">›</button>
      </div>
      <div class="row" style="margin-top:4px"><label>メモ</label><input id="memo" placeholder="未入力" value="${esc(form.memo)}" maxlength="60"></div>
    </div>
    <div class="card cats-card">
      <div class="cats" id="cats">${S.cats[form.type].map(c => `
        <button data-v="${esc(c.name)}" class="${c.name===form.cat?'on':''}"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</button>`).join('')}
      </div>
    </div>
    <div id="pad">
      <div class="amount ${form.type}" id="amt">${amountHTML()}</div>
      <div class="keypad" id="keys">${KEYS.map(k=>`<button data-k="${k}" class="${KEYCLS[k]||''}">${k}</button>`).join('')}</div>
      <div class="btns">
        ${editing ? '<button class="btn danger" id="del">削除</button>' : ''}
        <button class="btn" id="ok">${editing ? '更新する' : (form.type==='out' ? '支出を入力する' : '収入を入力する')}</button>
      </div>
    </div>`;
  $('#type').onclick = e => { const v = e.target.dataset.v; if (!v || v === form.type) return; form.type = v; form.cat = S.cats[v][0]?.name || ''; renderInput(); };
  $('#date').onchange = e => form.date = e.target.value || todayStr();
  $('#prevD').onclick = () => { form.date = addDay(form.date,-1); $('#date').value = form.date; };
  $('#nextD').onclick = () => { form.date = addDay(form.date, 1); $('#date').value = form.date; };
  $('#memo').oninput = e => form.memo = e.target.value;
  // メモ入力中はiPhoneのキーボードと重ならないよう電卓を隠す
  $('#memo').onfocus = () => document.body.classList.add('typing');
  $('#memo').onblur = () => document.body.classList.remove('typing');
  $('#memo').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  // 固定パネルの高さ分だけ下に余白を取り、上の項目が隠れないようにする
  const fit = () => { const p = $('#pad'); if (p) $('#view').style.paddingBottom = (p.offsetHeight + 70) + 'px'; };
  fit(); requestAnimationFrame(fit);
  $('#cats').onclick = e => { const b = e.target.closest('button'); if (!b) return; form.cat = b.dataset.v;
    document.querySelectorAll('#cats button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#keys').onclick = e => {
    const k = e.target.closest('button')?.dataset.k; if (!k) return;
    pressKey(k);
    $('#amt').innerHTML = amountHTML();
  };
  $('#ok').onclick = submit;
  if (editing){
    $('#cancel').onclick = () => { form = newForm(); go('list'); };
    $('#del').onclick = () => {
      if (!confirm('この明細を削除しますか？')) return;
      S.entries = S.entries.filter(x => x.id !== form.id); save(); form = newForm(); toast('削除しました'); go('list');
    };
  }
}
/* ===== 電卓 ===== */
const KEYS = ['C','÷','×','⌫', '7','8','9','−', '4','5','6','+', '1','2','3','=', '0','00'];
const KEYCLS = {'C':'fn','⌫':'fn','÷':'op','×':'op','−':'op','+':'op','=':'eq','0':'zero'};
const isOp = c => '+−×÷'.includes(c);
// 式を計算（×÷を先に）。結果は円単位に四捨五入。式が不完全なら末尾の演算子は無視
function calc(expr){
  const t = (expr || '').match(/\d+|[+−×÷]/g) || [];
  while (t.length && isOp(t[t.length-1])) t.pop();
  if (!t.length) return 0;
  const st = [Number(t[0])];
  for (let i = 1; i < t.length; i += 2){
    const op = t[i], n = Number(t[i+1]);
    if (op === '×') st.push(st.pop() * n);
    else if (op === '÷') st.push(n === 0 ? NaN : st.pop() / n);
    else st.push(op === '+' ? n : -n);
  }
  const r = Math.round(st.reduce((a,b)=>a+b, 0));
  return Number.isFinite(r) ? r : NaN;
}
function pressKey(k){
  let x = form.amount;
  const last = x.slice(-1), seg = (x.match(/\d+$/) || [''])[0];
  if (k === 'C') x = '';
  else if (k === '⌫') x = x.slice(0, -1);
  else if (k === '=') {
    const r = calc(x);
    if (Number.isNaN(r)) { toast('0では割れません'); return; }
    if (r < 0) toast('計算結果がマイナスです');
    x = r > 0 ? String(r) : '';
  }
  else if (isOp(k)) { if (!x) return; x = isOp(last) ? x.slice(0, -1) + k : x + k; }
  else { // 数字
    if (seg === '' && k === '00') return;
    if (seg === '0') x = x.slice(0, -1);
    if (seg.length + k.length > 9) return;
    x += k;
  }
  form.amount = x;
}
function amountHTML(){
  const x = form.amount;
  if (/[+−×÷]/.test(x)) {
    const r = calc(x);
    let s = x.replace(/\d+/g, n => Number(n).toLocaleString('ja-JP'));
    if (s.length > 34) s = '…' + s.slice(-33); // 長い式は末尾を表示
    return `<div class="expr">${esc(s)}</div>
      <small>= ¥</small>${Number.isNaN(r) ? '—' : r.toLocaleString('ja-JP')}`;
  }
  return `<small>¥</small>${x ? Number(x).toLocaleString('ja-JP') : '0'}`;
}

function submit(){
  const amount = calc(form.amount);
  if (Number.isNaN(amount)){ toast('0では割れません'); return; }
  if (amount <= 0){ toast('金額を入力してください'); return; }
  if (!form.cat){ toast('カテゴリを選んでください'); return; }
  const data = {date:form.date, type:form.type, amount, cat:form.cat, memo:form.memo.trim()};
  if (form.id){
    Object.assign(S.entries.find(x => x.id === form.id), data);
    save(); toast('更新しました'); month = ym(form.date); form = newForm(); go('list');
  } else {
    S.entries.push({id:uid(), ...data}); save();
    toast(`${form.type==='out'?'支出':'収入'} ${yen(amount)} を記録しました`);
    form = {...newForm(form.type), date:form.date, cat:form.cat};
    renderInput();
  }
}

/* ===== 明細 ===== */
function monthBar(){
  return `<div class="monthbar"><button id="pm">‹</button><b>${monthLabel(month)}</b><button id="nm">›</button></div>`;
}
function bindMonthBar(){ $('#pm').onclick = () => { month = addMonth(month,-1); render(); }; $('#nm').onclick = () => { month = addMonth(month,1); render(); }; }
function totals(list){
  const o = list.filter(e=>e.type==='out').reduce((a,e)=>a+e.amount,0);
  const i = list.filter(e=>e.type==='in').reduce((a,e)=>a+e.amount,0);
  return {o, i};
}
function sumCard(list){
  const {o,i} = totals(list);
  return `<div class="card sum3">
    <div><span>収入</span><b class="c-in">${yen(i)}</b></div>
    <div><span>支出</span><b class="c-out">${yen(o)}</b></div>
    <div><span>収支</span><b class="${i-o<0?'c-out':''}">${i-o<0?'-':''}${yen(Math.abs(i-o))}</b></div></div>`;
}
function renderList(){
  $('#top').innerHTML = monthBar() + `<button class="mini" id="add">＋</button>`;
  bindMonthBar();
  $('#add').onclick = () => { form = newForm(); if (month !== ym(todayStr())) form.date = `${month}-01`; go('input'); };
  const list = S.entries.filter(e => ym(e.date) === month);
  const days = {};
  for (const e of list) (days[e.date] ||= []).push(e);
  const keys = Object.keys(days).sort().reverse();
  $('#view').innerHTML = sumCard(list) + (keys.length ? keys.map(d => {
    const t = totals(days[d]);
    return `<div class="day"><h3><span>${dateLabel(d)}</span><span>${t.i?`<span class="c-in">+${yen(t.i)}</span> `:''}${t.o?`<span class="c-out">-${yen(t.o)}</span>`:''}</span></h3>
      ${days[d].map(e => `<button class="item" data-id="${e.id}" style="width:100%;text-align:left">
        <span class="dot" style="background:${catColor(e.type,e.cat)}"></span>
        <span class="nm">${esc(e.cat)}${e.fixedId?'<span class="tag">固定</span>':''}${e.memo?`<small>${esc(e.memo)}</small>`:''}</span>
        <span class="am ${e.type==='out'?'c-out':'c-in'}">${e.type==='out'?'-':'+'}${yen(e.amount)}</span></button>`).join('')}</div>`;
  }).join('') : '<div class="empty">この月の記録はありません</div>');
  $('#view').onclick = e => {
    const b = e.target.closest('.item[data-id]'); if (!b) return;
    const x = S.entries.find(v => v.id === b.dataset.id);
    form = {id:x.id, type:x.type, date:x.date, amount:String(x.amount), cat:x.cat, memo:x.memo||''};
    go('input');
  };
}

/* ===== レポート ===== */
function renderReport(){
  $('#top').innerHTML = monthBar();
  bindMonthBar();
  $('#view').onclick = null;
  const list = S.entries.filter(e => ym(e.date) === month);
  const sel = list.filter(e => e.type === reportType);
  const by = {};
  for (const e of sel) by[e.cat] = (by[e.cat]||0) + e.amount;
  const rows = Object.entries(by).sort((a,b)=>b[1]-a[1]);
  const total = rows.reduce((a,r)=>a+r[1],0);
  // ドーナツ
  const R = 70, C = 2*Math.PI*R; let off = 0;
  const arcs = rows.map(([n,v]) => { const len = v/total*C; const s = `<circle r="${R}" cx="100" cy="100" fill="none" stroke="${catColor(reportType,n)}" stroke-width="34"
     stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`; off += len; return s; }).join('');
  // 過去6か月の推移
  const months = [...Array(6)].map((_,i)=>addMonth(month, i-5));
  const mt = months.map(m => totals(S.entries.filter(e=>ym(e.date)===m)));
  const mx = Math.max(1, ...mt.map(t=>Math.max(t.o,t.i)));
  $('#view').innerHTML = sumCard(list) + `
    <div class="seg" id="rt" style="margin-bottom:10px">
      <button data-v="out" class="out ${reportType==='out'?'on':''}">支出</button>
      <button data-v="in" class="in ${reportType==='in'?'on':''}">収入</button></div>
    <div class="card">${total ? `
      <div class="donut"><svg width="200" height="200" viewBox="0 0 200 200">${arcs}
        <text x="100" y="94" text-anchor="middle" font-size="12" fill="#8a8a86">${reportType==='out'?'支出':'収入'}合計</text>
        <text x="100" y="116" text-anchor="middle" font-size="18" font-weight="700" fill="#2b2b2b">${yen(total)}</text></svg></div>
      <div class="legend">${rows.map(([n,v]) => `<div class="item" style="border-bottom:1px solid var(--line)">
        <span class="dot" style="background:${catColor(reportType,n)}"></span>
        <span class="nm">${esc(n)}<div class="bar"><i style="width:${v/total*100}%;background:${catColor(reportType,n)}"></i></div></span>
        <span style="color:var(--sub);font-size:13px;width:44px;text-align:right">${Math.round(v/total*100)}%</span>
        <span class="am">${yen(v)}</span></div>`).join('')}</div>` : '<div class="empty">データがありません</div>'}
    </div>
    <div class="sec">過去6か月の推移</div>
    <div class="card"><svg width="100%" viewBox="0 0 320 150">
      ${mt.map((t,i)=>{ const x = 14 + i*52, hi = t.i/mx*110, ho = t.o/mx*110;
        return `<rect x="${x}" y="${120-hi}" width="18" height="${hi}" rx="3" fill="#2f9e7a"/>
                <rect x="${x+20}" y="${120-ho}" width="18" height="${ho}" rx="3" fill="#e0604f"/>
                <text x="${x+19}" y="138" text-anchor="middle" font-size="11" fill="${months[i]===month?'#2b2b2b':'#8a8a86'}">${Number(months[i].slice(5))}月</text>`; }).join('')}
      <line x1="8" y1="120" x2="316" y2="120" stroke="#e6e6e2"/></svg>
      <div class="note" style="text-align:center"><span class="c-in">■</span> 収入　<span class="c-out">■</span> 支出</div></div>`;
  $('#rt').onclick = e => { const v = e.target.dataset.v; if (v){ reportType = v; renderReport(); } };
}

/* ===== 設定 ===== */
function renderSettings(){
  $('#top').innerHTML = '<h1>その他</h1>';
  $('#view').onclick = null;
  const bk = S.lastBackup ? new Date(S.lastBackup).toLocaleDateString('ja-JP') : 'なし';
  $('#view').innerHTML = `
    <div class="sec">固定収支（毎月自動で記録）</div>
    <div class="list">${S.fixed.map(f => `<button class="item" data-fx="${f.id}">
        <span class="dot" style="background:${catColor(f.type,f.cat)}"></span>
        <span class="nm">${esc(f.cat)}${f.memo?`・${esc(f.memo)}`:''}<small>毎月${f.day}日${f.end?`（${monthLabel(f.end)}まで）`:''}</small></span>
        <span class="am ${f.type==='out'?'c-out':'c-in'}">${f.type==='out'?'-':'+'}${yen(f.amount)}</span><span class="chev">›</span></button>`).join('')}
      <button class="item" id="addFx" style="color:var(--accent);font-weight:700">＋ 固定収支を追加</button></div>
    <div class="note">家賃・給料・サブスクなど。指定日になると自動で明細に追加されます（アプリを開いたときに反映）。</div>

    <div class="sec">カテゴリ</div>
    <div class="list">
      <button class="item" data-cat="out"><span class="nm">支出カテゴリ<small>${S.cats.out.length}件</small></span><span class="chev">›</span></button>
      <button class="item" data-cat="in"><span class="nm">収入カテゴリ<small>${S.cats.in.length}件</small></span><span class="chev">›</span></button></div>

    <div class="sec">バックアップ（最終: ${bk}）</div>
    <div class="list">
      <button class="item" id="exp"><span class="nm">バックアップを保存<small>ファイルに書き出し → iCloud / Googleドライブ等に保存</small></span><span class="chev">›</span></button>
      <button class="item" id="imp"><span class="nm">バックアップから復元<small>機種変更したらここから読み込み</small></span><span class="chev">›</span></button>
      <button class="item" id="csv"><span class="nm">CSVで書き出し<small>Excel・スプレッドシート用</small></span><span class="chev">›</span></button></div>
    <input type="file" id="file" accept=".json,application/json" hidden>

    <div class="sec">Googleドライブ自動同期</div>
    <div class="list"><div class="item"><span class="nm">準備中<small>使うGoogleアカウントが決まったら設定します</small></span></div></div>

    <div class="note">データはこのスマホの中だけに保存され、外部には送信されません。<br>明細 ${S.entries.length}件</div>`;
  $('#addFx').onclick = () => fixedDialog();
  document.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => fixedDialog(S.fixed.find(f => f.id === b.dataset.fx)));
  document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => catDialog(b.dataset.cat));
  $('#exp').onclick = exportJSON;
  $('#csv').onclick = exportCSV;
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = importJSON;
}

/* 固定収支ダイアログ */
function fixedDialog(f){
  const isNew = !f;
  const d = f ? {...f} : {type:'out', amount:'', cat:S.cats.out[0]?.name, memo:'', day:Number(todayStr().slice(8)), start:ym(todayStr()), end:''};
  const dlg = $('#dlg');
  const draw = () => {
    dlg.innerHTML = `<h2>${isNew?'固定収支を追加':'固定収支を編集'}</h2>
      <div class="seg" id="ft" style="margin-bottom:10px">
        <button data-v="out" class="out ${d.type==='out'?'on':''}">支出</button><button data-v="in" class="in ${d.type==='in'?'on':''}">収入</button></div>
      <div class="row"><label>金額</label><input id="fa" type="number" inputmode="numeric" value="${d.amount}" placeholder="0"></div>
      <div class="row"><label>カテゴリ</label><select id="fc">${S.cats[d.type].map(c=>`<option ${c.name===d.cat?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="row"><label>メモ</label><input id="fm" value="${esc(d.memo)}" placeholder="例: 家賃、Netflix"></div>
      <div class="row"><label>毎月</label><select id="fd">${[...Array(31)].map((_,i)=>`<option value="${i+1}" ${i+1==d.day?'selected':''}>${i+1}日${i+1===31?'（月末）':''}</option>`).join('')}</select></div>
      <div class="row"><label>開始</label><input id="fs" type="month" value="${d.start}" ${isNew?'':'disabled'}></div>
      <div class="row"><label>終了</label><input id="fe" type="month" value="${d.end||''}"></div>
      <div class="note">${isNew?'開始月が過去の場合、過去の分もまとめて記録されます。':'変更はこれから記録される分に反映されます。'}月末より日数が少ない月は月末に記録します。</div>
      <div class="btns">${isNew?'':'<button class="btn danger" id="fdel">削除</button>'}<button class="btn sub" id="fx">閉じる</button><button class="btn" id="fok">保存</button></div>`;
    const sync = () => { d.amount = $('#fa').value; d.cat = $('#fc').value; d.memo = $('#fm').value; d.day = Number($('#fd').value); d.start = $('#fs').value; d.end = $('#fe').value; };
    $('#ft').onclick = e => { const v = e.target.dataset.v; if (!v) return; sync(); d.type = v; d.cat = S.cats[v][0]?.name; draw(); };
    $('#fx').onclick = () => dlg.close();
    $('#fok').onclick = () => {
      sync();
      const amount = Number(d.amount);
      if (!amount || amount < 0){ toast('金額を入力してください'); return; }
      if (!d.start){ toast('開始月を選んでください'); return; }
      if (d.end && d.end < d.start){ toast('終了月が開始月より前です'); return; }
      const v = {type:d.type, amount, cat:d.cat, memo:d.memo.trim(), day:d.day, start:d.start, end:d.end||''};
      if (isNew) S.fixed.push({id:uid(), ...v, done:[]}); else Object.assign(f, v);
      save(); const n = applyFixed(); dlg.close(); renderSettings();
      toast(n ? `保存しました（${n}件を明細に記録）` : '保存しました');
    };
    if (!isNew) $('#fdel').onclick = () => {
      if (!confirm('この固定収支を削除しますか？\n（すでに記録された明細は残ります）')) return;
      S.fixed = S.fixed.filter(x => x.id !== f.id); save(); dlg.close(); renderSettings(); toast('削除しました');
    };
  };
  draw(); dlg.showModal();
}

/* カテゴリダイアログ */
function catDialog(type){
  const dlg = $('#dlg');
  const draw = () => {
    dlg.innerHTML = `<h2>${type==='out'?'支出':'収入'}カテゴリ</h2>
      <div class="list">${S.cats[type].map((c,i)=>`<div class="item" style="background:#f8f8f6">
        <input type="color" value="${c.color}" data-col="${i}" style="width:28px;height:28px;border:0;padding:0;background:none">
        <span class="nm">${esc(c.name)}</span>
        <button class="mini" data-up="${i}" ${i===0?'disabled style="opacity:.3"':''}>↑</button>
        <button class="mini" data-ren="${i}">名前</button>
        <button class="mini" data-del="${i}" style="color:var(--out)">削除</button></div>`).join('')}</div>
      <div class="btns"><button class="btn sub" id="cadd">＋ 追加</button><button class="btn" id="cx">完了</button></div>`;
  };
  draw();
  dlg.onclick = e => {
    const t = e.target, c = S.cats[type];
    if (t.id === 'cx'){ dlg.close(); dlg.onclick = null; renderSettings(); return; }
    if (t.id === 'cadd'){
      const n = (prompt('カテゴリ名') || '').trim(); if (!n) return;
      if (c.some(x=>x.name===n)){ toast('同じ名前があります'); return; }
      c.push({name:n, color:COLORS[c.length % COLORS.length]});
    } else if (t.dataset.up){ const i = +t.dataset.up; [c[i-1], c[i]] = [c[i], c[i-1]]; }
    else if (t.dataset.ren){
      const i = +t.dataset.ren, old = c[i].name;
      const n = (prompt('新しい名前', old) || '').trim(); if (!n || n === old) return;
      if (c.some(x=>x.name===n)){ toast('同じ名前があります'); return; }
      c[i].name = n;
      S.entries.forEach(e => { if (e.type===type && e.cat===old) e.cat = n; });
      S.fixed.forEach(f => { if (f.type===type && f.cat===old) f.cat = n; });
    } else if (t.dataset.del){
      const i = +t.dataset.del;
      if (c.length <= 1){ toast('最低1つは必要です'); return; }
      if (!confirm(`「${c[i].name}」を削除しますか？\n（過去の明細はそのまま残ります）`)) return;
      c.splice(i,1);
    } else return;
    save(); draw();
  };
  dlg.onchange = e => { const i = e.target.dataset.col; if (i !== undefined){ S.cats[type][+i].color = e.target.value; save(); } };
  dlg.addEventListener('close', () => { dlg.onclick = null; dlg.onchange = null; if (tab==='settings') renderSettings(); }, {once:true});
  dlg.showModal();
}

/* ===== バックアップ ===== */
async function shareOrDownload(name, text, mime){
  const file = new File([text], name, {type:mime});
  if (navigator.canShare && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file], title:name}); return true; }
    catch(e){ if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return true;
}
async function exportJSON(){
  const stamp = todayStr().replace(/-/g,'');
  const ok = await shareOrDownload(`kakeibo-backup-${stamp}.json`, JSON.stringify(S), 'application/json');
  if (ok){ S.lastBackup = Date.now(); save(); renderSettings(); toast('バックアップしました'); }
}
function exportCSV(){
  const q = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const rows = [['日付','区分','カテゴリ','金額','メモ','固定']].concat(
    [...S.entries].sort((a,b)=>a.date<b.date?-1:1).map(e => [e.date, e.type==='out'?'支出':'収入', e.cat, e.amount, e.memo, e.fixedId?'固定':'']));
  shareOrDownload(`kakeibo-${todayStr().replace(/-/g,'')}.csv`, '﻿' + rows.map(r=>r.map(q).join(',')).join('\r\n'), 'text/csv');
}
function importJSON(e){
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    let d;
    try{ d = JSON.parse(r.result); }catch(_){ alert('ファイルを読み込めませんでした'); return; }
    if (!d || !Array.isArray(d.entries) || !d.cats){ alert('家計簿のバックアップファイルではありません'); return; }
    if (!confirm(`バックアップ（明細${d.entries.length}件）で、今のデータを置き換えます。よろしいですか？`)) return;
    localStorage.setItem(KEY, JSON.stringify(d)); load(); // load() が欠けた項目を補う
    applyFixed(); toast('復元しました'); renderSettings();
  };
  r.readAsText(f);
}

/* ===== 起動 ===== */
load();
form = newForm();
applyFixed();
render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
document.addEventListener('visibilitychange', () => { if (!document.hidden && applyFixed()) render(); });
