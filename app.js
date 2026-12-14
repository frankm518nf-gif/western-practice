// 週六西餐練習本：GitHub Pages + Firebase（Firestore 存資料與照片、Google 登入）
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { getFirestore, collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

let CFG = {};
try { CFG = await import("./config.js"); } catch (e) { console.error("config.js 讀取失敗", e); }
window.__appReady = true;

/* ---------- 基本工具 ---------- */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COURSES = ["冷前菜", "熱前菜", "湯", "主菜", "甜點", "其他"];
const CEN = { "冷前菜": "Cold Appetizer", "熱前菜": "Hot Appetizer", "湯": "Soup", "主菜": "Main Course", "甜點": "Dessert", "其他": "Others" };
const CATS = ["擺盤", "火候熟度", "調味", "刀工", "醬汁", "配色", "份量", "盤緣衛生", "時間控制", "其他"];
// 依你寫的失誤內容自動判斷是哪個部分（由上往下比對，第一個符合的就用）
const KW = [
  ["盤緣衛生", /盤緣|滴到|滴落|髒|指紋|污|沒擦|擦乾淨|水漬|水珠/],
  ["時間控制", /時間|超時|太慢|來不及|太趕|趕不上|拖到|出餐晚|晚出/],
  ["擺盤", /擺盤|盤飾|擺|構圖|高度|焦點|排列|位置|歪|散|立體|層次|留白|偏一側|偏左|偏右|堆/],
  ["醬汁", /醬|汁|稠|稀|油水分離|乳化|淋面|收汁/],
  ["火候熟度", /熟|太生|焦|火候|火太|上色|過老|太老|太硬|軟爛|乾柴|收縮|溫度/],
  ["調味", /鹹|太淡|偏甜|太甜|太酸|味道|調味|苦|辣|試味/],
  ["刀工", /刀|切|厚薄|大小不|丁|絲|修整/],
  ["配色", /顏色|配色|色|單調|單一|綠色|亮/],
  ["份量", /份量|量|太多|太少|比例|太大|太小/]
];
const kwCat = t => { for (const [c, re] of KW) if (re.test(t)) return c; return "其他"; };
const SC = [["taste", "味道"], ["plate", "擺盤"], ["cook", "熟度"], ["time", "時間"]];
const DRE = /^\d{4}-\d\d-\d\d$/, IDRE = /^[A-Za-z0-9_-]{6,80}$/;
const DURL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const md = s => DRE.test(s || "") ? (+s.slice(5, 7)) + "/" + (+s.slice(8, 10)) : "";
const mdDot = s => DRE.test(s || "") ? s.slice(5, 7) + "." + s.slice(8, 10) : "";
const enDate = s => { try { return parse(s).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }); } catch (e) { return ""; } };
const wk = s => "週" + "日一二三四五六"[parse(s).getDay()];
const today = () => ymd(new Date());
const lastSat = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return ymd(d); };
const uid = () => Math.random().toString(36).slice(2, 10);
const PLATE = '<svg viewBox="0 0 400 300" aria-hidden="true"><use href="#plate"/></svg>';
const S = v => typeof v === "string" ? v.trim() : "", A = v => Array.isArray(v) ? v : [];
const dbErr = e => ({ "permission-denied": "沒有權限：請用管理者帳號登入（或檢查 Firestore 規則）。", "resource-exhausted": "今天的免費額度用完了，明天再試。", "unavailable": "連不上網路，稍後再試。", "invalid-argument": "資料太大或格式不對。", "unauthenticated": "請先登入。" }[e && e.code] || "存不進去，檢查網路後再試一次。");

/* ---------- 狀態 ---------- */
let db = null, auth = null, user = null, canEdit = false, loaded = false, pendingLog = false, selDate = null;
let dishes = [], sess = {}, galCourse = "全部", galQ = "", ed = null, busyIO = false;
const qs = {};
const write = (key, fn) => { const p = (qs[key] || Promise.resolve()).then(fn); qs[key] = p.catch(() => {}); return p; };
const statusParts = { conn: "", role: "" };
const setStatus = (k, t) => { statusParts[k] = t; $("#status").textContent = [statusParts.conn, statusParts.role].filter(Boolean).join("　"); };
let tt; const flash = (t, ms = 3200) => { $("#toast").textContent = t; clearTimeout(tt); tt = setTimeout(() => $("#toast").textContent = "", ms); };
const flashEd = t => { $("#edMsg").textContent = t; };
const ownerEmail = S(CFG.ownerEmail).toLowerCase(), ownerHash = S(CFG.ownerEmailHash).toLowerCase();
let userHash = "";
const sha256 = async t => { try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); } catch (e) { return ""; } };

/* ---------- 照片：存在 Firestore 的 thumbs（小圖）與 photos（大圖） ---------- */
const tCache = new Map(), fCache = new Map();
const loadPic = (col, cache, id) => {
  if (!db || !IDRE.test(id || "")) return Promise.resolve(null);
  if (!cache.has(id)) cache.set(id, getDoc(doc(db, col, id)).then(s => { const u = s.exists() ? S(s.data().data) : ""; return DURL.test(u) ? u : null; }).catch(() => { cache.delete(id); return null; }));
  return cache.get(id);
};
const getThumb = id => loadPic("thumbs", tCache, id), getFull = id => loadPic("photos", fCache, id);
const showPic = (img, p) => p.then(u => { if (u) img.src = u; else if (!img.src) img.classList.add("miss"); });
const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); showPic(e.target, getThumb(e.target.dataset.thumb)); } }), { rootMargin: "400px" }) : null;
function hydrate(root) {
  (root || document).querySelectorAll("img[data-thumb]:not([data-obs])").forEach(img => { img.dataset.obs = "1"; if (io) io.observe(img); else showPic(img, getThumb(img.dataset.thumb)); });
  (root || document).querySelectorAll("img[data-full]:not([data-obs])").forEach(img => { img.dataset.obs = "1"; const id = img.dataset.full; if (tCache.has(id)) showPic(img, getThumb(id)); showPic(img, getFull(id)); });
}
const thumbImg = (id, alt) => `<img data-thumb="${esc(id)}" alt="${esc(alt)}">`;
function loadImage(blob) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { res({ src: im, w: im.naturalWidth, h: im.naturalHeight, done: () => URL.revokeObjectURL(u) }); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("decode")); }; im.src = u; });
}
async function encode(blob, maxSide, maxChars) {
  let src;
  try { const b = await createImageBitmap(blob); src = { src: b, w: b.width, h: b.height, done: () => b.close && b.close() }; }
  catch (e) { src = await loadImage(blob); }
  const c = document.createElement("canvas"), x = c.getContext("2d");
  let side = Math.min(maxSide, Math.max(src.w, src.h)), out = "";
  for (let round = 0; round < 6; round++) {
    const k = side / Math.max(src.w, src.h);
    c.width = Math.max(1, Math.round(src.w * k)); c.height = Math.max(1, Math.round(src.h * k));
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src.src, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.75, 0.65, 0.55]) { out = c.toDataURL("image/jpeg", q); if (out.length <= maxChars) { src.done(); return out; } }
    side = Math.round(side * 0.8);
  }
  src.done(); return out;
}
const FULL = [1600, 900000], THUMB = [520, 110000];
async function storePhoto(id, blob) {
  const [full, thumb] = [await encode(blob, ...FULL), await encode(blob, ...THUMB)];
  await setDoc(doc(db, "photos", id), { data: full, created: Date.now() });
  await setDoc(doc(db, "thumbs", id), { data: thumb, created: Date.now() });
  fCache.set(id, Promise.resolve(full)); tCache.set(id, Promise.resolve(thumb));
}
const deletePhoto = id => Promise.all([deleteDoc(doc(db, "photos", id)), deleteDoc(doc(db, "thumbs", id))]).catch(() => {});

/* ---------- 資料整理 ---------- */
const validF = f => f && String(f.text || "").trim();
const catOf = f => CATS.includes(f && f.cat) ? f.cat : kwCat(String(f && f.text || ""));
const courseOf = d => COURSES.includes(d.course) ? d.course : "其他";
const fixTexts = d => (d.fixes || []).filter(validF).map(f => String(f.text).trim());
const allFixes = () => dishes.flatMap(d => (d.fixes || []).filter(validF).map(f => ({ text: String(f.text).trim(), cat: catOf(f), dish: d })));
const avgScore = d => { const v = SC.map(([k]) => Number((d.scores || {})[k]) || 0).filter(x => x > 0 && x <= 5); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const tally = list => { const c = {}; list.forEach(f => c[f.cat] = (c[f.cat] || 0) + 1); const arr = Object.entries(c).sort((a, b) => b[1] - a[1] || CATS.indexOf(a[0]) - CATS.indexOf(b[0])); const max = arr.length ? arr[0][1] : 0; return { arr, max, top: arr.filter(x => x[1] === max).map(x => x[0]), total: list.length }; };
function sessList() {
  const fx = allFixes(), out = []; let streak = {};
  [...new Set(dishes.map(d => d.date))].sort().forEach(dt => {
    const list = fx.filter(f => f.dish.date === dt), t = tally(list), ns = {};
    t.top.forEach(c => ns[c] = (streak[c] || 0) + 1);
    if (t.total) streak = ns;
    out.push({ date: dt, list, dishes: dishes.filter(d => d.date === dt).length, ...t, streak: t.total ? Math.max(...t.top.map(c => ns[c])) : 0 });
  });
  return out.reverse();
}
const topTxt = t => t.top.slice(0, 3).join("、") + (t.top.length > 3 ? " 等" : "");
const dateList = () => [...new Set([...dishes.map(d => d.date), ...Object.keys(sess)])].sort().reverse();
const prevMis = (name, except) => { const d = dishes.filter(x => x.id !== except && (x.zh || "").trim() === name && fixTexts(x).length).sort((a, b) => b.date.localeCompare(a.date))[0]; return d ? { dish: d, list: fixTexts(d) } : null; };
const normRev = r => { if (!r || typeof r !== "object") return null; return { summary: S(r.summary), focus: A(r.focus).map(S).filter(Boolean).slice(0, 5), menu: A(r.menu).map(m => ({ zh: S(m && m.zh), en: S(m && m.en), fix: S(m && m.fix), why: S(m && m.why) })).filter(m => m.fix && m.fix !== m.en).slice(0, 8), at: S(r.at) }; };

/* ---------- 畫面 ---------- */
function renderTop() {
  const n = new Set(dishes.map(d => d.date)).size, d = new Date(), k = (6 - d.getDay() + 7) % 7; d.setDate(d.getDate() + k);
  $("#nextLine").textContent = (n ? `已練 ${n} 次・${dishes.length} 道成品・` : "") + (k === 0 ? "今天是週六練習日" : `下次練習 ${d.getMonth() + 1}/${d.getDate()}（六）`);
}
function card(d) {
  const ps = (d.photos || []).filter(p => IDRE.test(p)), fx = fixTexts(d);
  const ph = ps.length ? `${thumbImg(ps[0], d.zh || "成品照片")}${ps.length > 1 ? `<span class="cnt">${ps.length} 張</span>` : ""}` : `<div class="noph">${PLATE}</div>`;
  const ms = SC.map(([k, l]) => { const v = Math.max(0, Math.min(5, Number((d.scores || {})[k]) || 0)); return `<span class="m">${l}<span class="dots" role="img" aria-label="${l} ${v} 分">${[1, 2, 3, 4, 5].map(n => `<b${n <= v ? ' class="on"' : ""}></b>`).join("")}</span></span>`; }).join("");
  const mis = fx.length ? `<ol class="fxl">${fx.slice(0, 3).map(t => `<li>${esc(t)}</li>`).join("")}${fx.length > 3 ? '<li class="more">…還有</li>' : ""}</ol>` : (canEdit ? '<p class="fxz">還沒寫失誤</p>' : "");
  return `<article class="card" tabindex="0" role="button" data-id="${esc(d.id)}" aria-label="${esc(d.zh || "未命名")}"><div class="ph">${ph}</div><div class="cb"><span class="crs">${esc(courseOf(d))}${Number(d.minutes) > 0 ? `・${Number(d.minutes)} 分` : ""}</span><h3>${esc(d.zh || "未命名")}</h3><div class="ms">${ms}</div></div>${mis}</article>`;
}
function renderIndex(SM, dates, cur) {
  let h = "", mon = "";
  dates.forEach(dt => {
    if (dt.slice(0, 7) !== mon) { mon = dt.slice(0, 7); h += `<span class="mh">${dt.slice(0, 4)} 年 ${+dt.slice(5, 7)} 月</span>`; }
    const s = sess[dt] || {}, t = SM[dt], nd = dishes.filter(d => d.date === dt).length;
    h += `<button type="button" class="di" data-date="${dt}" aria-current="${dt === cur}"><b>${mdDot(dt)}</b><span class="w">${wk(dt)}・${S(s.title) ? esc(S(s.title)) : nd + " 道"}</span><span class="s">${t && t.total ? `最多失誤 <em>${esc(topTxt(t))}</em>` : "沒有記失誤"}</span></button>`;
  });
  $("#dateList").innerHTML = h;
}
function reviewHTML(dt, s, ds) {
  const r = normRev(s.review);
  if (!r) return "";
  let h = `<h4>Claude 總評${md(r.at) ? `<span class="mut sm">　${md(r.at)}</span>` : ""}</h4>`;
  if (r.summary) h += `<p>${esc(r.summary)}</p>`;
  if (r.focus.length) h += `<div><b class="sm">下次最該注意</b><ol>${r.focus.map(f => `<li>${esc(f)}</li>`).join("")}</ol>${canEdit ? `<button type="button" class="btn sm revNext" data-date="${dt}">放進下次重點</button>` : ""}</div>`;
  if (r.menu.length) h += `<div><b class="sm">英文菜單修正</b>${r.menu.map((m, i) => { const done = ds.some(d => (d.zh || "").trim() === m.zh && d.en === m.fix); return `<div class="fe"><span>${esc(m.zh)}</span>${m.en ? `<s class="en">${esc(m.en)}</s>` : ""}<span class="en">${esc(m.fix)}</span><small>${esc(m.why)}</small>${canEdit ? `<button type="button" class="btn sm revFix" data-date="${dt}" data-i="${i}"${done ? " disabled" : ""}>${done ? "已套用" : "套用"}</button>` : ""}</div>`; }).join("")}</div>`;
  return h;
}
function notesHTML(s) {
  if (canEdit) return `<div class="nc"><label>總時間（分鐘）<input class="sf" data-f="minutes" type="number" min="0" max="900" inputmode="numeric" value="${Number(s.minutes) > 0 ? Number(s.minutes) : ""}" placeholder="例如 330"></label><label>整體心得<textarea class="sf" data-f="reflect" rows="3" placeholder="流程、時間、哪裡卡住">${esc(S(s.reflect))}</textarea></label></div><div class="nc"><label>下次重點<textarea class="sf" data-f="next" rows="6" placeholder="下週六先注意…">${esc(S(s.next))}</textarea></label></div>`;
  const ro = (l, v) => v ? `<div class="ro"><span>${l}</span><p>${esc(v)}</p></div>` : "";
  const a = ro("總時間", Number(s.minutes) > 0 ? Number(s.minutes) + " 分鐘" : "") + ro("整體心得", S(s.reflect)), b = ro("下次重點", S(s.next));
  return (a ? `<div class="nc">${a}</div>` : "") + (b ? `<div class="nc">${b}</div>` : "");
}
function renderDay(dt, SM, dates) {
  const day = $("#day");
  if (!dt) { day.dataset.date = ""; day.innerHTML = loaded ? "" : '<p class="mut">載入中…</p>'; return; }
  day.dataset.date = dt;
  const s = sess[dt] || {}, t = SM[dt];
  const ds = dishes.filter(d => d.date === dt).sort((a, b) => COURSES.indexOf(courseOf(a)) - COURSES.indexOf(courseOf(b)) || (a.created || 0) - (b.created || 0));
  const pd = dates.find(x => x < dt), ps = pd ? (sess[pd] || {}) : {}, pt = pd ? SM[pd] : null;
  const prev = canEdit && pd && (S(ps.next) || (pt && pt.total)) ? `<div class="pn"><span>上次練習（${md(pd)}）</span>${pt && pt.total ? `<p>最多的失誤：<b>${esc(topTxt(pt))}</b></p>` : ""}${S(ps.next) ? `<p>下次重點：${esc(S(ps.next))}</p>` : ""}</div>` : "";
  const menu = COURSES.map(c => { const list = ds.filter(d => courseOf(d) === c); return list.length ? `<div class="course"><div class="cl"><span>${c}<span class="en">${CEN[c]}</span></span></div>${list.map(d => `<button type="button" class="mi" data-id="${esc(d.id)}"><b>${esc(d.zh || "未命名")}</b>${d.en ? `<span class="en">${esc(d.en)}</span>` : (canEdit ? '<span class="noen">還沒寫英文菜名</span>' : "")}</button>`).join("")}</div>` : ""; }).join("");
  const title = canEdit ? `<input class="sf tt" data-f="title" value="${esc(S(s.title))}" placeholder="這次練的菜單／題組" aria-label="這次練的菜單">` : (S(s.title) ? `<div class="tt">${esc(S(s.title))}</div>` : "");
  const rv = reviewHTML(dt, s, ds);
  day.innerHTML = `<div class="dhd"><div><b>${mdDot(dt)}</b><span class="en">${esc(enDate(dt))}, ${dt.slice(0, 4)}</span><span class="dd">${wk(dt)}・${ds.length} 道成品</span></div>${canEdit ? `<button class="btn sm addHere" type="button" data-date="${dt}">＋ 這天的成品</button>` : ""}</div>
${prev}
<div class="dg"><div class="mc">${title}${menu || '<p class="mut sm">還沒有成品。</p>'}${t && t.total ? `<div class="wm">這天最多的失誤<b>${esc(topTxt(t))}</b></div>` : ""}</div>
<div class="plates">${ds.map(card).join("") || '<p class="mut">這天還沒有成品。</p>'}</div></div>
<div class="notes">${notesHTML(s)}${rv ? `<div class="rv">${rv}</div>` : ""}</div>`;
  hydrate(day);
}
function renderLog() {
  const dates = dateList(), SM = {}; sessList().forEach(s => SM[s.date] = s);
  const cur = selDate && dates.includes(selDate) ? selDate : (dates[0] || null);
  const none = loaded && !dates.length;
  $("#empty").classList.toggle("hid", !none); $("#lay").classList.toggle("hid", none);
  $("#empOwner").classList.toggle("hid", !canEdit); $("#empGuest").classList.toggle("hid", canEdit);
  $("#empTitle").textContent = canEdit ? "練完之後" : "還沒有練習紀錄";
  renderIndex(SM, dates, cur);
  const ae = document.activeElement, day = $("#day");
  if (ae && day.contains(ae) && /INPUT|TEXTAREA/.test(ae.tagName) && day.dataset.date === cur) { pendingLog = true; return; }
  renderDay(cur, SM, dates);
}
function renderMis() {
  const t = tally(allFixes()), ss = sessList(), wins = {};
  ss.forEach(s => s.top.forEach(c => wins[c] = (wins[c] || 0) + 1));
  const withM = ss.filter(s => s.total).length;
  $("#fxHead").textContent = t.total ? `最常失誤：${t.top.join("、")}` : "失誤分析";
  $("#fxSub").textContent = t.total ? `有記失誤的 ${withM} 次練習裡，` + t.top.map(c => `${c}有 ${wins[c] || 0} 次是當天最多`).join("、") + "。下面依多到少排。" : "每一點失誤會依內容歸到一個部分（擺盤、火候熟度、醬汁…），這裡依日期看每一次最常失誤的是哪裡。";
  $("#catBars").innerHTML = t.arr.map(([c, v]) => `<div class="br${t.top.includes(c) ? " top" : ""}"><span class="bl">${esc(c)}</span><span class="bt"><i style="width:${v / t.max * 100}%"></i></span></div>`).join("");
  $("#sessMis").innerHTML = ss.map(s => {
    const others = s.arr.filter(([c]) => !s.top.includes(c)).map(([c]) => esc(c)).join("、");
    return `<div class="sx"><a class="sd" href="#d-${s.date}"><b>${mdDot(s.date)}</b><span>${wk(s.date)}・${s.dishes} 道</span></a><div>${s.total ? `<div class="stp"><span class="big">${esc(s.top.join("、"))}</span>${s.streak > 1 ? `<span class="stk">連續 ${s.streak} 次最多</span>` : ""}</div>${others ? `<div class="so">其他：${others}</div>` : ""}<ol>${s.list.filter(f => s.top.includes(f.cat)).map(f => `<li>${esc(f.text)} <small>${esc(f.dish.zh || "未命名")}</small></li>`).join("")}</ol>` : '<span class="sz">這天沒有記失誤。</span>'}</div></div>`;
  }).join("") || '<p class="mut">還沒有練習紀錄。</p>';
}
function cols(el, data, fmt) {
  const mx = Math.max(0, ...data.map(d => d.v || 0));
  el.innerHTML = data.some(d => d.v != null) ? data.map((d, i) => `<div class="col${i === data.length - 1 ? " last" : ""}"><span class="v">${d.v == null ? "–" : fmt(d.v)}</span><i style="height:${d.v == null || !mx ? 0 : Math.max(2, Math.round(d.v / mx * 110))}px"></i><span class="x">${md(d.date)}</span></div>`).join("") : '<p class="mut sm">還沒有資料。</p>';
}
function renderProg() {
  const ds = [...new Set(dishes.map(d => d.date))].sort();
  const rows = ds.map(dt => { const sc = dishes.filter(d => d.date === dt).map(avgScore).filter(v => v != null), m = Number((sess[dt] || {}).minutes); return { date: dt, score: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null, time: m > 0 ? m : null }; });
  cols($("#cSc"), rows.map(r => ({ date: r.date, v: r.score })), v => v.toFixed(1));
  cols($("#cTime"), rows.map(r => ({ date: r.date, v: r.time })), v => String(Math.round(v)));
  const rr = rows.filter(r => r.score != null);
  if (rr.length >= 2) {
    const a = rr[0].score, b = rr[rr.length - 1].score;
    $("#pgHead").textContent = b > a ? `平均自評從 ${a.toFixed(1)} 升到 ${b.toFixed(1)}` : b < a ? `平均自評從 ${a.toFixed(1)} 降到 ${b.toFixed(1)}` : `平均自評持平在 ${b.toFixed(1)}`;
    $("#pgSub").textContent = `比較第一次（${md(rr[0].date)}）和最近一次（${md(rr[rr.length - 1].date)}）練習。`;
  } else { $("#pgHead").textContent = "進步"; $("#pgSub").textContent = "練兩次以上，就看得到每次的變化。"; }
  const groups = {}; dishes.forEach(d => { const k = (d.zh || "").trim(); if (k) (groups[k] = groups[k] || []).push(d); });
  const multi = Object.entries(groups).filter(([, a]) => a.length > 1).map(([k, a]) => [k, a.slice().sort((x, y) => x.date.localeCompare(y.date) || (x.created || 0) - (y.created || 0))]).sort((a, b) => b[1].length - a[1].length || b[1][b[1].length - 1].date.localeCompare(a[1][a[1].length - 1].date));
  $("#cmpList").innerHTML = multi.map(([k, a]) => {
    const en = a.slice().reverse().find(d => d.en);
    return `<div class="cmp"><div><h3>${esc(k)}</h3>${en ? `<span class="en">${esc(en.en)}</span>` : ""}<p class="sm mut">練了 ${a.length} 次，由左到右是舊到新</p></div><div class="atts">${a.map(d => {
      const p = (d.photos || []).find(x => IDRE.test(x)), sc = avgScore(d), cats = tally((d.fixes || []).filter(validF).map(f => ({ cat: catOf(f) }))).arr.map(x => x[0]);
      return `<button type="button" class="att" data-id="${esc(d.id)}"><span class="im">${p ? thumbImg(p, k + " " + md(d.date)) : `<span class="noph">${PLATE}</span>`}</span><span class="d">${mdDot(d.date)}</span><span class="k">${cats.length ? "失誤：" + esc(cats.slice(0, 2).join("、")) : "沒有記失誤"}${sc != null ? "・自評 " + sc.toFixed(1) : ""}</span></button>`;
    }).join("")}</div></div>`;
  }).join("") || '<p class="mut">同一道菜（中文菜名一樣）練兩次以上，這裡會把每一次的照片並排，看得出有沒有進步。</p>';
  hydrate($("#cmpList"));
}
function renderGal() {
  $("#gchips").innerHTML = ["全部", ...COURSES].map(c => `<button type="button" class="chip" aria-pressed="${c === galCourse}" data-c="${c}">${c}</button>`).join("");
  const q = galQ.trim().toLowerCase(), by = {};
  dishes.filter(d => (galCourse === "全部" || courseOf(d) === galCourse) && (!q || ((d.zh || "") + " " + (d.en || "")).toLowerCase().includes(q))).sort((a, b) => COURSES.indexOf(courseOf(a)) - COURSES.indexOf(courseOf(b))).forEach(d => { const ps = (d.photos || []).filter(p => IDRE.test(p)); if (ps.length) (by[d.date] = by[d.date] || []).push(...ps.map(p => ({ d, p }))); });
  const keys = Object.keys(by).sort().reverse();
  $("#gal").innerHTML = keys.map(dt => { const ti = S((sess[dt] || {}).title); return `<section class="gd"><a class="gh" href="#d-${dt}"><b>${mdDot(dt)}</b><span>${dt.slice(0, 4)}・${wk(dt)}${ti ? "・" + esc(ti) : ""}</span></a><div class="gg">${by[dt].map(({ d, p }) => `<figure class="gi" tabindex="0" role="button" data-id="${esc(d.id)}">${thumbImg(p, d.zh || "成品")}<figcaption><b>${esc(d.zh || "未命名")}</b><span>${esc(courseOf(d))}</span></figcaption></figure>`).join("")}</div></section>`; }).join("") || `<p class="mut" style="padding-top:20px">${dishes.length ? "沒有符合的照片。" : "還沒有照片。"}</p>`;
  hydrate($("#gal"));
}
function renderAll() { renderTop(); renderLog(); renderMis(); renderProg(); renderGal(); }
function route() {
  let h = location.hash.slice(1);
  if (/^d-\d{4}-\d\d-\d\d$/.test(h)) { selDate = h.slice(2); h = "log"; }
  const v = ["log", "mistakes", "progress", "gallery"].includes(h) ? h : "log";
  $$(".tab").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + v ? "page" : "false"));
  $("#vLog").classList.toggle("hid", v !== "log"); $("#vMis").classList.toggle("hid", v !== "mistakes"); $("#vProg").classList.toggle("hid", v !== "progress"); $("#vGal").classList.toggle("hid", v !== "gallery");
  if (v === "log") renderLog();
}

/* ---------- 每天的筆記 ---------- */
function saveSess(dt) {
  const el = $("#day"); if (!el || el.dataset.date !== dt || !canEdit) return Promise.resolve();
  const o = { ...(sess[dt] || {}), date: dt };
  el.querySelectorAll(".sf").forEach(i => { const f = i.dataset.f; if (f === "minutes") { const m = parseInt(i.value, 10); o.minutes = m > 0 ? m : null; } else o[f] = i.value.trim(); });
  sess[dt] = o;
  return write("sessions/" + dt, () => setDoc(doc(db, "sessions", dt), o));
}
function toNext(dt) {
  const r = normRev((sess[dt] || {}).review), ta = $('#day textarea[data-f="next"]'); if (!r || !ta || $("#day").dataset.date !== dt) return;
  const add = r.focus.map(f => "・" + f).join("\n"), cur = ta.value.trim();
  ta.value = cur && !cur.includes(add) ? cur + "\n" + add : add;
  saveSess(dt).then(() => flash("已放進下次重點"), e => flash(dbErr(e)));
}
function applyFix(dt, i) {
  const r = normRev((sess[dt] || {}).review), m = r && r.menu[i]; if (!m) return;
  const d = dishes.find(x => x.date === dt && (x.zh || "").trim() === m.zh);
  if (!d) { flash(`找不到「${m.zh}」，可能菜名改過了。`); return; }
  write("dishes/" + d.id, () => updateDoc(doc(db, "dishes", d.id), { en: m.fix, updated: Date.now() })).then(() => flash("已更新英文菜名"), e => flash(dbErr(e)));
}

/* ---------- 新增／編輯成品 ---------- */
const dlg = $("#dlg");
$("#fCourse").innerHTML = COURSES.map(c => `<option value="${c}">${c}　${CEN[c]}</option>`).join("");
function openEd(d, date) {
  if (!d && !canEdit) return;
  const base = d ? JSON.parse(JSON.stringify(d)) : { id: null, date: date || lastSat(), course: "主菜", zh: "", en: "", photos: [], minutes: null, scores: {}, good: "", teacher: "", fixes: [] };
  ed = { ...base, isNew: !d, photos: (base.photos || []).filter(p => IDRE.test(p)).map(id => ({ id })), fixes: (base.fixes || []).filter(validF).map(f => ({ id: f.id || uid(), text: String(f.text), cat: CATS.includes(f.cat) ? f.cat : "", ct: CATS.includes(f.cat) ? (typeof f.ct === "string" ? f.ct : String(f.text)) : "" })), scores: { ...(base.scores || {}) }, added: [], removed: [], dirty: false, main: 0, saved: false };
  if (canEdit && !ed.fixes.length) ed.fixes.push({ id: uid(), text: "", cat: "", ct: "" });
  $("#fDate").value = DRE.test(ed.date) ? ed.date : lastSat(); $("#fCourse").value = courseOf(ed);
  $("#fZh").value = ed.zh || ""; $("#fEn").value = ed.en || ""; $("#fMin").value = Number(ed.minutes) > 0 ? ed.minutes : "";
  $("#fGood").value = ed.good || ""; $("#fTeach").value = ed.teacher || "";
  $("#goodWrap").classList.toggle("hid", !canEdit && !S(ed.good)); $("#teachWrap").classList.toggle("hid", !canEdit && !S(ed.teacher));
  $("#dTitle").textContent = d ? (canEdit ? "編輯成品" : (d.zh || "成品紀錄")) : "新增成品";
  $("#fs").disabled = !canEdit; $("#drop").classList.toggle("hid", !canEdit); $("#fxAdd").classList.toggle("hid", !canEdit); $("#fxHint").classList.toggle("hid", !canEdit);
  $("#del").classList.toggle("hid", !d || !canEdit); $("#del").textContent = "刪除";
  $("#save").classList.toggle("hid", !canEdit); $("#cancel").textContent = canEdit ? "取消" : "關閉"; $("#cancel").dataset.c = "";
  flashEd(""); renderPhotos(); renderScores(); renderFixRows(); renderPrev();
  dlg.showModal();
}
function renderPhotos() {
  const ps = ed.photos, m = Math.max(0, Math.min(ed.main, ps.length - 1)); ed.main = m;
  const p = ps[m];
  $("#phMain").innerHTML = !p ? `<div class="noph">${PLATE}</div>` : p.up ? '<span class="upl">照片處理中…</span>' : `<img data-full="${esc(p.id)}" alt="成品照片 ${m + 1}">`;
  $("#phThumbs").innerHTML = ps.length > 1 || canEdit && ps.length ? ps.map((p, i) => `<div class="th${i === m ? " on" : ""}"><button type="button" class="thb" data-i="${i}" aria-label="看第 ${i + 1} 張">${p.up ? "…" : thumbImg(p.id, "")}</button>${canEdit && !p.up ? `<button type="button" class="rm phx" data-i="${i}" aria-label="移除第 ${i + 1} 張">×</button>` : ""}</div>`).join("") : "";
  $$("#phMain img, #phThumbs img").forEach(img => { const id = img.dataset.full || img.dataset.thumb; img.dataset.obs = "1"; if (img.dataset.full) { if (tCache.has(id)) showPic(img, getThumb(id)); showPic(img, getFull(id)); } else showPic(img, getThumb(id)); });
}
function renderScores() {
  $("#scores").innerHTML = SC.map(([k, l]) => { const v = Number(ed.scores[k]) || 0; return `<div class="sr"><span>${l}</span><div class="seg" role="group" aria-label="${l}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="sv" data-k="${k}" data-v="${n}" aria-pressed="${v >= n}" aria-label="${l} ${n} 分">${n}</button>`).join("")}</div></div>`; }).join("");
}
function syncFix() { $$("#fxRows .fr").forEach(r => { const f = ed.fixes[+r.dataset.i]; if (f) f.text = r.querySelector(".frt").value; }); }
function renderFixRows() {
  const list = canEdit ? ed.fixes : ed.fixes.filter(f => S(f.text));
  $("#fxRows").innerHTML = list.map((f, i) => `<li class="fr" data-i="${i}"><span class="no">${i + 1}.</span><input class="frt" value="${esc(f.text)}" placeholder="第 ${i + 1} 點：哪裡失誤了" aria-label="第 ${i + 1} 點失誤">${canEdit ? `<button type="button" class="rm frx" aria-label="刪除第 ${i + 1} 點">×</button>` : "<span></span>"}</li>`).join("") || '<li class="mut sm">沒有記失誤。</li>';
}
function renderPrev() {
  if (!ed) return;
  const name = $("#fZh").value.trim(), pv = canEdit && name ? prevMis(name, ed.id) : null;
  $("#prevBox").classList.toggle("hid", !pv); if (!pv) return;
  $("#prevHead").textContent = `這道菜上次（${md(pv.dish.date)}）的失誤`;
  $("#prevList").innerHTML = pv.list.map(t => `<li>${esc(t)}</li>`).join("");
}
async function addFiles(files) {
  if (!canEdit || !ed) return;
  const mine = ed, list = [...files].filter(f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
  if (!list.length) { flashEd("請選照片檔。"); return; }
  for (const f of list) {
    const ph = { up: true }; mine.photos.push(ph); mine.main = mine.photos.length - 1; if (ed === mine) renderPhotos();
    try {
      const id = doc(collection(db, "photos")).id;
      await storePhoto(id, f);
      ph.id = id; ph.up = false; mine.added.push(id); mine.dirty = true;
    } catch (e) {
      mine.photos.splice(mine.photos.indexOf(ph), 1);
      if (ed === mine) flashEd(e && e.code ? dbErr(e) : "讀不了這張照片（可能是 HEIC），請改用 JPG 或截圖後上傳。");
    }
    if (ed === mine) renderPhotos();
  }
}
async function save() {
  if (!canEdit || !db || !ed) return;
  if (ed.photos.some(p => p.up)) { flashEd("照片還在處理，等一下再存。"); return; }
  syncFix();
  const zh = $("#fZh").value.trim();
  if (!zh && !ed.photos.length) { flashEd("至少放一張照片或寫菜名。"); return; }
  const mine = ed; $("#save").disabled = true; flashEd("儲存中…");
  try {
    const date = DRE.test($("#fDate").value) ? $("#fDate").value : lastSat();
    const id = mine.id || doc(collection(db, "dishes")).id;
    const scores = {}; SC.forEach(([k]) => scores[k] = Number(mine.scores[k]) || 0);
    const m = parseInt($("#fMin").value, 10);
    const fixes = mine.fixes.map(f => ({ ...f, text: String(f.text || "").trim() })).filter(f => f.text).map(f => {
      const keep = CATS.includes(f.cat) && f.ct === f.text;
      return { id: f.id || uid(), text: f.text, cat: keep ? f.cat : kwCat(f.text), ct: f.text };
    });
    const data = { date, course: $("#fCourse").value, zh, en: $("#fEn").value.trim(), photos: mine.photos.map(p => p.id), minutes: m > 0 ? m : null, scores, good: $("#fGood").value.trim(), teacher: $("#fTeach").value.trim(), fixes, created: mine.created || Date.now(), updated: Date.now() };
    await write("dishes/" + id, () => setDoc(doc(db, "dishes", id), data));
    mine.removed.forEach(deletePhoto);
    mine.saved = true; dlg.close(); flash(`已儲存「${zh || "未命名"}」`);
    selDate = date;
    if (location.hash !== "#d-" + date) location.hash = "d-" + date; else renderLog();
  } catch (e) { flashEd(dbErr(e)); }
  finally { $("#save").disabled = false; }
}
async function delDish() {
  const b = $("#del");
  if (b.textContent !== "確定刪除？") { b.textContent = "確定刪除？"; flashEd("再按一次就會刪除這道菜和它的照片。"); return; }
  const mine = ed;
  try {
    await write("dishes/" + mine.id, () => deleteDoc(doc(db, "dishes", mine.id)));
    [...mine.photos.map(p => p.id), ...mine.removed].filter(Boolean).forEach(deletePhoto);
    mine.saved = true; mine.added = []; dlg.close(); flash("已刪除");
  } catch (e) { flashEd(dbErr(e)); }
}

/* ---------- 備份：匯出／匯入 ---------- */
const cleanDish = (d, photoOK) => ({
  date: d.date, course: COURSES.includes(d.course) ? d.course : "其他", zh: S(d.zh), en: S(d.en),
  photos: A(d.photos).filter(p => IDRE.test(p) && photoOK(p)),
  minutes: Number(d.minutes) > 0 ? Math.round(Number(d.minutes)) : null,
  scores: Object.fromEntries(SC.map(([k]) => [k, Math.max(0, Math.min(5, Math.round(Number((d.scores || {})[k]) || 0)))])),
  good: S(d.good), teacher: S(d.teacher),
  fixes: A(d.fixes).filter(validF).map(f => { const text = String(f.text).trim(); return { id: IDRE.test(f.id || "") ? f.id : uid(), text, cat: catOf(f), ct: text }; }),
  created: Number(d.created) || Date.now(), updated: Number(d.updated) || Date.now()
});
const cleanSess = s => { const o = { date: s.date, title: S(s.title), reflect: S(s.reflect), next: S(s.next), minutes: Number(s.minutes) > 0 ? Math.round(Number(s.minutes)) : null }; const r = normRev(s.review); if (r) o.review = r; return o; };
async function exportAll() {
  if (busyIO) return; busyIO = true;
  try {
    const ids = [...new Set(dishes.flatMap(d => A(d.photos).filter(p => IDRE.test(p))))], photos = {};
    for (let i = 0; i < ids.length; i++) { flash(`打包照片 ${i + 1}/${ids.length}…`, 60000); const u = await getFull(ids[i]); if (u) photos[ids[i]] = u; }
    const out = { app: "western-practice", version: 1, exportedAt: new Date().toISOString(), dishes: dishes.map(d => ({ id: d.id, ...cleanDish(d, () => true) })), sessions: Object.keys(sess).map(k => ({ id: k, ...cleanSess(sess[k]) })), photos };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
    a.download = `western-practice-backup-${today()}.json`; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
    flash("備份檔已下載");
  } catch (e) { flash("匯出失敗：" + dbErr(e)); }
  finally { busyIO = false; }
}
async function importFile(file) {
  if (!canEdit || busyIO || !file) return;
  busyIO = true;
  try {
    const j = JSON.parse(await file.text());
    if (!j || j.app !== "western-practice" || !Array.isArray(j.dishes)) throw new Error("format");
    const photos = j.photos && typeof j.photos === "object" ? j.photos : {};
    const ok = new Set();
    const ids = Object.keys(photos).filter(id => IDRE.test(id) && typeof photos[id] === "string" && DURL.test(photos[id]));
    for (let i = 0; i < ids.length; i++) {
      flash(`匯入照片 ${i + 1}/${ids.length}…`, 60000);
      const blob = await (await fetch(photos[ids[i]])).blob();
      await storePhoto(ids[i], blob); ok.add(ids[i]);
    }
    const ds = j.dishes.filter(d => d && IDRE.test(d.id || "") && DRE.test(d.date || ""));
    for (let i = 0; i < ds.length; i++) { flash(`匯入成品 ${i + 1}/${ds.length}…`, 60000); await setDoc(doc(db, "dishes", ds[i].id), cleanDish(ds[i], p => ok.has(p))); }
    const ss = A(j.sessions).filter(s => s && DRE.test(s.id || s.date || ""));
    for (const s of ss) { const dt = DRE.test(s.id || "") ? s.id : s.date; const o = Object.fromEntries(Object.entries(cleanSess({ ...s, date: dt })).filter(([, v]) => v !== "" && v != null)); await setDoc(doc(db, "sessions", dt), o, { merge: true }); }
    flash(`匯入完成：${ds.length} 道成品、${ok.size} 張照片`, 5000);
  } catch (e) {
    flash(e && e.message === "format" ? "這不是練習本的備份檔。" : e instanceof SyntaxError ? "檔案讀不了，確認選的是 .json 備份檔。" : "匯入失敗：" + dbErr(e), 6000);
  } finally { busyIO = false; }
}

/* ---------- 登入 ---------- */
function applyRole() {
  const email = (user && user.email || "").toLowerCase();
  canEdit = !!(db && user && email && ((ownerEmail && email === ownerEmail) || (ownerHash && userHash === ownerHash)));
  $("#addBtn").classList.toggle("hid", !canEdit);
  $("#loginBtn").classList.toggle("hid", !!user || !db);
  $("#ownerActs").classList.toggle("hid", !user);
  $("#expBtn").classList.toggle("hid", !canEdit); $("#impBtn").classList.toggle("hid", !canEdit);
  $("#whoami").textContent = user ? (user.email || "") : "";
  setStatus("role", user && !canEdit ? (ownerEmail || ownerHash ? "這個帳號只能瀏覽，不能修改。" : "config.js 還沒填 ownerEmail，所以沒有人能修改。") : "");
}
async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) { await signInWithRedirect(auth, provider); return; }
    if (e && e.code === "auth/unauthorized-domain") { flash("這個網址還沒加進 Firebase 的「授權網域」（見 README 第 3 步）。", 7000); return; }
    if (e && (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request")) return;
    flash("登入失敗：" + (e && e.code || "請再試一次"), 6000);
  }
}

/* ---------- 事件 ---------- */
window.addEventListener("hashchange", route);
document.addEventListener("click", e => {
  const t = e.target;
  const di = t.closest(".di[data-date]"); if (di) { selDate = di.dataset.date; if (location.hash !== "#d-" + selDate) location.hash = "d-" + selDate; else renderLog(); return; }
  const c = t.closest(".card[data-id],.gi[data-id],.mi[data-id],.att[data-id]");
  if (c && !t.closest("dialog")) { const d = dishes.find(x => x.id === c.dataset.id); if (d) openEd(d); return; }
  if (t.closest("#addBtn,#addFirst")) { openEd(null); return; }
  if (t.closest("#impBtn,#impFirst")) { $("#impFile").click(); return; }
  if (t.closest("#expBtn")) { exportAll(); return; }
  if (t.closest("#loginBtn")) { login(); return; }
  if (t.closest("#logoutBtn")) { signOut(auth); return; }
  const ah = t.closest(".addHere"); if (ah) { openEd(null, ah.dataset.date); return; }
  const ch = t.closest(".chip"); if (ch) { galCourse = ch.dataset.c; renderGal(); return; }
  const rn = t.closest(".revNext"); if (rn) { toNext(rn.dataset.date); return; }
  const rf = t.closest(".revFix"); if (rf) { applyFix(rf.dataset.date, +rf.dataset.i); return; }
  if (!ed) return;
  const sv = t.closest(".sv"); if (sv) { const k = sv.dataset.k, v = +sv.dataset.v; ed.scores[k] = (Number(ed.scores[k]) || 0) === v ? 0 : v; ed.dirty = true; renderScores(); return; }
  const th = t.closest(".thb"); if (th) { ed.main = +th.dataset.i; renderPhotos(); return; }
  const px = t.closest(".phx"); if (px) { const p = ed.photos.splice(+px.dataset.i, 1)[0]; if (p && p.id) { if (ed.added.includes(p.id)) { ed.added = ed.added.filter(x => x !== p.id); deletePhoto(p.id); } else ed.removed.push(p.id); } ed.dirty = true; renderPhotos(); return; }
  const fx = t.closest(".frx"); if (fx) { syncFix(); ed.fixes.splice(+fx.closest(".fr").dataset.i, 1); if (!ed.fixes.length) ed.fixes.push({ id: uid(), text: "", cat: "", ct: "" }); ed.dirty = true; renderFixRows(); return; }
  if (t.closest("#fxAdd")) { syncFix(); ed.fixes.push({ id: uid(), text: "", cat: "", ct: "" }); renderFixRows(); const r = $$("#fxRows .frt"); r[r.length - 1].focus(); return; }
  if (t.closest("#del")) { delDish(); return; }
  if (t.closest("#dClose,#cancel")) {
    const cb = $("#cancel");
    if (canEdit && (ed.dirty || ed.added.length) && cb.dataset.c !== "1") { cb.dataset.c = "1"; cb.textContent = "確定放棄？"; flashEd("還沒儲存。再按一次「確定放棄？」就不留這次的修改。"); return; }
    dlg.close();
  }
});
document.addEventListener("keydown", e => {
  const t = e.target;
  if ((e.key === "Enter" || e.key === " ") && t.matches(".card[data-id],.gi[data-id]")) { e.preventDefault(); t.click(); return; }
  if (e.key === "Enter" && !e.isComposing && t.classList.contains("frt") && ed && canEdit) {
    e.preventDefault(); syncFix(); const i = +t.closest(".fr").dataset.i;
    ed.fixes.splice(i + 1, 0, { id: uid(), text: "", cat: "", ct: "" }); renderFixRows(); $$("#fxRows .frt")[i + 1].focus();
  }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.classList.contains("sf")) { if (!canEdit) return; saveSess($("#day").dataset.date).then(() => flash("已存這天的筆記"), err => flash(dbErr(err))); }
  else if (t.id === "file") { addFiles(t.files); t.value = ""; }
  else if (t.id === "impFile") { importFile(t.files[0]); t.value = ""; }
});
$("#day").addEventListener("focusout", () => setTimeout(() => { if (pendingLog && !$("#day").contains(document.activeElement)) { pendingLog = false; renderLog(); } }, 0));
let pt; $("#fZh").addEventListener("input", () => { clearTimeout(pt); pt = setTimeout(renderPrev, 300); });
$("#f").addEventListener("input", () => { if (ed) ed.dirty = true; });
$("#f").addEventListener("submit", e => { e.preventDefault(); save(); });
$("#gq").addEventListener("input", e => { galQ = e.target.value; renderGal(); });
const drop = $("#drop");
["dragenter", "dragover"].forEach(n => dlg.addEventListener(n, e => { if (!canEdit) return; e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(n => dlg.addEventListener(n, () => drop.classList.remove("over")));
dlg.addEventListener("drop", e => { if (!canEdit) return; e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
dlg.addEventListener("cancel", e => { if (ed && canEdit && (ed.dirty || ed.added.length)) { e.preventDefault(); $("#cancel").click(); } });
dlg.addEventListener("close", () => { if (ed && !ed.saved) ed.added.forEach(deletePhoto); ed = null; });

/* ---------- 啟動 ---------- */
const title = S(CFG.siteTitle) || "週六西餐練習本", sub = S(CFG.siteSubtitle) || "Saturday Practice · Western Cuisine";
document.title = title; $("#siteTitle").textContent = title; $("#siteSub").textContent = sub; $("#footName").textContent = sub;
route(); renderAll();
const conf = CFG.firebaseConfig || {};
if (!S(conf.apiKey) || !S(conf.projectId)) {
  loaded = true; setStatus("conn", "網站還沒接上 Firebase：請照 README 的步驟，把設定貼進 config.js。"); $("#loginBtn").classList.add("hid"); renderAll();
} else {
  try {
    const app = initializeApp(conf);
    db = getFirestore(app); auth = getAuth(app);
    getRedirectResult(auth).catch(e => { if (e && e.code === "auth/unauthorized-domain") flash("這個網址還沒加進 Firebase 的「授權網域」（見 README 第 3 步）。", 7000); });
    onAuthStateChanged(auth, async u => { user = u; userHash = u && u.email ? await sha256(u.email.toLowerCase()) : ""; applyRole(); renderAll(); });
    applyRole();
    const tm = setTimeout(() => { if (!loaded) setStatus("conn", "還連不上資料，可能是網路問題，稍等一下。"); }, 10000);
    const fail = e => { clearTimeout(tm); loaded = true; setStatus("conn", e && e.code === "permission-denied" ? "讀不到資料：Firestore 規則還沒設定好（見 README 第 4 步）。" : "讀取紀錄失敗，重新整理頁面試試。"); renderAll(); };
    onSnapshot(collection(db, "dishes"), s => {
      dishes = s.docs.map(x => ({ id: x.id, ...x.data() })).filter(d => DRE.test(d.date || ""));
      if (!s.metadata.fromCache && !loaded) { loaded = true; clearTimeout(tm); setStatus("conn", ""); }
      renderAll();
    }, fail);
    onSnapshot(collection(db, "sessions"), s => { sess = {}; s.docs.forEach(x => { if (DRE.test(x.id)) sess[x.id] = { ...x.data(), date: x.id }; }); renderAll(); }, () => {});
  } catch (e) { console.error(e); loaded = true; setStatus("conn", "Firebase 設定有誤，請檢查 config.js。"); renderAll(); }
}
