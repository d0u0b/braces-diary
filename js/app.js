import * as db from './db.js';

const APP_VERSION = '1.2.0';
const CATS = {
  brace: { label: '牙套療程', color: 'var(--c-brace)' },
  extra: { label: '額外處置', color: 'var(--c-extra)' },
  consult: { label: '諮詢檢查', color: 'var(--c-consult)' },
};
const PAIN = ['不痛', '微酸', '有點痛', '很痛', '超痛'];
const S = { visits: [], weekly: [], appts: [], settings: {}, tab: 'home', photoUrls: new Map(), storage: null,
  reorder: false, cmp: { a: null, b: null, idx: 0, mode: 'side', pos: 50 } };

/* ---------- 小工具 ---------- */
const $ = s => document.querySelector(s);
const fmt = n => Math.round(n || 0).toLocaleString('en-US');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const WD = '日一二三四五六';
const fmtDT = dt => { const d = new Date(dt); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const items = v => Array.isArray(v.items) && v.items.length ? v.items : [{ category: v.category || 'brace', amount: +v.amount || 0 }];
const vTotal = v => items(v).reduce((t, i) => t + (+i.amount || 0), 0);
const vCat = (v, c) => items(v).filter(i => i.category === c).reduce((t, i) => t + (+i.amount || 0), 0);
const photoUrl = id => S.photoUrls.get(id) || '';

const PEN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>';
const X_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const CHEV = '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/* ---------- 資料讀寫 ---------- */
const STORE = { visits: 'visits', weekly: 'weekly', appts: 'appointments' };

async function loadAll() {
  const [visits, weekly, appts, settings, photos] = await Promise.all([
    db.all('visits'), db.all('weekly'), db.all('appointments'), db.get('settings', 'main'), db.all('photos'),
  ]);
  S.visits = visits; S.weekly = weekly; S.appts = appts;
  const { id, ...rest } = settings || {};
  S.settings = rest;
  for (const url of S.photoUrls.values()) URL.revokeObjectURL(url);
  S.photoUrls = new Map(photos.map(p => [p.id, URL.createObjectURL(p.blob)]));
}
async function put(key, rec) {
  await db.put(STORE[key], rec);
  const a = S[key], i = a.findIndex(x => x.id === rec.id);
  i >= 0 ? (a[i] = rec) : a.push(rec);
  render();
}
async function remove(key, id) {
  await db.del(STORE[key], id);
  S[key] = S[key].filter(x => x.id !== id);
  render();
}
async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  await db.put('settings', { id: 'main', ...S.settings });
  render();
}
async function savePhoto(id, blob) {
  await db.put('photos', { id, blob, createdAt: new Date().toISOString() });
  S.photoUrls.set(id, URL.createObjectURL(blob));
}
async function deletePhoto(id) {
  await db.del('photos', id);
  const u = S.photoUrls.get(id); if (u) URL.revokeObjectURL(u);
  S.photoUrls.delete(id);
}

/* ---------- 統計 ---------- */
function stats() {
  const v = [...S.visits].sort((a, b) => a.date.localeCompare(b.date));
  const sum = c => v.reduce((t, x) => t + (c ? vCat(x, c) : vTotal(x)), 0);
  const start = S.settings.startDate || (v.find(x => vCat(x, 'brace') > 0) || {}).date;
  const now = Date.now();
  const appts = [...S.appts].sort((a, b) => a.dt.localeCompare(b.dt));
  return {
    v, total: sum(), brace: sum('brace'), extra: sum('extra'), consult: sum('consult'), start,
    day: start ? daysBetween(start, todayStr()) + 1 : null,
    upcoming: appts.filter(a => new Date(a.dt).getTime() >= now - 3 * 36e5),
    past: appts.filter(a => new Date(a.dt).getTime() < now - 3 * 36e5),
  };
}
function backupAge() {
  const last = S.settings.lastExport;
  return last ? daysBetween(last, todayStr()) : null;
}

/* ---------- 畫面 ---------- */
function render() {
  const st = stats();
  if (st.day && st.day > 0) {
    $('#eyebrow').textContent = `矯正日記 · 第 ${Math.ceil(st.day / 7)} 週`;
    $('#dayLine').innerHTML = `第 <span class="num">${st.day}</span> 天`;
  } else {
    $('#eyebrow').textContent = '矯正日記';
    $('#dayLine').textContent = '準備開始';
  }

  const nx = st.upcoming[0];
  if (nx) {
    const d = new Date(nx.dt);
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(new Date().toDateString())) / 864e5);
    $('#nextVal').textContent = fmtDT(nx.dt);
    const more = st.upcoming.length - 1, m = $('#nextMore');
    m.hidden = !more && !nx.note;
    m.textContent = [nx.note, more ? `之後還有 ${more} 次預約` : ''].filter(Boolean).join(' · ');
    const cd = $('#nextCd'); cd.hidden = false; cd.textContent = diff > 0 ? `${diff} 天後` : '今天';
  } else {
    $('#nextVal').textContent = '點這裡新增預約';
    $('#nextMore').hidden = true; $('#nextCd').hidden = true;
  }

  const price = +S.settings.bracePrice || 0;
  const pct = price ? Math.min(100, st.brace / price * 100) : 0;
  const lastW = [...S.weekly].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (S.tab !== 'weekly') S.reorder = false;
  const thisWeek = lastW && daysBetween(lastW.date, todayStr()) < 7;
  const lastV = st.v[st.v.length - 1];
  $('#tiles').innerHTML = `
    <button class="tile" data-go="money"><span class="ti">${ico('coin')}</span><h3>牙套繳費</h3>
      ${price ? `<div class="big">${Math.round(pct)}%</div><div class="bar"><i style="width:${pct}%"></i></div><p class="num">${fmt(st.brace)} / ${fmt(price)}</p>`
              : `<div class="big num">${fmt(st.brace)}</div><p>設定總價看進度</p>`}</button>
    <button class="tile" data-go="visits"><span class="ti">${ico('cal')}</span><h3>回診紀錄</h3><div class="big num">${st.v.length} 次</div><p>最近 ${lastV ? lastV.date.slice(5).replace('-', '/') : '—'}</p></button>
    <button class="tile" data-go="weekly"><span class="ti">${ico('cam')}</span><h3>每週狀況</h3><div class="big">${thisWeek ? '本週已記' : '本週未記'}</div><p>共 ${S.weekly.length} 週紀錄</p></button>
    <button class="tile" data-go="money"><span class="ti">${ico('sum')}</span><h3>累計花費</h3><div class="big num">${fmt(st.total)}</div><p>額外處置 ${fmt(st.extra)}</p></button>`;

  document.querySelectorAll('.nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab ? 'page' : 'false'));
  $('#view').innerHTML = ({ home: viewHome, visits: viewVisits, weekly: viewWeekly, money: viewMoney, settings: viewSettings }[S.tab])(st);
}
function ico(n) {
  const p = {
    coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.5c0-1 1-1.5 2.5-1.5s2.5.6 2.5 1.6c0 2.4-5 1.2-5 3.6 0 1 1 1.8 2.5 1.8s2.5-.6 2.5-1.5"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    sum: '<path d="M5 19V9M10 19V5M15 19v-7M20 19v-4"/>',
  }[n];
  return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
}

function withRunning(v) {
  let rb = 0;
  return v.map(x => { const b = vCat(x, 'brace'); if (b) { rb += b; return { ...x, runBrace: rb }; } return { ...x, runBrace: null }; });
}
function visitRows(list) {
  if (!list.length) return '<div class="empty">還沒有回診紀錄，按右上「回診紀錄」新增第一筆</div>';
  return `<ul class="tl">${list.map(x => {
    const d = parseD(x.date), its = items(x), multi = its.length > 1;
    return `<li data-edit-visit="${x.id}" role="button" tabindex="0" aria-label="編輯 ${x.date} 紀錄">
      <div class="dt"><b>${d.getMonth() + 1}/${d.getDate()}</b><span>${d.getFullYear()}</span></div>
      <div class="note">${esc(x.note) || '<span class="muted">（無備註）</span>'}<div class="tags">${its.map(i => `<span class="chip ${i.category}">${CATS[i.category].label}${multi ? `<span class="num">${fmt(i.amount)}</span>` : ''}</span>`).join('')}</div></div>
      <div class="amt"><span class="amt-v">${fmt(vTotal(x))}${PEN}</span>${x.runBrace != null ? `<small>牙套累計 ${fmt(x.runBrace)}</small>` : ''}</div></li>`;
  }).join('')}</ul>`;
}
function homeAlerts(st) {
  const out = st.past.map(a => `<div class="alert"><div class="body"><b>${fmtDT(a.dt)}</b> 的預約已經過了</div><button class="btn-sm" data-log-appt="${a.id}">記錄這次回診</button></div>`);
  const age = backupAge(), hasData = S.visits.length + S.weekly.length > 0;
  if (hasData && (age == null || age >= 30)) {
    out.push(`<div class="alert"><div class="body">${age == null ? '還沒備份過資料' : `已經 <b>${age}</b> 天沒備份`}，資料只存在這台裝置上</div><button class="btn-sm" data-go="settings">去備份</button></div>`);
  }
  return out.length ? `<section class="sec">${out.join('')}</section>` : '';
}
function viewHome(st) {
  const recent = withRunning(st.v).reverse().slice(0, 3);
  const q = S.settings.questions;
  return `${homeAlerts(st)}
  <section class="sec"><div class="sec-h"><h2>下次回診要問</h2><button class="link" id="editQ">編輯</button></div>
    <div class="card" style="white-space:pre-wrap">${q ? esc(q) : '<span class="muted">想到要問醫師的事就記在這裡，例如：橡皮筋要戴多久？</span>'}</div></section>
  <section class="sec"><div class="sec-h"><h2>最近回診</h2><button class="link" data-go="visits">全部</button></div>
    <div class="card">${visitRows(recent)}</div></section>`;
}
function viewVisits(st) {
  return `<section class="sec"><div class="sec-h"><h2>回診紀錄</h2><button class="link" id="addVisit">＋ 新增</button></div>
    <div class="card">${visitRows(withRunning(st.v).reverse())}</div>
    <p class="hint">點任一筆紀錄可以修改、拆明細或刪除</p></section>`;
}
/* 週紀錄排序：預設依日期、同一天依建立時間；手動調整過的用 sort 欄位 */
const createdMs = w => w.createdAt ? Date.parse(w.createdAt) : (parseInt(String(w.id).slice(0, 8), 36) || 0);
const weekKey = w => w.sort != null ? w.sort : parseD(w.date).getTime() + (createdMs(w) % 864e5);
const weeklyOrdered = () => [...S.weekly].sort((a, b) => weekKey(b) - weekKey(a));
function weekLabel(w, start) {
  if (w.title) return esc(w.title);
  const wk = start ? Math.floor(daysBetween(start, w.date) / 7) + 1 : null;
  return wk && wk > 0 ? `第 ${wk} 週` : w.date.replace(/-/g, '/');
}
async function moveWeek(id, dir) {
  const list = weeklyOrdered(), i = list.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const a = list[i], b = list[j];
  let ka = weekKey(a), kb = weekKey(b);
  if (ka === kb) kb += dir < 0 ? 1 : -1;
  await db.putMany([{ store: 'weekly', value: { ...a, sort: kb } }, { store: 'weekly', value: { ...b, sort: ka } }]);
  S.weekly = S.weekly.map(x => x.id === a.id ? { ...a, sort: kb } : x.id === b.id ? { ...b, sort: ka } : x);
  render();
}

function compareSection(list, start) {
  const withP = list.filter(x => (x.photos || []).some(photoUrl));
  if (withP.length < 2) return '';
  const c = S.cmp;
  if (!withP.some(x => x.id === c.a)) c.a = withP[withP.length - 1].id;
  if (!withP.some(x => x.id === c.b)) c.b = withP[0].id;
  const A = withP.find(x => x.id === c.a), B = withP.find(x => x.id === c.b);
  const pa = (A.photos || []).filter(photoUrl), pb = (B.photos || []).filter(photoUrl);
  const n = Math.max(pa.length, pb.length);
  if (c.idx >= n) c.idx = 0;
  const ua = pa[c.idx] && photoUrl(pa[c.idx]), ub = pb[c.idx] && photoUrl(pb[c.idx]);
  const opt = sel => withP.map(x => `<option value="${x.id}"${x.id === sel ? ' selected' : ''}>${weekLabel(x, start)} · ${x.date.slice(5).replace('-', '/')}</option>`).join('');
  const ratio = (S.settings.cropRatio || '4:3').replace(':', '/');
  const miss = '<div class="miss">這筆沒有這張照片</div>';
  const body = c.mode === 'slider' && ua && ub
    ? `<div class="slider" style="aspect-ratio:${ratio}"><img src="${ub}" alt="後"><img class="top" id="cmpTop" src="${ua}" alt="前" style="clip-path:inset(0 ${100 - c.pos}% 0 0)">
        <div class="handle" id="cmpHandle" style="left:${c.pos}%"></div><span class="tag l">前</span><span class="tag r">後</span>
        <input type="range" id="cmpRange" min="0" max="100" value="${c.pos}" aria-label="拖曳比較前後"></div>`
    : `<div class="compare">${[[A, ua], [B, ub]].map(([x, u]) => `<figure><div class="ph" style="aspect-ratio:${ratio}">${u ? `<img src="${u}" alt="${x.date} 牙齒照片">` : miss}</div><figcaption>${weekLabel(x, start)}</figcaption></figure>`).join('')}</div>`;
  return `<section class="sec"><div class="sec-h"><h2>前後對比</h2>
      <div class="seg mini">${[['side', '並排'], ['slider', '滑桿']].map(([m, t]) => `<button data-cmp-mode="${m}" aria-pressed="${c.mode === m}">${t}</button>`).join('')}</div></div>
    <div class="card stack">
      <div class="cmp-sel"><select id="cmpA" aria-label="比較的前一筆">${opt(c.a)}</select><span class="muted">→</span><select id="cmpB" aria-label="比較的後一筆">${opt(c.b)}</select></div>
      ${n > 1 ? `<div class="seg mini">${Array.from({ length: n }, (_, i) => `<button data-cmp-idx="${i}" aria-pressed="${i === c.idx}">第 ${i + 1} 張</button>`).join('')}</div>` : ''}
      ${body}
    </div></section>`;
}
function viewWeekly(st) {
  const w = weeklyOrdered();
  const ro = S.reorder && w.length > 1;
  return compareSection(w, st.start) + `<section class="sec"><div class="sec-h"><h2>每週狀況</h2>
      <div style="display:flex;gap:var(--s4)">${w.length > 1 ? `<button class="link" id="toggleReorder">${ro ? '完成' : '調整順序'}</button>` : ''}${ro ? '' : '<button class="link" id="addWeek">＋ 本週</button>'}</div></div>
    <div class="weeks">${w.length ? w.map((x, i) => {
      const ps = (x.photos || []).filter(photoUrl);
      const head = `<div class="wk-h"><div><b>${weekLabel(x, st.start)}</b><span>${x.date.replace(/-/g, '/')}</span></div>
        ${ro ? `<div class="mv"><button data-move-week="${x.id}" data-dir="-1" aria-label="往上移"${i === 0 ? ' disabled' : ''}>↑</button><button data-move-week="${x.id}" data-dir="1" aria-label="往下移"${i === w.length - 1 ? ' disabled' : ''}>↓</button></div>`
             : `<div class="pain" aria-label="酸痛：${PAIN[x.pain || 0]}">${[1, 2, 3, 4].map(k => `<i class="${k <= (x.pain || 0) ? 'on' : ''}"></i>`).join('')}</div>`}</div>`;
      if (ro) return `<div class="wk compact">${head}</div>`;
      return `<button class="wk" data-edit-week="${x.id}">${head}
        ${ps.length ? `<div class="photos">${ps.map(id => `<img src="${photoUrl(id)}" alt="">`).join('')}</div>` : ''}
        ${x.note ? `<p>${esc(x.note)}</p>` : ''}</button>`;
    }).join('') : '<div class="card empty">每週拍一次正面和左右側咬合，之後就能看到牙齒怎麼移動。照片會壓縮後存在這台裝置上。</div>'}</div>
    ${ro ? '<p class="hint">用 ↑↓ 調整先後，排在上面的是比較新的</p>' : ''}</section>`;
}
function viewMoney(st) {
  const price = +S.settings.bracePrice || 0, left = price ? Math.max(0, price - st.brace) : null;
  const tot = st.total || 1;
  const parts = [['brace', st.brace], ['extra', st.extra], ['consult', st.consult]];
  return `<section class="sec"><div class="sec-h"><h2>牙套總價</h2><button class="link" id="editPrice">${price ? '修改' : '設定'}</button></div>
    <div class="card">${price ? `<div class="stack"><div class="kv"><div><div class="k">已繳</div><div class="big">${fmt(st.brace)}</div></div>
      <div style="text-align:right"><div class="k">還剩</div><div class="mid">${fmt(left)}</div></div></div>
      <div class="bar" style="height:10px"><i style="width:${Math.min(100, st.brace / price * 100)}%"></i></div>
      <div class="k">總價 <span class="num">${fmt(price)}</span>，只算「牙套療程」的金額</div></div>`
      : '<p style="margin:0">輸入診所報的矯正總價，就能看到繳了幾成、還剩多少。手術、骨釘、拔牙這類另外收費的會分開算，不會混進進度條。</p>'}</div></section>
  <section class="sec"><div class="sec-h"><h2>花費組成</h2></div><div class="card stack">
    <div class="kv"><span class="k">累計</span><span class="mid">${fmt(st.total)}</span></div>
    <div class="split">${parts.map(([k, n]) => n ? `<i style="width:${n / tot * 100}%;background:${CATS[k].color}"></i>` : '').join('')}</div>
    <div class="legend">${parts.map(([k, n]) => `<div><span class="dot" style="background:${CATS[k].color}"></span>${CATS[k].label}<span class="v">${fmt(n)}</span></div>`).join('')}</div></div></section>
  <section class="sec"><div class="sec-h"><h2>累計曲線</h2></div><div class="card">${chart(st.v, price)}</div></section>`;
}
function chart(v, price) {
  if (v.length < 2) return '<div class="empty">至少兩筆紀錄才畫得出曲線</div>';
  const W = 340, H = 176, L = 40, R = 8, T = 16, B = 24;
  let c = 0;
  const pts = v.map(x => ({ t: parseD(x.date).getTime(), y: (c += vTotal(x)) }));
  const t0 = pts[0].t, t1 = Math.max(pts[pts.length - 1].t, t0 + 864e5);
  const ymax = Math.max(c, price || 0) * 1.08;
  const step = ymax > 150000 ? 50000 : ymax > 60000 ? 20000 : 10000;
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = y => T + (1 - y / ymax) * (H - T - B);
  let d = `M${X(pts[0].t)},${Y(0)}`;
  pts.forEach((p, i) => { d += ` L${X(p.t)},${Y(i ? pts[i - 1].y : 0)} L${X(p.t)},${Y(p.y)}`; });
  const area = d + ` L${X(pts[pts.length - 1].t)},${Y(0)} Z`;
  let grid = '';
  for (let y = 0; y <= ymax; y += step) grid += `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--n-100)"/><text x="${L - 8}" y="${Y(y) + 4}" text-anchor="end" font-size="10" fill="var(--n-400)">${y / 1000}k</text>`;
  const last = pts[pts.length - 1];
  const mo = []; const s = new Date(t0); s.setDate(1); s.setMonth(s.getMonth() + 1);
  for (; s.getTime() <= t1; s.setMonth(s.getMonth() + 1)) mo.push(new Date(s));
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="累計花費曲線" font-family="Nunito,sans-serif">
    ${grid}${price ? `<line x1="${L}" x2="${W - R}" y1="${Y(price)}" y2="${Y(price)}" stroke="var(--blue-400)" stroke-dasharray="4 4"/><text x="${W - R}" y="${Y(price) - 6}" text-anchor="end" font-size="10" fill="var(--blue-600)">牙套總價</text>` : ''}
    <path d="${area}" fill="var(--blue-100)"/><path d="${d}" fill="none" stroke="var(--blue-500)" stroke-width="2" stroke-linejoin="round"/>
    ${mo.map(m => `<text x="${X(m.getTime())}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--n-400)">${m.getMonth() + 1}月</text>`).join('')}
    <circle cx="${X(last.t)}" cy="${Y(last.y)}" r="4" fill="var(--n-0)" stroke="var(--blue-600)" stroke-width="2.4"/></svg>`;
}
function viewSettings(st) {
  const price = +S.settings.bracePrice || 0;
  const age = backupAge();
  const sto = S.storage;
  const mb = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
  return `<section class="sec"><div class="sec-h"><h2>療程</h2></div><div class="card rows">
      <button class="row" id="editPrice"><div class="body"><div class="title">牙套總價</div><div class="sub">只計算「牙套療程」類別</div></div><span class="val">${price ? fmt(price) : '未設定'}</span>${CHEV}</button>
      <button class="row" id="editPrice2"><div class="body"><div class="title">矯正開始日</div><div class="sub">用來算第幾天、第幾週</div></div><span class="val">${(S.settings.startDate || st.start || '未設定').replace(/-/g, '/')}</span>${CHEV}</button>
    </div></section>
  <section class="sec"><div class="sec-h"><h2>備份</h2></div><div class="card stack">
      <div class="kv"><div><div class="k">上次匯出</div><div style="font-weight:700">${age == null ? '還沒備份過' : age === 0 ? '今天' : `${age} 天前`}</div></div>
        ${age != null && age < 30 ? '<span class="status ok">● 狀態良好</span>' : '<span class="status warn">● 建議備份</span>'}</div>
      <label class="check"><input type="checkbox" id="expPhotos" checked>包含照片（檔案會比較大）</label>
      <div class="btn-row"><button class="btn" id="doExport">匯出 JSON</button><button class="btn ghost" id="doImport">匯入 JSON</button></div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      <p class="hint" style="padding:0">匯入會合併資料：相同的紀錄會被檔案裡的版本取代，其他紀錄都會保留。</p>
    </div></section>
  <section class="sec"><div class="sec-h"><h2>儲存空間</h2></div><div class="card rows">
      <div class="row"><div class="body"><div class="title">這台裝置</div><div class="sub">${S.visits.length} 筆回診 · ${S.weekly.length} 週紀錄 · ${S.photoUrls.size} 張照片</div></div><span class="val">${sto && sto.usage != null ? mb(sto.usage) : '—'}</span></div>
      <div class="row"><div class="body"><div class="title">長期保存</div><div class="sub">${sto?.persisted ? '瀏覽器不會自動清掉這裡的資料' : '空間不足時，瀏覽器可能清掉資料'}</div></div>
        ${sto?.persisted ? '<span class="status ok">● 已開啟</span>' : '<button class="btn-sm" id="askPersist">申請</button>'}</div>
    </div></section>
  <p class="hint" style="text-align:center">矯正日記 v${APP_VERSION} · 資料只存在這台裝置，不會上傳到任何地方</p>`;
}

/* ---------- 彈出表單 ---------- */
function sheet(html, onMount, onClose) {
  const s = document.createElement('div');
  s.className = 'scrim';
  s.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { s.remove(); onClose && onClose(); };
  s.close = close;
  s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) close(); });
  document.body.appendChild(s);
  onMount && onMount(s);
  return s;
}
function toast(t) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = t;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}
function confirmDel(btn, fn) {
  if (btn.dataset.armed) return fn();
  btn.dataset.armed = 1;
  const o = btn.textContent; btn.textContent = '再按一次刪除';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = o; } }, 3000);
}

function visitSheet(v, preset) {
  const isNew = !v;
  v = v || { id: newId(), date: todayStr(), items: [{ category: 'brace', amount: '' }], note: '', ...(preset || {}) };
  const its = items(v).map(i => ({ ...i }));
  sheet(`<h3>${isNew ? '新增回診紀錄' : '編輯回診紀錄'}</h3><form class="f" id="vf">
    <label class="fld"><span>日期</span><input type="date" id="v-date" required value="${v.date}"></label>
    <div class="fld"><span>繳費明細</span><div class="items" id="v-items"></div>
      <button type="button" class="add-item" id="v-add">＋ 加一項（例如同一天另外繳骨釘）</button>
      <div class="total"><span>這次合計</span><b id="v-total">0</b></div></div>
    <label class="fld"><span>這次做了什麼</span><textarea id="v-note" placeholder="例如：上排虎牙加兩個矯正器">${esc(v.note)}</textarea></label>
    <p class="hint" style="padding:0">牙套療程會算進總價進度；手術、骨釘、拔牙選「額外處置」</p>
    <div class="actions">${isNew ? '' : '<button type="button" class="btn danger" id="v-del">刪除</button>'}<button type="button" class="btn ghost" data-close>取消</button><button class="btn">儲存</button></div></form>`,
  s => {
    const box = s.querySelector('#v-items');
    const sync = () => { s.querySelector('#v-total').textContent = fmt(its.reduce((t, i) => t + (+i.amount || 0), 0)); };
    const draw = () => {
      box.innerHTML = its.map((i, k) => `<div class="item">
        <select aria-label="類別" data-k="${k}" data-f="category">${Object.entries(CATS).map(([c, o]) => `<option value="${c}"${c === i.category ? ' selected' : ''}>${o.label}</option>`).join('')}</select>
        <input type="number" inputmode="numeric" min="0" step="1" placeholder="金額" aria-label="金額" data-k="${k}" data-f="amount" value="${i.amount}">
        ${its.length > 1 ? `<button type="button" class="x" data-rm="${k}" aria-label="移除這項">${X_ICON}</button>` : '<span></span>'}</div>`).join('');
      sync();
    };
    draw();
    box.addEventListener('input', e => { const t = e.target; if (t.dataset.k == null) return; its[+t.dataset.k][t.dataset.f] = t.value; sync(); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; its.splice(+b.dataset.rm, 1); draw(); });
    s.querySelector('#v-add').onclick = () => { its.push({ category: 'extra', amount: '' }); draw(); box.querySelector('.item:last-child input').focus(); };
    s.querySelector('#vf').onsubmit = async e => {
      e.preventDefault();
      let clean = its.map(i => ({ category: i.category, amount: +i.amount || 0 })).filter(i => i.amount > 0);
      if (!clean.length) clean = [{ category: its[0]?.category || 'brace', amount: 0 }];
      const rec = { id: v.id, date: s.querySelector('#v-date').value, items: clean, note: s.querySelector('#v-note').value.trim() };
      s.close();
      try {
        await put('visits', rec);
        if (preset && preset.apptId) await remove('appts', preset.apptId);
        toast('已儲存');
      } catch (err) { toast('沒存成功：' + (err.message || err)); }
    };
    const del = s.querySelector('#v-del');
    if (del) del.onclick = () => confirmDel(del, async () => { s.close(); await remove('visits', v.id); toast('已刪除'); });
  });
}
function apptSheet() {
  const st = stats();
  const row = (a, past) => `<li class="${past ? 'past' : ''}"><div class="body"><div class="when">${fmtDT(a.dt)}</div>${a.note ? `<div class="sub">${esc(a.note)}</div>` : past ? '<div class="sub">已經過了</div>' : ''}</div>
    ${past ? `<button type="button" class="btn-sm" data-log-appt="${a.id}">記錄</button>` : ''}<button type="button" class="x" data-del-appt="${a.id}" aria-label="刪除這個預約">${X_ICON}</button></li>`;
  sheet(`<h3>回診預約</h3>
    ${st.upcoming.length || st.past.length ? `<ul class="appts">${st.past.map(a => row(a, true)).join('')}${st.upcoming.map(a => row(a, false)).join('')}</ul><div class="divider"></div>` : ''}
    <form class="f" id="af">
      <label class="fld"><span>新增預約</span><input type="datetime-local" id="a-dt" required></label>
      <label class="fld"><span>備註（選填）</span><input id="a-note" placeholder="例如：拆線、換下排牙套"></label>
      <div class="actions"><button type="button" class="btn ghost" data-close>完成</button><button class="btn">加入預約</button></div></form>`,
  s => {
    s.querySelector('#af').onsubmit = async e => {
      e.preventDefault();
      const dt = s.querySelector('#a-dt').value; if (!dt) return;
      await put('appts', { id: newId(), dt, note: s.querySelector('#a-note').value.trim() });
      s.close(); toast('已加入預約'); apptSheet();
    };
    s.addEventListener('click', e => {
      const d = e.target.closest('[data-del-appt]');
      if (d) {
        if (d.dataset.armed) { (async () => { await remove('appts', d.dataset.delAppt); s.close(); apptSheet(); })(); }
        else {
          d.dataset.armed = 1;
          d.innerHTML = '<span style="font-size:11px;font-weight:700;color:var(--c-danger);white-space:nowrap">刪除</span>';
          setTimeout(() => { if (d.isConnected) { delete d.dataset.armed; d.innerHTML = X_ICON; } }, 3000);
        }
        return;
      }
      const l = e.target.closest('[data-log-appt]');
      if (l) { s.close(); logAppt(l.dataset.logAppt); }
    });
  });
}
function logAppt(id) {
  const a = S.appts.find(x => x.id === id); if (!a) return;
  visitSheet(null, { date: a.dt.slice(0, 10), note: a.note || '', apptId: a.id });
}
function textSheet(title, key, ph) {
  sheet(`<h3>${title}</h3><form class="f" id="tf"><textarea id="t-val" style="min-height:144px" placeholder="${ph}">${esc(S.settings[key] || '')}</textarea>
    <div class="actions"><button type="button" class="btn ghost" data-close>取消</button><button class="btn">儲存</button></div></form>`,
  s => { s.querySelector('#tf').onsubmit = async e => { e.preventDefault(); const val = s.querySelector('#t-val').value; s.close(); await saveSettings({ [key]: val }); toast('已儲存'); }; });
}
function priceSheet() {
  const st = stats();
  sheet(`<h3>療程設定</h3><form class="f" id="pf">
    <label class="fld"><span>矯正療程總價</span><input type="number" id="p-price" inputmode="numeric" min="0" value="${S.settings.bracePrice || ''}" placeholder="診所報價"></label>
    <label class="fld"><span>矯正開始日</span><input type="date" id="p-start" value="${S.settings.startDate || st.start || ''}"></label>
    <p class="hint" style="padding:0">開始日用來算第幾天、第幾週，預設是第一筆牙套療程的日期</p>
    <div class="actions"><button type="button" class="btn ghost" data-close>取消</button><button class="btn">儲存</button></div></form>`,
  s => { s.querySelector('#pf').onsubmit = async e => { e.preventDefault(); const p = +s.querySelector('#p-price').value || 0, d = s.querySelector('#p-start').value; s.close(); await saveSettings({ bracePrice: p, startDate: d }); toast('已儲存'); }; });
}
/* ---------- 照片裁剪 ---------- */
const RATIOS = { '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4 };
function loadImg(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('讀不到這張照片')); };
    img.src = url;
  });
}
function toJpeg(img, sx, sy, sw, sh, flip = false) {
  const sc = Math.min(1, 1280 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * sc)); c.height = Math.max(1, Math.round(sh * sc));
  const ctx = c.getContext('2d');
  if (flip) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}
// 打開裁剪畫面；回傳裁好的 Blob，按「不裁剪」回傳整張縮小後的圖，取消回傳 null
async function cropper(blob, { allowSkip = true, label = '' } = {}) {
  const { img, url } = await loadImg(blob);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let ratioKey = RATIOS[S.settings.cropRatio] ? S.settings.cropRatio : '4:3';
  return new Promise(resolve => {
    const o = document.createElement('div');
    o.className = 'crop';
    o.innerHTML = `<div class="crop-top"><button type="button" class="crop-txt" data-act="cancel">取消</button><b>${label || '裁剪照片'}</b><button type="button" class="crop-txt strong" data-act="done">完成</button></div>
      <div class="crop-area"><div class="crop-frame"><img alt="" draggable="false" src="${url}"></div></div>
      <div class="crop-bottom">
        <input type="range" class="crop-zoom" min="1" max="5" step="0.01" value="1" aria-label="縮放">
        <div class="crop-tools"><div class="seg dark">${Object.keys(RATIOS).map(k => `<button type="button" data-ratio="${k}" aria-pressed="${k === ratioKey}">${k}</button>`).join('')}</div>
          <div class="seg dark"><button type="button" data-act="flip" aria-pressed="false" aria-label="左右翻轉"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="M8 7 3 12l5 5V7z"/><path d="M16 7l5 5-5 5V7z"/></svg> 翻轉</button></div></div>
        ${allowSkip ? '<button type="button" class="crop-txt" data-act="skip">不裁剪，用整張</button>' : ''}
        <p class="crop-hint">拖曳移動、雙指縮放；側臉方向不同就按翻轉</p>
      </div>`;
    document.body.appendChild(o);
    const area = o.querySelector('.crop-area'), frame = o.querySelector('.crop-frame'), pic = frame.querySelector('img'), zoom = o.querySelector('.crop-zoom');
    let W, H, base, z = 1, x = 0, y = 0, flip = false;
    const scale = () => base * z;
    const clamp = () => { const s = scale(); x = Math.min(0, Math.max(W - iw * s, x)); y = Math.min(0, Math.max(H - ih * s, y)); };
    const paint = () => { clamp(); pic.style.width = iw * scale() + 'px'; pic.style.transform = flip ? `translate(${x + iw * scale()}px,${y}px) scaleX(-1)` : `translate(${x}px,${y}px)`; };
    const layout = keepCenter => {
      const r = RATIOS[ratioKey], aw = area.clientWidth - 32, ah = area.clientHeight - 32;
      let cx, cy;
      if (keepCenter && W) { const s = scale(); cx = (W / 2 - x) / s; cy = (H / 2 - y) / s; }
      W = Math.min(aw, ah * r); H = W / r;
      frame.style.width = W + 'px'; frame.style.height = H + 'px';
      base = Math.max(W / iw, H / ih);
      const s = scale();
      if (cx == null) { cx = iw / 2; cy = ih / 2; }
      x = W / 2 - cx * s; y = H / 2 - cy * s; paint();
    };
    const zoomTo = (nz, px = W / 2, py = H / 2) => {
      nz = Math.min(5, Math.max(1, nz));
      const s0 = scale(), ix = (px - x) / s0, iy = (py - y) / s0;
      z = nz; const s = scale(); x = px - ix * s; y = py - iy * s;
      zoom.value = z; paint();
    };
    requestAnimationFrame(() => layout(false));
    const onResize = () => layout(true);
    window.addEventListener('resize', onResize);

    const pts = new Map(); let last = null;
    frame.addEventListener('pointerdown', e => { frame.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = null; });
    frame.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { x += e.clientX - prev.x; y += e.clientY - prev.y; paint(); }
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        const rect = frame.getBoundingClientRect(), mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
        if (last) zoomTo(z * d / last, mx, my);
        last = d;
      }
    });
    const up = e => { pts.delete(e.pointerId); last = null; };
    frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
    frame.addEventListener('wheel', e => { e.preventDefault(); const rect = frame.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX - rect.left, e.clientY - rect.top); }, { passive: false });
    zoom.addEventListener('input', () => zoomTo(+zoom.value));

    const finish = val => { window.removeEventListener('resize', onResize); o.remove(); URL.revokeObjectURL(url); resolve(val); };
    o.addEventListener('click', async e => {
      const r = e.target.closest('[data-ratio]');
      if (r) { ratioKey = r.dataset.ratio; o.querySelectorAll('[data-ratio]').forEach(b => b.setAttribute('aria-pressed', b === r)); layout(true); return; }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') return finish(null);
      if (act === 'flip') { flip = !flip; e.target.closest('[data-act]').setAttribute('aria-pressed', flip); paint(); return; }
      if (act === 'skip') return finish(await toJpeg(img, 0, 0, iw, ih, flip));
      if (act === 'done') {
        const s = scale();
        if (S.settings.cropRatio !== ratioKey) saveSettings({ cropRatio: ratioKey });
        // 翻轉時，畫面上的左邊對應原圖的右邊
        const sx = flip ? iw - (W - x) / s : -x / s;
        return finish(await toJpeg(img, sx, -y / s, W / s, H / s, flip));
      }
    });
  });
}

function weekSheet(w) {
  const isNew = !w;
  w = w || { id: newId(), date: todayStr(), pain: 0, note: '', photos: [], title: '' };
  let photos = [...(w.photos || [])].filter(photoUrl), pain = w.pain || 0;
  const pending = new Map(); // 新拍或重新裁剪、還沒存的照片 id -> {blob,url}
  const removed = new Set(); // 要刪掉的舊照片
  const urlOf = id => pending.get(id)?.url || photoUrl(id);
  const drop = id => { if (pending.has(id)) { URL.revokeObjectURL(pending.get(id).url); pending.delete(id); } else removed.add(id); };
  const addPending = blob => { const id = 'p' + newId(); pending.set(id, { blob, url: URL.createObjectURL(blob) }); return id; };
  let saved = false;
  sheet(`<h3>${isNew ? '本週狀況' : '編輯週紀錄'}</h3><form class="f" id="wf">
    <div class="item" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
      <label class="fld"><span>日期</span><input type="date" id="w-date" value="${w.date}" required></label>
      <label class="fld"><span>標題（選填）</span><input id="w-title" value="${esc(w.title || '')}" placeholder="例如：戴牙套前"></label>
    </div>
    <div class="fld"><span>酸痛程度</span><div class="seg" id="w-pain">${PAIN.map((t, i) => `<button type="button" data-v="${i}" aria-pressed="${i === pain}">${t}</button>`).join('')}</div></div>
    <div class="fld"><span>照片（依序放正面、左側、右側，對比時會對應同一個位置）</span>
      <div class="thumbs" id="w-thumbs"></div>
      <label class="add-photo"><input type="file" id="w-file" accept="image/*" multiple hidden>＋ 加照片</label></div>
    <label class="fld"><span>備註</span><textarea id="w-note" placeholder="例如：門牙縫變小、左下有點磨嘴">${esc(w.note)}</textarea></label>
    <div class="actions">${isNew ? '' : '<button type="button" class="btn danger" id="w-del">刪除</button>'}<button type="button" class="btn ghost" data-close>取消</button><button class="btn" id="w-save">儲存</button></div></form>`,
  s => {
    const box = s.querySelector('#w-thumbs');
    const th = () => {
      box.innerHTML = photos.map((id, i) => `<div class="thumb"><button type="button" class="thumb-img" data-crop="${id}" aria-label="裁剪第 ${i + 1} 張"><img src="${urlOf(id)}" alt=""><span>裁剪</span></button>
        <button type="button" class="thumb-x" data-rm-photo="${id}" aria-label="移除照片">${X_ICON}</button>
        <div class="thumb-mv"><button type="button" data-mv="${i}" data-dir="-1" aria-label="往前移"${i === 0 ? ' disabled' : ''}>‹</button><span class="num">${i + 1}</span><button type="button" data-mv="${i}" data-dir="1" aria-label="往後移"${i === photos.length - 1 ? ' disabled' : ''}>›</button></div></div>`).join('');
    };
    th();
    box.addEventListener('click', async e => {
      const rm = e.target.closest('[data-rm-photo]');
      if (rm) { const id = rm.dataset.rmPhoto; photos = photos.filter(x => x !== id); drop(id); return th(); }
      const mv = e.target.closest('[data-mv]');
      if (mv) { const i = +mv.dataset.mv, j = i + +mv.dataset.dir; [photos[i], photos[j]] = [photos[j], photos[i]]; return th(); }
      const cr = e.target.closest('[data-crop]');
      if (cr) {
        const id = cr.dataset.crop;
        const blob = pending.get(id)?.blob || (await db.get('photos', id))?.blob;
        if (!blob) return;
        const out = await cropper(blob, { allowSkip: false, label: '重新裁剪' });
        if (!out) return;
        const nid = addPending(out);
        photos = photos.map(x => x === id ? nid : x); drop(id); th();
      }
    });
    s.querySelector('#w-pain').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      pain = +b.dataset.v;
      s.querySelectorAll('#w-pain button').forEach(x => x.setAttribute('aria-pressed', x === b));
    };
    const fi = s.querySelector('#w-file');
    fi.onchange = async () => {
      const files = [...fi.files]; fi.value = '';
      for (let k = 0; k < files.length; k++) {
        try {
          const out = await cropper(files[k], { label: files.length > 1 ? `裁剪照片 ${k + 1}/${files.length}` : '' });
          if (out) { photos.push(addPending(out)); th(); }
        } catch { toast('有一張照片讀不到'); }
      }
    };
    s.querySelector('#wf').onsubmit = async e => {
      e.preventDefault();
      const date = s.querySelector('#w-date').value;
      const rec = { ...w, date, pain, title: s.querySelector('#w-title').value.trim(), note: s.querySelector('#w-note').value.trim(), photos };
      if (!rec.createdAt) rec.createdAt = isNew ? new Date().toISOString() : new Date(createdMs(w) || Date.now()).toISOString();
      if (date !== w.date) delete rec.sort; // 改了日期就回到依日期排序
      saved = true; s.close();
      try {
        for (const [id, p] of pending) { if (photos.includes(id)) await savePhoto(id, p.blob); URL.revokeObjectURL(p.url); }
        for (const id of removed) await deletePhoto(id);
        await put('weekly', rec); toast('已儲存');
      } catch (err) { toast('沒存成功：' + (err.message || err)); }
    };
    const del = s.querySelector('#w-del');
    if (del) del.onclick = () => confirmDel(del, async () => {
      saved = true; s.close();
      for (const id of w.photos || []) await deletePhoto(id);
      await remove('weekly', w.id); toast('已刪除');
    });
  },
  () => { if (!saved) for (const p of pending.values()) URL.revokeObjectURL(p.url); });
}

/* ---------- 匯出 / 匯入 ---------- */
const blobToBase64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
function base64ToBlob(b64, type) {
  const bin = atob(b64), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: type || 'image/jpeg' });
}
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function exportData(withPhotos) {
  const { lastExport, ...settings } = S.settings;
  const data = {
    app: 'braces-diary', version: 1, exportedAt: new Date().toISOString(),
    settings, visits: S.visits, appointments: S.appts, weekly: S.weekly,
  };
  if (withPhotos) {
    data.photos = {};
    for (const p of await db.all('photos')) data.photos[p.id] = { type: p.blob.type, data: await blobToBase64(p.blob) };
  }
  const name = `braces-backup-${todayStr()}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); }
    catch (e) { if (e.name === 'AbortError') return; download(blob, name); }
  } else download(blob, name);
  await saveSettings({ lastExport: todayStr() });
  toast('已匯出 ' + name);
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function normalizeVisit(v) {
  const its = items(v).map(i => ({ category: CATS[i.category] ? i.category : 'brace', amount: +i.amount || 0 }));
  return { id: String(v.id), date: String(v.date), items: its, note: String(v.note || '') };
}
async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast('這個檔案不是有效的 JSON'); }
  if (!data || data.app !== 'braces-diary') return toast('這不是矯正日記的備份檔');

  const visits = (data.visits || []).filter(v => v && v.id && /^\d{4}-\d{2}-\d{2}$/.test(v.date)).map(normalizeVisit);
  const appts = (data.appointments || []).filter(a => a && a.id && a.dt).map(a => ({ id: String(a.id), dt: String(a.dt), note: String(a.note || '') }));
  const weekly = (data.weekly || []).filter(w => w && w.id && w.date).map(w => ({
    id: String(w.id), date: String(w.date), pain: Math.max(0, Math.min(4, +w.pain || 0)), note: String(w.note || ''),
    title: String(w.title || ''), ...(Number.isFinite(w.sort) ? { sort: w.sort } : {}), ...(w.createdAt ? { createdAt: String(w.createdAt) } : {}),
    photos: (w.photos || []).map(p => typeof p === 'string' ? p : p && p.id).filter(Boolean),
  }));
  const photos = Object.entries(data.photos || {}).filter(([, p]) => p && p.data);
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
  const ids = (arr, list) => arr.filter(x => list.some(y => y.id === x.id)).length;
  const rows = [
    ['回診紀錄', visits.length, ids(visits, S.visits)],
    ['預約', appts.length, ids(appts, S.appts)],
    ['每週紀錄', weekly.length, ids(weekly, S.weekly)],
    ['照片', photos.length, photos.filter(([id]) => S.photoUrls.has(id)).length],
  ];
  sheet(`<h3>匯入備份</h3>
    <p class="muted" style="font-size:var(--t-sm)">${esc(file.name)}${data.exportedAt ? ` · 匯出於 ${new Date(data.exportedAt).toLocaleDateString('zh-TW')}` : ''}</p>
    <ul class="summary">${rows.map(([k, n, dup]) => `<li><span>${k}</span><span><b>${n}</b> 筆${dup ? `<span class="muted">（${dup} 筆會取代現有的）</span>` : ''}</span></li>`).join('')}</ul>
    <p class="hint" style="padding:0">檔案裡沒有的紀錄都會保留。療程設定會用檔案裡的值。</p>
    <div class="actions"><button type="button" class="btn ghost" data-close>取消</button><button type="button" class="btn" id="imp-go">合併匯入</button></div>`,
  s => {
    s.querySelector('#imp-go').onclick = async () => {
      const btn = s.querySelector('#imp-go'); btn.disabled = true; btn.textContent = '匯入中…';
      try {
        const entries = [
          ...visits.map(value => ({ store: 'visits', value })),
          ...appts.map(value => ({ store: 'appointments', value })),
          ...weekly.map(value => ({ store: 'weekly', value })),
          ...photos.map(([id, p]) => ({ store: 'photos', value: { id, blob: base64ToBlob(p.data, p.type), createdAt: new Date().toISOString() } })),
        ];
        const { lastExport, id, ...rest } = settings;
        entries.push({ store: 'settings', value: { id: 'main', ...S.settings, ...rest } });
        await db.putMany(entries);
        await loadAll(); s.close(); render();
        toast('匯入完成');
      } catch (err) { btn.disabled = false; btn.textContent = '合併匯入'; toast('匯入失敗：' + (err.message || err)); }
    };
  });
}

/* ---------- 儲存空間 ---------- */
async function refreshStorage() {
  if (!navigator.storage) return;
  const [est, persisted] = await Promise.all([
    navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve({}),
    navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
  ]);
  S.storage = { usage: est.usage, persisted };
  if (S.tab === 'settings') render();
}

/* ---------- 事件 ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-edit-visit]');
  if (!t || t.closest('.scrim')) return;
  if (t.dataset.tab || t.dataset.go) {
    S.tab = t.dataset.tab || t.dataset.go;
    if (S.tab === 'settings') refreshStorage();
    render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
  }
  switch (t.id) {
    case 'addVisitTop': case 'addVisit': return visitSheet();
    case 'nextBtn': return apptSheet();
    case 'editQ': return textSheet('下次回診要問', 'questions', '一行一個問題');
    case 'editPrice': case 'editPrice2': return priceSheet();
    case 'addWeek': return weekSheet();
    case 'doExport': {
      t.disabled = true; t.textContent = '匯出中…';
      try { await exportData($('#expPhotos').checked); } catch (err) { toast('匯出失敗：' + (err.message || err)); }
      t.disabled = false; t.textContent = '匯出 JSON'; return;
    }
    case 'doImport': return $('#importFile').click();
    case 'askPersist': {
      const ok = navigator.storage?.persist ? await navigator.storage.persist() : false;
      toast(ok ? '已開啟長期保存' : '瀏覽器沒有同意，加到主畫面後再試一次');
      return refreshStorage();
    }
  }
  if (t.id === 'toggleReorder') { S.reorder = !S.reorder; return render(); }
  if (t.dataset.moveWeek) return moveWeek(t.dataset.moveWeek, +t.dataset.dir);
  if (t.dataset.cmpMode) { S.cmp.mode = t.dataset.cmpMode; return render(); }
  if (t.dataset.cmpIdx) { S.cmp.idx = +t.dataset.cmpIdx; return render(); }
  if (t.dataset.logAppt) return logAppt(t.dataset.logAppt);
  if (t.dataset.editVisit) return visitSheet(S.visits.find(x => x.id === t.dataset.editVisit));
  if (t.dataset.editWeek) return weekSheet(S.weekly.find(x => x.id === t.dataset.editWeek));
});
document.addEventListener('change', e => {
  if (e.target.id === 'importFile' && e.target.files[0]) { importFile(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'cmpA' || e.target.id === 'cmpB') { S.cmp[e.target.id === 'cmpA' ? 'a' : 'b'] = e.target.value; render(); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'cmpRange') return;
  S.cmp.pos = +e.target.value;
  $('#cmpTop').style.clipPath = `inset(0 ${100 - S.cmp.pos}% 0 0)`;
  $('#cmpHandle').style.left = S.cmp.pos + '%';
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-edit-visit]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape') document.querySelector('.scrim:last-of-type')?.close();
});

/* ---------- 啟動 ---------- */
(async () => {
  try { await loadAll(); } catch (err) { toast('讀不到資料：' + (err.message || err)); }
  render();
  refreshStorage();
  // 加到主畫面後，瀏覽器通常會直接同意長期保存
  if (navigator.storage?.persist && matchMedia('(display-mode: standalone)').matches) navigator.storage.persist().then(refreshStorage);
})();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
