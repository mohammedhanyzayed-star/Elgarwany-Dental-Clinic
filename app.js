import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc as fsDoc, collection as fsCol, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, query, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const CFG = {
  apiKey: "AIzaSyAGof4OrUztyOA0bE_EGNi1acvmq-FDhlE",
  authDomain: "clinic-system-new.firebaseapp.com",
  projectId: "clinic-system-new",
  storageBucket: "clinic-system-new.firebasestorage.app",
  messagingSenderId: "288541243268",
  appId: "1:288541243268:web:413852b1fd67f6e04b8fd1"
};
const FB = initializeApp(CFG), auth = getAuth(FB), FS = getFirestore(FB);
const MAILDOM = '@elgarwany.clinic';
(() => {
'use strict';
/* ========== أدوات ========== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return ymd(d); };
const fmtDate = (s, long) => s ? new Date(s + 'T12:00').toLocaleDateString('ar-EG', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtTime = t => { if (!t) return '—'; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }); };
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const money = n => num(n).toLocaleString('ar-EG') + ' ج';
const initial = n => (String(n || '').replace(/^د\.?\s*/, '').trim()[0]) || '؟';
const ROLES = { admin: 'أدمن · دكتورة', doctor: 'دكتور', assistant: 'أسيستنت' };
const STATUS = { scheduled: 'محجوز', arrived: 'في الانتظار', inroom: 'داخل الكشف', done: 'تم', cancelled: 'ملغي', noshow: 'لم يحضر' };
const TYPES = ['كشف', 'إعادة كشف', 'حشو', 'علاج عصب', 'خلع', 'تنظيف وتلميع', 'تركيبات', 'تقويم', 'تبييض', 'زراعة', 'أشعة', 'أخرى'];
const KINDS = { before: 'قبل العلاج', after: 'بعد العلاج', xray: 'أشعة', other: 'أخرى' };

const S = {
  db: null, me: null, unsubs: [], photosUnsub: null, photosFor: null, pcache: {}, settingUp: false, justLoggedIn: false, watching: false,
  users: [], patients: [], visits: [], bookings: [], hours: [], photos: [], loaded: {},
  view: 'today', pid: null, tab: 'history', docFilter: 'all', day: today(), q: '', prevStatus: null, fails: 0
};
S.db = {
  doc(p) { const [c, i] = p.split('/'); const r = fsDoc(FS, c, i); return { set: d => setDoc(r, d), update: d => updateDoc(r, d), delete: () => deleteDoc(r), get: () => getDoc(r) }; },
  collection(c) { const r = fsCol(FS, c); return { get: () => getDocs(r), onSnapshot: (n, e) => onSnapshot(r, n, e) }; }
};
const byId = (arr, id) => arr.find(x => x.id === id);
const uName = id => byId(S.users, id)?.name || '—';
const pName = id => byId(S.patients, id)?.name || 'مريض محذوف';
const isClin = () => S.me && (S.me.role === 'admin' || S.me.role === 'doctor');
const isAdmin = () => S.me && S.me.role === 'admin';
const resolveId = id => { let u = byId(S.users, id), n = 0; while (u && u.replacedBy && n++ < 6) { id = u.replacedBy; u = byId(S.users, id); } return id; };
const isMine = id => S.me && id && resolveId(id) === S.me.id;
const doctors = () => S.users.filter(u => u.active !== false && (u.role === 'admin' || u.role === 'doctor'));

function toast(msg, bad) {
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3800);
}
async function dbDo(fn) {
  try { return await fn(); }
  catch (e) {
    if (e && (e.code === 'unavailable' || e.code === 'resource-exhausted')) { await new Promise(r => setTimeout(r, 600 + Math.random() * 600)); try { return await fn(); } catch (e2) { e = e2; } }
    const m = e && e.code === 'resource-exhausted' ? 'تجاوزنا حد الاستخدام اليومي، جرّب بعد شوية' : e && e.code === 'permission-denied' ? 'مفيش صلاحية لحسابك على العملية دي' : 'حصلت مشكلة في الحفظ، جرّب تاني';
    toast(m, true); throw e;
  }
}

/* ========== الحسابات (Firebase Auth) ========== */
async function createAuthUser(email, pw) {
  const sec = initializeApp(CFG, 'sec' + uid());
  try { const a = getAuth(sec); const c = await createUserWithEmailAndPassword(a, email, pw); await signOut(a); return c.user.uid; }
  finally { deleteApp(sec).catch(() => { }); }
}
const authMsg = e => {
  const c = e && e.code || '';
  if (c === 'auth/email-already-in-use') return 'اسم المستخدم ده متاخد';
  if (c === 'auth/weak-password') return 'كلمة المرور ضعيفة (٨ حروف على الأقل)';
  if (c === 'auth/too-many-requests') return 'محاولات كتير، استنى شوية وجرّب تاني';
  if (c === 'auth/network-request-failed') return 'مفيش اتصال بالنت';
  return 'حصلت مشكلة، جرّب تاني';
};

/* ========== الاشتراكات ========== */
function subscribe(col, key, onFirst) {
  const un = S.db.collection(col).onSnapshot(snap => {
    S[key] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
    const first = !S.loaded[key] && !snap.metadata.fromCache;
    if (!snap.metadata.fromCache) S.loaded[key] = true;
    if (key === 'visits') watchArrivals();
    if (key === 'bookings') watchBookings();
    if (key === 'users' && S.me) {
      const m = byId(S.users, S.me.id);
      if (!m || m.active === false) { toast('تم إيقاف حسابك', true); logout(); return; }
      S.me = m; fillMe();
    }
    if (first && onFirst) onFirst();
    scheduleRender();
  }, e => { console.warn(col, e); if (e && e.code === 'permission-denied') toast('مفيش صلاحية لقراءة البيانات', true); });
  S.unsubs.push(un); return un;
}
function startSubs() { if (S.unsubs.length) return; S.loaded = {}; subscribe('users', 'users'); subscribe('patients', 'patients'); subscribe('visits', 'visits'); subscribe('bookings', 'bookings'); subscribe('hours', 'hours'); }
function stopSubs() { S.unsubs.forEach(f => { try { f(); } catch (e) { } }); S.unsubs = []; if (S.photosUnsub) { S.photosUnsub(); S.photosUnsub = null; S.photosFor = null; } S.users = []; S.patients = []; S.visits = []; S.bookings = []; S.hours = []; S.photos = []; S.loaded = {}; S.prevStatus = null; bkSeen = null; }
function watchPhotos(pid) {
  if (S.photosUnsub) { S.photosUnsub(); S.photosUnsub = null; }
  S.photos = []; S.photosFor = pid; if (!pid) return;
  S.photosUnsub = onSnapshot(query(fsCol(FS, 'photos'), where('patientId', '==', pid)), snap => { S.photos = snap.docs.map(d => ({ ...d.data(), id: d.id })); scheduleRender(); }, e => console.warn('photos', e));
}
let bkSeen = null;
function watchBookings() {
  const ids = new Set(S.bookings.map(b => b.id));
  if (bkSeen && S.loaded.bookings) S.bookings.forEach(b => { if (b.status === 'new' && !bkSeen.has(b.id)) toast('🔔 طلب حجز جديد من ' + b.name); });
  if (S.loaded.bookings) bkSeen = ids;
}
function watchArrivals() {
  const cur = new Map(S.visits.map(v => [v.id, v.status]));
  if (S.prevStatus && S.me && S.me.role !== 'assistant') {
    S.visits.forEach(v => {
      if (v.status === 'arrived' && S.prevStatus.get(v.id) !== 'arrived' && v.date === today() && (!v.doctorId || isMine(v.doctorId) || isAdmin()))
        toast('🔔 ' + pName(v.patientId) + ' وصل/ت العيادة');
    });
  }
  if (S.loaded.visits) S.prevStatus = cur;
}
let rq = 0;
function scheduleRender() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; if (S.me) render(); }); }

/* ========== الدخول ========== */
function show(id) { ['loginView', 'setupView', 'app', 'welcome'].forEach(x => $('#' + x).classList.toggle('hidden', x !== id)); if (id === 'loginView') sparkles(true); else sparkles(false); }
function hideBoot() { const b = $('#boot'); b.classList.add('out'); setTimeout(() => b.classList.add('hidden'), 520); }

async function init() {
  try {
    const b = await getDoc(fsDoc(FS, 'settings', 'bootstrap'));
    S.bootstrapped = b.exists();
  } catch (e) { console.warn(e); $('.boot-text').textContent = 'مش قادر أوصل للسيرفر… اتأكد من النت وافتح السايت تاني.'; return; }
  if (!S.bootstrapped) { try { await signOut(auth); } catch (e) { } show('setupView'); hideBoot(); return; }
  watchAuth();
}
function watchAuth() {
  if (S.watching) return; S.watching = true;
  onAuthStateChanged(auth, u => { if (!S.settingUp) afterSignIn(u); });
}
async function afterSignIn(u) {
  if (!u) { stopSubs(); S.me = null; show('loginView'); hideBoot(); return; }
  try {
    const d = await getDoc(fsDoc(FS, 'users', u.uid));
    const p = d.exists() ? { ...d.data(), id: u.uid } : null;
    if (!p || p.active === false) { await signOut(auth); $('#lgErr').textContent = 'الحساب ده مش مفعّل، كلّم الإدارة'; return; }
    S.me = p; startSubs(); enterApp(S.justLoggedIn); S.justLoggedIn = false; hideBoot();
  } catch (e) { console.warn(e); try { await signOut(auth); } catch (x) { } $('#lgErr').textContent = 'معرفتش أحمّل حسابك، جرّب تاني'; }
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const un = $('#lgUser').value.trim().toLowerCase(), pw = $('#lgPass').value, err = $('#lgErr'), btn = $('#lgBtn');
  err.textContent = '';
  if (!un || !pw) { err.textContent = 'اكتب اسم المستخدم وكلمة المرور'; return; }
  btn.disabled = true; btn.textContent = 'جاري التحقق…';
  if (S.fails) await new Promise(r => setTimeout(r, Math.min(S.fails * 700, 5000)));
  let ok = false, msg = 'اسم المستخدم أو كلمة المرور غلط';
  try {
    const lg = await getDoc(fsDoc(FS, 'logins', un.replace(/[^a-z0-9._-]/g, '_')));
    if (lg.exists()) { S.justLoggedIn = true; await signInWithEmailAndPassword(auth, lg.data().email, pw); ok = true; }
  } catch (x) { S.justLoggedIn = false; if (x && x.code && !/invalid-credential|wrong-password|user-not-found|invalid-email/.test(x.code)) msg = authMsg(x); }
  btn.disabled = false; btn.textContent = 'دخول';
  if (!ok) { S.fails++; err.textContent = msg; const c = $('.login-card', $('#loginView')); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); return; }
  S.fails = 0; $('#lgPass').value = '';
});
$('#setupForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#stErr'), btn = $('#stBtn'); err.textContent = '';
  const a = [['s1n', 's1u', 's1p'], ['s2n', 's2u', 's2p']].map(([n, u, p]) => ({ name: $('#' + n).value.trim(), username: $('#' + u).value.trim().toLowerCase(), password: $('#' + p).value }));
  if (a.some(x => !x.name || !x.username || x.password.length < 8)) { err.textContent = 'كمّل كل الخانات، وكلمة المرور ٨ حروف على الأقل'; return; }
  if (a.some(x => !/^[a-z0-9._-]{3,}$/.test(x.username))) { err.textContent = 'اسم المستخدم إنجليزي (٣ حروف+) بدون مسافات'; return; }
  if (a[0].username === a[1].username) { err.textContent = 'اسم المستخدم لازم يكون مختلف'; return; }
  btn.disabled = true; btn.textContent = 'جاري الإنشاء…'; S.settingUp = true;
  try {
    const chk = await getDoc(fsDoc(FS, 'settings', 'bootstrap'));
    if (chk.exists()) { err.textContent = 'الحسابات اتعملت قبل كده، ادخل من شاشة الدخول'; S.settingUp = false; S.bootstrapped = true; watchAuth(); show('loginView'); return; }
    const em = x => x.username + MAILDOM;
    const c1 = await createUserWithEmailAndPassword(auth, em(a[0]), a[0].password);
    const batch = writeBatch(FS);
    batch.set(fsDoc(FS, 'users', c1.user.uid), { id: c1.user.uid, name: a[0].name, username: a[0].username, role: 'admin', active: true, createdAt: Date.now() });
    batch.set(fsDoc(FS, 'logins', a[0].username), { email: em(a[0]), uid: c1.user.uid });
    batch.set(fsDoc(FS, 'settings', 'bootstrap'), { done: true, at: Date.now() });
    await batch.commit();
    const uid2 = await createAuthUser(em(a[1]), a[1].password);
    const b2 = writeBatch(FS);
    b2.set(fsDoc(FS, 'users', uid2), { id: uid2, name: a[1].name, username: a[1].username, role: 'admin', active: true, createdAt: Date.now() });
    b2.set(fsDoc(FS, 'logins', a[1].username), { email: em(a[1]), uid: uid2 });
    await b2.commit();
    S.settingUp = false; S.justLoggedIn = true; watchAuth();
  } catch (x) { console.warn(x); S.settingUp = false; err.textContent = authMsg(x); try { if (auth.currentUser) { const d = await getDoc(fsDoc(FS, 'settings', 'bootstrap')); if (!d.exists()) { await auth.currentUser.delete(); } } } catch (y) { } }
  finally { btn.disabled = false; btn.textContent = 'إنشاء الحسابات وبدء التشغيل'; }
});

function enterApp(withWelcome) {
  S.view = 'today'; S.pid = null; S.prevStatus = S.loaded.visits ? new Map(S.visits.map(v => [v.id, v.status])) : null;
  fillMe(); buildNav(); render();
  if (!withWelcome) { show('app'); return; }
  $('#wName').textContent = S.me.name; show('welcome');
  setTimeout(() => {
    $('#app').classList.remove('hidden'); $('#welcome').classList.add('out');
    setTimeout(() => { $('#welcome').classList.add('hidden'); $('#welcome').classList.remove('out'); }, 800);
  }, 2900);
}
function logout() { closeModal(); $('.lightbox')?.remove(); signOut(auth).catch(() => { }); $('#lgUser').value = ''; }
function fillMe() { $('#meAv').textContent = initial(S.me.name); $('#meName').textContent = S.me.name; $('#meRole').textContent = ROLES[S.me.role]; }

/* ========== التنقل ========== */
function navItems() {
  const wait = S.visits.filter(v => v.date === today() && v.status === 'arrived').length;
  const nb = S.bookings.filter(b => b.status === 'new').length;
  const a = [['today', '🏠', 'اليوم', wait], ['appts', '📅', 'المواعيد'], ['bookings', '🔔', 'طلبات الحجز', nb], ['patients', '🦷', 'المرضى']];
  if (isAdmin()) { a.push(['hours', '⏰', 'مواعيد العمل']); a.push(['staff', '🔐', 'الفريق']); }
  return a;
}
function buildNav() {
  const items = navItems();
  $('#nav').innerHTML = items.map(([v, ic, t, b]) => `<button data-act="nav" data-v="${v}" class="${S.view === v || (v === 'patients' && S.view === 'patient') ? 'on' : ''}"><span class="ic">${ic}</span>${t}${b ? `<span class="bd">${b}</span>` : ''}</button>`).join('');
  $('#tabbar').innerHTML = items.map(([v, ic, t, b]) => `<button data-act="nav" data-v="${v}" class="${S.view === v || (v === 'patients' && S.view === 'patient') ? 'on' : ''}"><span class="ic">${ic}</span>${t}</button>`).join('');
}

/* ========== العرض ========== */
function render() {
  if (!S.me) return;
  buildNav();
  $('#sync').classList.toggle('hidden', !!(S.loaded.visits && S.loaded.patients));
  const titles = { today: 'لوحة اليوم', appts: 'المواعيد', bookings: 'طلبات الحجز', hours: 'مواعيد العمل', patients: 'المرضى', patient: 'ملف المريض', staff: 'إدارة الفريق' };
  $('#topTitle').textContent = titles[S.view] || '';
  const v = $('#view');
  if (S.view === 'patients' && $('#plist')) { drawPatientList(); return; }
  const fn = { today: vToday, appts: vAppts, bookings: vBookings, hours: vHours, patients: vPatients, patient: vPatient, staff: vStaff }[S.view];
  v.innerHTML = fn ? fn() : '';
  if (S.view === 'patients') drawPatientList();
}
function go(view, pid) { S.view = view; if (pid !== undefined) S.pid = pid; if (view === 'patient') { if (S.photosFor !== S.pid) watchPhotos(S.pid); } else if (S.photosFor) watchPhotos(null); $('#view').innerHTML = ''; render(); window.scrollTo({ top: 0 }); }

const rowStatusBadge = v => `<span class="badge b-${v.status}">${STATUS[v.status] || v.status}</span>`;
function visitRow(v, opts = {}) {
  const p = byId(S.patients, v.patientId);
  const acts = [];
  if (v.status === 'scheduled') acts.push(`<button class="btn sm teal" data-act="setStatus" data-id="${v.id}" data-s="arrived">وصل ✓</button>`);
  if (v.status === 'arrived' && isClin()) acts.push(`<button class="btn sm gold" data-act="startExam" data-id="${v.id}">ابدأ الكشف</button>`);
  if (v.status === 'inroom' && isClin()) acts.push(`<button class="btn sm teal" data-act="finishVisit" data-id="${v.id}">إنهاء الحالة</button>`);
  acts.push(`<button class="btn sm ghost" data-act="editVisit" data-id="${v.id}">تعديل</button>`);
  if (isClin()) acts.push(`<button class="btn sm ghost" data-act="delVisit" data-id="${v.id}" style="color:var(--red)">حذف</button>`);
  return `<div class="row">
    <div class="time">${esc(fmtTime(v.time))}${opts.date ? `<small>${esc(fmtDate(v.date))}</small>` : ''}</div>
    <div class="rmain link" data-act="openPatient" data-id="${esc(v.patientId)}" style="cursor:pointer"><b>${esc(p ? p.name : 'مريض محذوف')}</b><small>${esc(v.type || '')}${v.tooth ? ' · سن ' + esc(v.tooth) : ''} · ${esc(uName(v.doctorId))}</small></div>
    ${rowStatusBadge(v)}<div class="acts">${acts.join('')}</div></div>`;
}
function followDone(v) { return S.visits.some(x => x.patientId === v.patientId && x.id !== v.id && x.status !== 'cancelled' && x.date >= v.followUpDate); }
function dueFollowups() {
  const t = today();
  return S.visits.filter(v => v.followUpDate && v.followUpDate <= t && v.status !== 'cancelled' && !v.followUpDismissed && !followDone(v)).sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));
}
const sortTime = (a, b) => (a.time || '').localeCompare(b.time || '');

function vToday() {
  const t = today(), h = new Date().getHours();
  let vs = S.visits.filter(v => v.date === t && v.status !== 'cancelled').sort(sortTime);
  if (S.docFilter === 'mine') vs = vs.filter(v => isMine(v.doctorId));
  const queue = vs.filter(v => v.status === 'arrived' || v.status === 'inroom');
  const fu = dueFollowups();
  const cnt = s => vs.filter(v => v.status === s).length;
  return `
  <div class="hello"><div><h2>${h < 12 ? 'صباح الخير' : 'مساء الخير'} ${esc(S.me.name)} 👋</h2><p>${esc(fmtDate(t, true))}</p></div>
    ${isClin() ? `<div class="pill-tabs" style="margin:0"><button class="${S.docFilter === 'all' ? 'on' : ''}" data-act="docFilter" data-f="all">كل العيادة</button><button class="${S.docFilter === 'mine' ? 'on' : ''}" data-act="docFilter" data-f="mine">مواعيدي</button></div>` : ''}</div>
  ${S.bookings.some(b => b.status === 'new') ? `<div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:12px;cursor:pointer" data-act="nav" data-v="bookings"><span style="font-size:22px">🔔</span><b>${S.bookings.filter(b => b.status === 'new').length} طلب حجز جديد من اللينك</b><span class="grow"></span><span class="btn sm gold">عرض</span></div>` : ''}
  <div class="stats">
    <div class="stat"><b>${vs.length}</b><span>مواعيد اليوم</span></div>
    <div class="stat"><b>${cnt('arrived')}</b><span>في الانتظار</span></div>
    <div class="stat"><b>${cnt('inroom')}</b><span>داخل الكشف</span></div>
    <div class="stat"><b>${cnt('done')}</b><span>تمت</span></div>
    <div class="stat"><b>${fu.length}</b><span>إعادة كشف مطلوبة</span></div></div>
  <div class="grid2">
    <div class="stack">
      <div class="card queue"><h3>🪑 حالات في الانتظار <span class="cnt">${queue.length}</span></h3>
        ${queue.length ? queue.map(v => visitRow(v)).join('') : `<div class="empty"><i>☕</i>مفيش حد في الانتظار دلوقتي</div>`}</div>
      <div class="card"><h3>📋 أعمال اليوم <span class="cnt">${vs.length}</span></h3>
        ${vs.length ? vs.map(v => visitRow(v)).join('') : `<div class="empty"><i>📅</i>مفيش مواعيد النهارده<br><button class="btn sm teal" style="margin-top:10px" data-act="newAppt">＋ احجز موعد</button></div>`}</div>
    </div>
    <div class="card"><h3>🔔 تذكير إعادة الكشف <span class="cnt">${fu.length}</span></h3>
      ${fu.length ? fu.map(v => `<div class="row"><div class="time">${esc(fmtDate(v.followUpDate))}<small>${v.followUpDate < today() ? 'متأخر' : 'النهارده'}</small></div>
        <div class="rmain" data-act="openPatient" data-id="${esc(v.patientId)}" style="cursor:pointer"><b>${esc(pName(v.patientId))}</b><small>${esc(v.type || '')} · ${esc(uName(v.doctorId))}</small></div>
        <div class="acts"><button class="btn sm teal" data-act="newAppt" data-pid="${esc(v.patientId)}" data-type="إعادة كشف">احجز</button><button class="btn sm ghost" data-act="dismissFu" data-id="${v.id}" title="تم التواصل / مش مطلوب">✕</button></div></div>`).join('') : `<div class="empty"><i>✅</i>مفيش إعادات كشف متأخرة</div>`}
    </div>
  </div>`;
}

function vAppts() {
  const d = S.day, days = Array.from({ length: 10 }, (_, i) => addDays(today(), i - 1));
  let vs = S.visits.filter(v => v.date === d).sort(sortTime);
  const strip = days.map(x => { const c = S.visits.filter(v => v.date === x && v.status !== 'cancelled').length; return `<button class="${x === d ? 'on' : ''}" data-act="setDay" data-d="${x}">${esc(new Date(x + 'T12:00').toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric' }))}${c ? ` · ${c}` : ''}</button>`; }).join('');
  return `<div class="toolbar"><button class="btn sm" data-act="setDay" data-d="${addDays(d, -1)}">▶ السابق</button><input type="date" id="dayPick" value="${d}" class="in" style="width:auto"><button class="btn sm" data-act="setDay" data-d="${addDays(d, 1)}">التالي ◀</button><button class="btn sm teal" data-act="setDay" data-d="${today()}">النهارده</button><span class="grow"></span><button class="btn gold" data-act="newAppt">＋ موعد جديد</button></div>
  <div class="pill-tabs">${strip}</div>
  <div class="card"><h3>${esc(fmtDate(d, true))} <span class="cnt">${vs.length}</span></h3>${vs.length ? vs.map(v => visitRow(v)).join('') : `<div class="empty"><i>📅</i>مفيش مواعيد في اليوم ده</div>`}</div>`;
}

const BOOK_URL = location.origin + '/book.html';
const waLink = ph => { let d = String(ph || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '2' + d; return 'https://wa.me/' + d; };
function vBookings() {
  const nw = S.bookings.filter(b => b.status === 'new').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const old = S.bookings.filter(b => b.status !== 'new').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 30);
  const card = (b, isNew) => `<div class="row"><div class="time">${esc(fmtDate(b.date))}<small>${esc(fmtTime(b.time))}</small></div>
    <div class="rmain"><b>${esc(b.name)}</b><small><a href="tel:${esc(b.phone)}" dir="ltr">${esc(b.phone)}</a> · ${esc(b.type || '')}${b.notes ? ' · ' + esc(b.notes) : ''}</small></div>
    <div class="acts">${isNew ? `<a class="btn sm" target="_blank" rel="noopener" href="${waLink(b.phone)}">واتساب</a><button class="btn sm teal" data-act="confirmBooking" data-id="${b.id}">تأكيد</button><button class="btn sm ghost" data-act="rejectBooking" data-id="${b.id}" style="color:var(--red)">رفض</button>` : `<span class="badge ${b.status === 'confirmed' ? 'b-done' : 'b-cancelled'}">${b.status === 'confirmed' ? 'تم التأكيد' : 'مرفوض'}</span><button class="btn sm ghost" data-act="delBooking" data-id="${b.id}" title="حذف">✕</button>`}</div></div>`;
  return `<div class="card" style="margin-bottom:14px"><h3>🔗 لينك الحجز للناس</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="in" id="bkLink" readonly dir="ltr" value="${esc(BOOK_URL)}" style="flex:1;min-width:220px"><button class="btn gold" data-act="copyBookLink">نسخ اللينك</button></div>
    <small style="color:var(--sub);display:block;margin-top:8px">ابعته للمرضى أو حطه في صفحة العيادة. الطلبات بتظهر هنا عند الأسيستانت والدكاترة.</small></div>
  <div class="card"><h3>طلبات جديدة <span class="cnt">${nw.length}</span></h3>${nw.length ? nw.map(b => card(b, true)).join('') : `<div class="empty"><i>📭</i>مفيش طلبات حجز جديدة</div>`}</div>
  ${old.length ? `<div class="card" style="margin-top:14px"><h3>آخر الطلبات المنتهية</h3>${old.map(b => card(b, false)).join('')}</div>` : ''}`;
}
const WD = { 6: 'السبت', 0: 'الأحد', 1: 'الاتنين', 2: 'التلات', 3: 'الأربع', 4: 'الخميس', 5: 'الجمعة' };
const WORDER = [6, 0, 1, 2, 3, 4, 5];
function weekHours() {
  const w = byId(S.hours, 'week'); const d = (w && w.days) || {}; const out = {};
  WORDER.forEach(n => { const x = d[n] || d[String(n)]; out[n] = x ? { on: !!x.on, from: x.from || '10:00', to: x.to || '18:00' } : { on: n !== 5, from: '10:00', to: '18:00' }; });
  return out;
}
function vHours() {
  const h = weekHours(), saved = !!byId(S.hours, 'week');
  return `<div class="card"><h3>⏰ مواعيد العمل الأسبوعية</h3>
    <small style="color:var(--sub);display:block;margin-bottom:12px">حدد أيام وساعات الشغل. بتتكرر كل أسبوع، ولينك الحجز بيعرض للناس الأيام والساعات دي بس.${saved ? '' : ' <b style="color:var(--gold)">لسه ماتحفظتش — اضغط حفظ.</b>'}</small>
    ${WORDER.map(n => `<div class="row" style="align-items:center;gap:10px;flex-wrap:wrap"><label style="display:flex;align-items:center;gap:8px;min-width:110px;margin:0"><input type="checkbox" id="hd${n}" ${h[n].on ? 'checked' : ''} style="width:auto"><b>${WD[n]}</b></label>
      <span style="color:var(--sub)">من</span><input type="time" class="in" id="hf${n}" value="${h[n].from}" style="width:auto">
      <span style="color:var(--sub)">إلى</span><input type="time" class="in" id="ht${n}" value="${h[n].to}" style="width:auto"></div>`).join('')}
    <div class="merr" id="hErr"></div>
    <div class="mfoot" style="justify-content:flex-start"><button class="btn gold" data-act="saveHours">حفظ مواعيد العمل</button></div></div>`;
}
function confirmBookingModal(id) {
  const b = byId(S.bookings, id); if (!b) return;
  const docs = doctors();
  modal(`${head('تأكيد حجز ' + esc(b.name))}<form id="fBk" novalidate><div class="mg">
    <label>التاريخ<input type="date" name="date" value="${esc(b.date)}"></label>
    <label>الساعة<input type="time" name="time" value="${esc(b.time || '10:00')}"></label>
    <label class="full">الدكتور<select name="doctorId">${opts(docs.map(d => [d.id, d.name]), docs[0]?.id)}</select></label></div>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">تأكيد وإضافة للمواعيد</button></div></form>`);
  $('#fBk').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (!fv(f, 'date')) { $('#mErr').textContent = 'اختار التاريخ'; return; }
    f.querySelector('[type=submit]').disabled = true;
    try {
      let p = S.patients.find(x => x.phone === b.phone);
      if (!p) { const pid = 'p' + uid(); p = { id: pid, name: b.name, phone: b.phone, createdAt: Date.now(), createdBy: S.me.id }; await dbDo(() => S.db.doc('patients/' + pid).set(p)); }
      const vid = 'v' + uid();
      await dbDo(() => S.db.doc('visits/' + vid).set({ id: vid, patientId: p.id, date: fv(f, 'date'), time: fv(f, 'time'), doctorId: fv(f, 'doctorId'), type: b.type || 'كشف', status: 'scheduled', notes: (b.notes || '') + ' (حجز أونلاين)', createdBy: S.me.id, createdAt: Date.now() }));
      await dbDo(() => S.db.doc('bookings/' + id).update({ status: 'confirmed', visitId: vid, handledBy: S.me.id }));
      toast('تم التأكيد وإضافته للمواعيد ✓'); closeModal();
    } catch (x) { f.querySelector('[type=submit]').disabled = false; }
  };
}

function vPatients() {
  return `<div class="toolbar"><input id="pq" class="in grow" placeholder="ابحث بالاسم أو رقم الموبايل…" value="${esc(S.q)}" autocomplete="off"><button class="btn gold" data-act="newPatient">＋ مريض جديد</button></div><div class="card" id="plist"></div>`;
}
function drawPatientList() {
  const q = S.q.trim().toLowerCase();
  let ps = S.patients.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (q) ps = ps.filter(p => (p.name || '').toLowerCase().includes(q) || (p.phone || '').includes(q));
  const lastOf = id => S.visits.filter(v => v.patientId === id && v.status === 'done').sort((a, b) => b.date.localeCompare(a.date))[0];
  $('#plist').innerHTML = `<h3>كل المرضى <span class="cnt">${ps.length}</span></h3>` + (ps.length ? ps.slice(0, 200).map(p => { const l = lastOf(p.id); return `<div class="row link" data-act="openPatient" data-id="${p.id}"><div class="avatar" style="width:42px;height:42px">${esc(initial(p.name))}</div><div class="rmain"><b>${esc(p.name)}</b><small>${esc(p.phone || '')}${p.age ? ' · ' + esc(p.age) + ' سنة' : ''}</small></div><small style="color:var(--sub)">${l ? 'آخر زيارة: ' + esc(fmtDate(l.date)) : 'بدون زيارات'}</small></div>`; }).join('') : `<div class="empty"><i>🦷</i>${q ? 'مفيش نتيجة' : 'لسه مفيش مرضى — ضيف أول مريض'}</div>`);
}

function vPatient() {
  const p = byId(S.patients, S.pid);
  if (!p) return `<div class="card empty"><i>🤷</i>الملف مش موجود<br><button class="btn sm teal" style="margin-top:10px" data-act="nav" data-v="patients">رجوع للمرضى</button></div>`;
  const vs = S.visits.filter(v => v.patientId === p.id).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const ph = S.photos.filter(x => x.patientId === p.id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const due = vs.reduce((s, v) => s + (v.status !== 'cancelled' ? Math.max(0, num(v.fee) - num(v.paid)) : 0), 0);
  const chips = [p.allergies ? `<span class="chip">⚠ حساسية: ${esc(p.allergies)}</span>` : '', p.chronic ? `<span class="chip warn">🩺 ${esc(p.chronic)}</span>` : '', p.meds ? `<span class="chip warn">💊 ${esc(p.meds)}</span>` : '', due > 0 ? `<span class="chip warn">💰 متبقي: ${money(due)}</span>` : ''].join('');
  let body = '';
  if (S.tab === 'history') {
    body = vs.length ? `<div class="tl">${vs.map(v => visitDetail(v, ph)).join('')}</div>` : `<div class="card empty"><i>🗂</i>لسه مفيش زيارات</div>`;
  } else if (S.tab === 'photos') {
    body = `<div class="toolbar"><button class="btn gold" data-act="uploadPhoto">📷 رفع صور</button>${ph.some(x => x.kind === 'before') && ph.some(x => x.kind === 'after') ? `<button class="btn teal" data-act="comparePhotos">↔ مقارنة قبل / بعد</button>` : ''}</div>` +
      (ph.length ? `<div class="photos">${ph.map(x => `<div class="ph" data-act="viewPhoto" data-id="${x.id}"><img loading="lazy" src="${esc(x.thumb)}" alt=""><span class="tg ${x.kind === 'after' ? 'after' : ''}">${esc(KINDS[x.kind] || '')}</span><div class="cp">${esc(fmtDate(x.date))}${x.caption ? ' · ' + esc(x.caption) : ''}</div></div>`).join('')}</div>` : `<div class="card empty"><i>📷</i>مفيش صور — ارفع صور قبل وبعد العلاج</div>`);
  } else {
    body = `<div class="card"><div class="kv">${[['الاسم', p.name], ['الموبايل', p.phone], ['السن', p.age ? p.age + ' سنة' : ''], ['النوع', p.gender], ['العنوان', p.address], ['الحساسية', p.allergies], ['أمراض مزمنة', p.chronic], ['أدوية مستمرة', p.meds], ['تاريخ التسجيل', fmtDate(ymd(new Date(p.createdAt || Date.now())))], ['سجّله', uName(p.createdBy)]].map(([k, v]) => `<div><span>${k}</span>${esc(v || '—')}</div>`).join('')}</div>${p.notes ? `<div class="note">${esc(p.notes)}</div>` : ''}
      <div class="mfoot" style="justify-content:flex-start"><button class="btn sm" data-act="editPatient" data-id="${p.id}">✏️ تعديل البيانات</button>${isAdmin() ? `<button class="btn sm red" data-act="delPatient" data-id="${p.id}">حذف المريض</button>` : ''}</div></div>`;
  }
  return `<button class="btn sm ghost" data-act="nav" data-v="patients" style="margin-bottom:10px">→ رجوع</button>
  <div class="pf-head"><div class="pf-av">${esc(initial(p.name))}</div>
    <div class="pf-info"><h2>${esc(p.name)}</h2><p>${esc(p.phone || '')}${p.age ? ' · ' + esc(p.age) + ' سنة' : ''}${p.gender ? ' · ' + esc(p.gender) : ''} · ${vs.filter(v => v.status === 'done').length} زيارة مكتملة</p></div>
    <div class="pf-acts"><button class="btn sm gold" data-act="newAppt" data-pid="${p.id}">＋ موعد</button><button class="btn sm" data-act="editPatient" data-id="${p.id}">تعديل بيانات المريض</button><button class="btn sm" data-act="exportPdf" data-id="${p.id}">تصدير الحالة PDF</button>${isAdmin() ? `<button class="btn sm ghost" data-act="delPatient" data-id="${p.id}" style="color:var(--red)">حذف المريض</button>` : ''}</div></div>
  ${chips ? `<div class="chips">${chips}</div>` : ''}
  <div class="pill-tabs"><button class="${S.tab === 'history' ? 'on' : ''}" data-act="tab" data-t="history">السجل المرضي (${vs.length})</button><button class="${S.tab === 'photos' ? 'on' : ''}" data-act="tab" data-t="photos">الصور (${ph.length})</button><button class="${S.tab === 'info' ? 'on' : ''}" data-act="tab" data-t="info">البيانات</button></div>${body}`;
}
function visitDetail(v, allPh) {
  const rem = Math.max(0, num(v.fee) - num(v.paid));
  const ph = allPh.filter(x => x.visitId === v.id).slice(0, 6);
  const fut = v.date > today();
  return `<div class="tl-item ${fut ? 'fut' : ''}"><div class="card">
    <div class="tl-top"><b>${esc(fmtDate(v.date, true))}</b><small>${esc(fmtTime(v.time))}</small>${rowStatusBadge(v)}<span style="margin-inline-start:auto" class="acts"><button class="btn sm ghost" data-act="editVisit" data-id="${v.id}">تعديل</button>${isClin() ? `<button class="btn sm ghost" data-act="delVisit" data-id="${v.id}" style="color:var(--red)">حذف</button>` : ''}</span></div>
    <div class="kv"><div><span>النوع</span>${esc(v.type || '—')}</div><div><span>الدكتور</span>${esc(uName(v.doctorId))}</div>${v.tooth ? `<div><span>السن</span>${esc(v.tooth)}</div>` : ''}${v.diagnosis ? `<div><span>التشخيص</span>${esc(v.diagnosis)}</div>` : ''}${v.procedure ? `<div><span>الإجراء</span>${esc(v.procedure)}</div>` : ''}${num(v.fee) ? `<div><span>التكلفة / المدفوع</span>${money(v.fee)} / ${money(v.paid)}${rem ? ` <b style="color:var(--red)">(متبقي ${money(rem)})</b>` : ''}</div>` : ''}${v.followUpDate ? `<div><span>إعادة الكشف</span>${esc(fmtDate(v.followUpDate))}</div>` : ''}</div>
    ${v.notes ? `<div class="note">${esc(v.notes)}</div>` : ''}
    ${ph.length ? `<div class="photos" style="grid-template-columns:repeat(auto-fill,minmax(80px,1fr));margin-top:10px">${ph.map(x => `<div class="ph" data-act="viewPhoto" data-id="${x.id}"><img loading="lazy" src="${esc(x.thumb)}" alt=""><span class="tg ${x.kind === 'after' ? 'after' : ''}" style="font-size:10px;padding:2px 7px">${esc(KINDS[x.kind] || '')}</span></div>`).join('')}</div>` : ''}
  </div></div>`;
}

function vStaff() {
  const us = S.users.filter(u => !u.hidden).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return `<div class="toolbar"><span class="grow" style="color:var(--sub)">كل شخص له يوزر وباسورد خاص بيه.</span><button class="btn gold" data-act="newStaff">＋ إضافة يوزر</button></div>
  <div class="card">${us.map(u => `<div class="row"><div class="avatar">${esc(initial(u.name))}</div><div class="rmain"><b>${esc(u.name)}</b><small>@${esc(u.username)} · ${esc(ROLES[u.role] || u.role)}</small></div><span class="badge ${u.active === false ? 'b-cancelled' : 'b-done'}">${u.active === false ? 'موقوف' : 'شغال'}</span><div class="acts"><button class="btn sm ghost" data-act="editStaff" data-id="${u.id}">تعديل</button>${u.id !== S.me.id ? `<button class="btn sm ghost" data-act="resetPw" data-id="${u.id}">🔑 كلمة مرور جديدة</button>` : `<button class="btn sm ghost" data-act="myPw">🔑 كلمة مروري</button>`}</div></div>`).join('')}</div>`;
}

/* ========== النوافذ ========== */
function modal(html, big) {
  $('#modalRoot').innerHTML = `<div class="mback" data-act="backdrop"><div class="modal ${big ? 'big' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  const f = $('#modalRoot input:not([type=hidden]),#modalRoot select'); if (f && !/date|time/.test(f.type)) setTimeout(() => f.focus({ preventScroll: true }), 60);
}
function closeModal() { $('#modalRoot').innerHTML = ''; }
const head = t => `<h2><span>${t}</span><button type="button" data-act="closeModal" aria-label="إغلاق">✕</button></h2>`;
function confirmBox(msg, okText, fn) {
  modal(`${head('تأكيد')}<p style="line-height:1.8">${esc(msg)}</p><div class="mfoot"><button class="btn" data-act="closeModal">لا</button><button class="btn red" id="cfOk">${esc(okText)}</button></div>`);
  $('#cfOk').onclick = async () => { $('#cfOk').disabled = true; try { await fn(); closeModal(); } catch (e) { closeModal(); } };
}
const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
const fv = (f, n) => (f.elements[n] ? f.elements[n].value.trim() : '');

/* مريض */
function patientModal(id, then) {
  const p = id ? byId(S.patients, id) : {};
  modal(`${head(id ? 'تعديل بيانات المريض' : 'مريض جديد')}<form id="fPatient" novalidate><input type="hidden" name="then" value="${esc(then || '')}"><div class="mg">
    <label class="full">الاسم بالكامل *<input name="name" value="${esc(p.name)}" required></label>
    <label>الموبايل *<input name="phone" inputmode="tel" value="${esc(p.phone)}"></label>
    <label>السن<input name="age" inputmode="numeric" value="${esc(p.age)}"></label>
    <label>النوع<select name="gender">${opts([['', '—'], ['ذكر', 'ذكر'], ['أنثى', 'أنثى']], p.gender || '')}</select></label>
    <label>العنوان<input name="address" value="${esc(p.address)}"></label>
    <label>حساسية (أدوية / بنج)<input name="allergies" value="${esc(p.allergies)}"></label>
    <label>أمراض مزمنة<input name="chronic" value="${esc(p.chronic)}" placeholder="سكر، ضغط، قلب…"></label>
    <label class="full">أدوية مستمرة<input name="meds" value="${esc(p.meds)}"></label>
    <label class="full">ملاحظات / الشكوى الأساسية<textarea name="notes">${esc(p.notes)}</textarea></label></div>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">حفظ</button></div></form>`);
  $('#fPatient').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const d = { name: fv(f, 'name'), phone: fv(f, 'phone'), age: fv(f, 'age'), gender: fv(f, 'gender'), address: fv(f, 'address'), allergies: fv(f, 'allergies'), chronic: fv(f, 'chronic'), meds: fv(f, 'meds'), notes: fv(f, 'notes') };
    if (!d.name || !d.phone) { $('#mErr').textContent = 'الاسم والموبايل مطلوبين'; return; }
    if (!id && S.patients.some(x => x.phone === d.phone && x.name === d.name)) { $('#mErr').textContent = 'المريض ده متسجل قبل كده'; return; }
    f.querySelector('[type=submit]').disabled = true;
    try {
      if (id) await dbDo(() => S.db.doc('patients/' + id).update(d));
      else { const nid = 'p' + uid(); await dbDo(() => S.db.doc('patients/' + nid).set({ ...d, id: nid, createdAt: Date.now(), createdBy: S.me.id })); id = nid; }
      toast('تم الحفظ ✓'); closeModal();
      if (fv(f, 'then') === 'appt') apptModal(null, id); else if (!then) go('patient', id);
    } catch (x) { f.querySelector('[type=submit]').disabled = false; }
  };
}

/* موعد / زيارة */
function apptModal(vid, pid, type, finish) {
  const v = vid ? byId(S.visits, vid) : {};
  const clin = isClin();
  const p = byId(S.patients, vid ? v.patientId : pid);
  const docs = doctors();
  const defDoc = v.doctorId || (clin ? S.me.id : (docs[0] && docs[0].id));
  modal(`${head(vid ? 'تعديل الزيارة' : 'موعد جديد')}<form id="fVisit" novalidate><div class="mg">
    <label class="full">المريض *${vid || pid ? `<input value="${esc(p ? p.name : '')}" disabled><input type="hidden" name="pid" value="${esc(p ? p.id : '')}">` : `<input name="pq" list="pdl" placeholder="اكتب الاسم أو الموبايل واختار" autocomplete="off"><datalist id="pdl">${S.patients.map(x => `<option value="${esc(x.name + ' — ' + (x.phone || ''))}"></option>`).join('')}</datalist><a href="#" data-act="newPatientThen" style="font-size:12.5px;color:var(--teal2);margin-top:6px;display:inline-block">＋ مريض جديد مش متسجل</a>`}</label>
    <label>التاريخ *<input type="date" name="date" value="${esc(v.date || S.day || today())}"></label>
    <label>الساعة<input type="time" name="time" value="${esc(v.time || '10:00')}"></label>
    <label>الدكتور<select name="doctorId">${opts(docs.map(d => [d.id, d.name]), defDoc)}</select></label>
    <label>نوع الزيارة<select name="type">${opts(TYPES.map(x => [x, x]), v.type || type || 'كشف')}</select></label>
    ${vid ? `<label>الحالة<select name="status">${opts(Object.entries(STATUS).filter(([k]) => clin || ['scheduled', 'arrived', 'cancelled', 'noshow'].includes(k) || k === v.status), finish ? 'done' : v.status)}</select></label>` : ''}
    <label>التكلفة (ج)<input name="fee" inputmode="decimal" value="${esc(v.fee ?? '')}"></label>
    <label>المدفوع (ج)<input name="paid" inputmode="decimal" value="${esc(v.paid ?? '')}"></label>
    ${clin ? `<label>السن / المنطقة<input name="tooth" value="${esc(v.tooth)}" placeholder="مثال: 36"></label>
    <label>إعادة كشف يوم<input type="date" name="followUpDate" value="${esc(v.followUpDate)}"></label>
    <label class="full">التشخيص<input name="diagnosis" value="${esc(v.diagnosis)}"></label>
    <label class="full">الإجراء اللي اتعمل<input name="procedure" value="${esc(v.procedure)}"></label>` : ''}
    <label class="full">ملاحظات<textarea name="notes">${esc(v.notes)}</textarea></label></div>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">حفظ</button></div></form>`, true);
  $('#fVisit').onsubmit = async e => {
    e.preventDefault(); const f = e.target; let patient = fv(f, 'pid');
    if (!patient) { const q = fv(f, 'pq'); const m = S.patients.find(x => (x.name + ' — ' + (x.phone || '')) === q) || S.patients.find(x => x.name === q || x.phone === q); patient = m ? m.id : ''; }
    if (!patient) { $('#mErr').textContent = 'اختار المريض من القايمة'; return; }
    if (!fv(f, 'date')) { $('#mErr').textContent = 'اختار التاريخ'; return; }
    const d = { patientId: patient, date: fv(f, 'date'), time: fv(f, 'time'), doctorId: fv(f, 'doctorId'), type: fv(f, 'type'), fee: fv(f, 'fee'), paid: fv(f, 'paid'), notes: fv(f, 'notes') };
    if (clin) Object.assign(d, { tooth: fv(f, 'tooth'), followUpDate: fv(f, 'followUpDate'), diagnosis: fv(f, 'diagnosis'), procedure: fv(f, 'procedure') });
    f.querySelector('[type=submit]').disabled = true;
    try {
      if (vid) {
        const st = fv(f, 'status'); d.status = st;
        if (st !== v.status) { if (st === 'arrived') d.arrivedAt = Date.now(); if (clin && st === 'inroom') d.startedAt = Date.now(); if (clin && st === 'done') d.doneAt = Date.now(); }
        if (clin && d.followUpDate !== v.followUpDate) d.followUpDismissed = false;
        await dbDo(() => S.db.doc('visits/' + vid).update(d));
      } else {
        const nid = 'v' + uid();
        await dbDo(() => S.db.doc('visits/' + nid).set({ ...d, id: nid, status: 'scheduled', createdBy: S.me.id, createdAt: Date.now() }));
      }
      toast('تم الحفظ ✓'); closeModal();
    } catch (x) { f.querySelector('[type=submit]').disabled = false; }
  };
}
async function setStatus(id, st) {
  const d = { status: st }; if (st === 'arrived') d.arrivedAt = Date.now(); if (st === 'inroom') d.startedAt = Date.now(); if (st === 'done') d.doneAt = Date.now();
  await dbDo(() => S.db.doc('visits/' + id).update(d));
}

/* فريق */
function staffModal(id) {
  const u = id ? byId(S.users, id) : {};
  modal(`${head(id ? 'تعديل يوزر' : 'إضافة يوزر جديد')}<form id="fStaff" novalidate><div class="mg">
    <label class="full">الاسم *<input name="name" value="${esc(u.name)}"></label>
    <label>اسم المستخدم *<input name="username" value="${esc(u.username)}" ${id ? 'disabled' : ''} inputmode="latin" autocapitalize="off" placeholder="بالإنجليزي"></label>
    <label>الصلاحية<select name="role">${opts([['doctor', 'دكتور'], ['assistant', 'أسيستنت'], ['admin', 'أدمن']], u.role || 'doctor')}</select></label>
    ${id ? `<label>الحالة<select name="active">${opts([['1', 'شغال'], ['0', 'موقوف']], u.active === false ? '0' : '1')}</select></label>` : `<label>كلمة المرور *<input name="password" type="password" placeholder="٨ حروف على الأقل"></label>`}</div>
    <p style="font-size:12.5px;color:var(--sub);margin-top:10px;line-height:1.7">الأسيستنت تسجّل المرضى والمواعيد وتأكد الوصول. الدكتور والأدمن بيكتبوا التشخيص والعلاج ويرفعوا الصور. الأدمن بس يدير اليوزرز.</p>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">حفظ</button></div></form>`);
  $('#fStaff').onsubmit = async e => {
    e.preventDefault(); const f = e.target, name = fv(f, 'name'), role = fv(f, 'role');
    if (!name) { $('#mErr').textContent = 'اكتب الاسم'; return; }
    f.querySelector('[type=submit]').disabled = true;
    try {
      if (id) {
        const active = fv(f, 'active') !== '0';
        const admins = S.users.filter(x => x.role === 'admin' && x.active !== false && x.id !== id);
        if ((!active || role !== 'admin') && u.role === 'admin' && !admins.length) { $('#mErr').textContent = 'لازم يفضل أدمن واحد شغال على الأقل'; f.querySelector('[type=submit]').disabled = false; return; }
        if (id === S.me.id && !active) { $('#mErr').textContent = 'متقدرش توقف حسابك'; f.querySelector('[type=submit]').disabled = false; return; }
        await dbDo(() => S.db.doc('users/' + id).update({ name, role, active }));
      } else {
        const un = fv(f, 'username').toLowerCase(), pw = f.elements.password.value;
        if (!/^[a-z0-9._-]{3,}$/.test(un)) { $('#mErr').textContent = 'اسم المستخدم إنجليزي (٣ حروف+) بدون مسافات'; f.querySelector('[type=submit]').disabled = false; return; }
        if (S.users.some(x => x.username === un)) { $('#mErr').textContent = 'اسم المستخدم متاخد'; f.querySelector('[type=submit]').disabled = false; return; }
        if (pw.length < 8) { $('#mErr').textContent = 'كلمة المرور ٨ حروف على الأقل'; f.querySelector('[type=submit]').disabled = false; return; }
        const ex = await S.db.doc('logins/' + un).get();
        if (ex.exists()) { $('#mErr').textContent = 'اسم المستخدم متاخد'; f.querySelector('[type=submit]').disabled = false; return; }
        const nid = await createAuthUser(un + MAILDOM, pw);
        await dbDo(() => S.db.doc('users/' + nid).set({ id: nid, name, username: un, role, active: true, createdAt: Date.now() }));
        await dbDo(() => S.db.doc('logins/' + un).set({ email: un + MAILDOM, uid: nid }));
      }
      toast('تم الحفظ ✓'); closeModal();
    } catch (x) { if (x && x.code && String(x.code).startsWith('auth/')) $('#mErr').textContent = authMsg(x); f.querySelector('[type=submit]').disabled = false; }
  };
}
function pwModal(id, self) {
  const u = byId(S.users, id);
  modal(`${head(self ? 'تغيير كلمة المرور' : 'كلمة مرور جديدة لـ ' + esc(u.name))}<form id="fPw" novalidate><div class="mg">
    ${self ? `<label class="full">كلمة المرور الحالية<input name="old" type="password"></label>` : ''}
    <label class="full">كلمة المرور الجديدة<input name="pw" type="password" placeholder="٨ حروف على الأقل"></label></div>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">حفظ</button></div></form>`);
  $('#fPw').onsubmit = async e => {
    e.preventDefault(); const f = e.target, pw = f.elements.pw.value;
    if (pw.length < 8) { $('#mErr').textContent = 'كلمة المرور ٨ حروف على الأقل'; return; }
    f.querySelector('[type=submit]').disabled = true;
    try {
      if (self) {
        const cu = auth.currentUser;
        await reauthenticateWithCredential(cu, EmailAuthProvider.credential(cu.email, f.elements.old.value));
        await updatePassword(cu, pw);
      } else {
        const email = u.username + '.' + Date.now().toString(36) + MAILDOM;
        const nid = await createAuthUser(email, pw);
        await dbDo(() => S.db.doc('users/' + nid).set({ id: nid, name: u.name, username: u.username, role: u.role, active: true, createdAt: Date.now(), replaces: id }));
        await dbDo(() => S.db.doc('users/' + id).update({ active: false, hidden: true, replacedBy: nid }));
        await dbDo(() => S.db.doc('logins/' + u.username).set({ email, uid: nid }));
      }
      toast('تم تغيير كلمة المرور ✓'); closeModal();
    } catch (x) { $('#mErr').textContent = x && /wrong-password|invalid-credential/.test(x.code || '') ? 'كلمة المرور الحالية غلط' : authMsg(x); f.querySelector('[type=submit]').disabled = false; }
  };
}

/* صور */
function toDataUrl(file, max, q) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q)); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('الملف مش صورة')); }; im.src = url;
  });
}
async function prepPhoto(file) {
  let full = await toDataUrl(file, 1280, .72);
  if (full.length > 900000) full = await toDataUrl(file, 1000, .6);
  if (full.length > 950000) full = await toDataUrl(file, 800, .55);
  return { full, thumb: await toDataUrl(file, 340, .7) };
}
async function fullPhoto(id) {
  if (S.pcache[id]) return S.pcache[id];
  const d = await getDoc(fsDoc(FS, 'photoData', id)); const v = d.exists() ? d.data().data : null;
  if (v) S.pcache[id] = v; return v;
}
function photoModal() {
  const vs = S.visits.filter(v => v.patientId === S.pid).sort((a, b) => b.date.localeCompare(a.date));
  modal(`${head('رفع صور')}<form id="fPhoto" novalidate><div class="mg">
    <label class="full">الصور (ممكن أكتر من صورة)<input type="file" name="files" accept="image/*" multiple></label>
    <label>النوع<select name="kind">${opts(Object.entries(KINDS), 'before')}</select></label>
    <label>مربوطة بزيارة<select name="visitId">${opts([['', 'بدون'], ...vs.map(v => [v.id, fmtDate(v.date) + ' · ' + (v.type || '')])], '')}</select></label>
    <label class="full">وصف (اختياري)<input name="caption" placeholder="مثال: سن ٣٦ من الأمام"></label></div>
    <div class="merr" id="mErr"></div><div class="mfoot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn gold" type="submit">رفع</button></div></form>`);
  $('#fPhoto').onsubmit = async e => {
    e.preventDefault(); const f = e.target, files = [...f.elements.files.files];
    if (!files.length) { $('#mErr').textContent = 'اختار صورة'; return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; let n = 0;
    for (const file of files) {
      btn.textContent = `جاري الرفع ${n + 1}/${files.length}…`;
      try {
        const { full, thumb } = await prepPhoto(file), id = 'ph' + uid();
        await dbDo(() => S.db.doc('photoData/' + id).set({ data: full, patientId: S.pid }));
        await dbDo(() => S.db.doc('photos/' + id).set({ id, patientId: S.pid, visitId: fv(f, 'visitId'), kind: fv(f, 'kind'), caption: fv(f, 'caption'), thumb, date: today(), createdAt: Date.now(), createdBy: S.me.id })); n++;
      } catch (x) { $('#mErr').textContent = 'صورة ماترفعتش: ' + ((x && x.message) || ''); }
    }
    if (n) { toast(`اترفع ${n} صورة ✓`); closeModal(); }
    else { btn.disabled = false; btn.textContent = 'رفع'; }
  };
}
function viewPhoto(id) {
  const x = byId(S.photos, id); if (!x) return;
  const d = document.createElement('div'); d.className = 'lightbox';
  d.innerHTML = `<button class="x" data-act="closeLb">✕</button><img src="${esc(x.thumb)}" alt=""><div class="cap">${esc(KINDS[x.kind] || '')} · ${esc(fmtDate(x.date))}${x.caption ? ' · ' + esc(x.caption) : ''}${isClin() ? ` <button class="btn sm red" data-act="delPhoto" data-id="${x.id}" style="margin-inline-start:12px">حذف</button>` : ''}</div>`;
  document.body.appendChild(d);
  fullPhoto(id).then(v => { const im = $('img', d); if (v && im && d.isConnected) im.src = v; }).catch(() => { });
}
function compareModal() {
  const ph = S.photos.filter(x => x.patientId === S.pid).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const bf = ph.filter(x => x.kind === 'before'), af = ph.filter(x => x.kind === 'after');
  if (!bf.length || !af.length) { toast('محتاج صورة قبل وصورة بعد', true); return; }
  const o = l => l.map(x => [x.id, fmtDate(x.date) + (x.caption ? ' · ' + x.caption : '')]);
  modal(`${head('مقارنة قبل / بعد')}<div class="mg"><label>قبل<select id="cB">${opts(o(bf), bf[0].id)}</select></label><label>بعد<select id="cA">${opts(o(af), af[0].id)}</select></label></div><div class="cmp" id="cmp" style="margin-top:14px"></div><p style="text-align:center;color:var(--sub);font-size:12.5px;margin-top:8px">اسحب الخط الدهبي للمقارنة</p>`, true);
  const draw = async () => {
    const b = byId(S.photos, $('#cB').value), a = byId(S.photos, $('#cA').value), c = $('#cmp');
    c.innerHTML = '<div style="color:#fff;padding:20px;text-align:center">جاري التحميل…</div>';
    let ia = a.thumb, ib = b.thumb; try { ia = (await fullPhoto(a.id)) || ia; ib = (await fullPhoto(b.id)) || ib; } catch (e) { }
    if (!$('#cmp')) return;
    c.innerHTML = `<img src="${esc(ia)}" alt=""><img class="top-img" src="${esc(ib)}" alt=""><span class="lb" style="right:10px">بعد</span><span class="lb" style="left:10px">قبل</span><div class="bar"></div>`;
    const set = p => { p = Math.max(0, Math.min(100, p)); $('.top-img', c).style.clipPath = `inset(0 ${100 - p}% 0 0)`; $('.bar', c).style.left = p + '%'; };
    set(50); let drag = false;
    const mv = e => { const r = c.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
    c.onpointerdown = e => { drag = true; c.setPointerCapture(e.pointerId); mv(e); }; c.onpointermove = e => { if (drag) mv(e); }; c.onpointerup = () => drag = false;
  };
  $('#cB').onchange = $('#cA').onchange = draw; draw();
}

/* ========== PDF ========== */
async function exportPdf(pid) {
  const p = byId(S.patients, pid); if (!p) return;
  if (!window.html2canvas || !window.jspdf) { toast('مكتبة الـ PDF لسه بتحمّل، جرّب بعد ثواني', true); return; }
  toast('جاري تجهيز الملف…');
  const vs = S.visits.filter(v => v.patientId === pid && v.status !== 'cancelled').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const ph = S.photos.filter(x => x.patientId === pid).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const due = vs.reduce((s, v) => s + Math.max(0, num(v.fee) - num(v.paid)), 0);
  const kv = (k, v) => `<div><span>${k}</span>${esc(v || '—')}</div>`;
  const fulls = {}; for (const x of ph) { try { fulls[x.id] = await fullPhoto(x.id); } catch (e) { } }
  let h = `<div class="ph1"><div><h1 dir="ltr">Elgarwany Dental Clinic</h1><small>ملف مريض</small></div><div style="text-align:left;font-size:12px;color:#b9d0d7">تاريخ التصدير<br>${esc(fmtDate(today()))}</div></div>
  <div class="blk"><h4>بيانات المريض</h4><div class="kvp">${kv('الاسم', p.name)}${kv('الموبايل', p.phone)}${kv('السن', p.age ? p.age + ' سنة' : '')}${kv('النوع', p.gender)}${kv('الحساسية', p.allergies)}${kv('أمراض مزمنة', p.chronic)}${kv('أدوية مستمرة', p.meds)}${kv('أول تسجيل', fmtDate(ymd(new Date(p.createdAt || Date.now()))))}${kv('المتبقي عليه', due ? money(due) : 'لا يوجد')}</div>${p.notes ? `<div style="margin-top:8px;font-size:13px">${esc(p.notes)}</div>` : ''}</div>
  <div class="blk"><h4>تاريخ الحالة والمواعيد (${vs.length})</h4></div>`;
  vs.forEach(v => { h += `<div class="blk"><div class="vis"><b>${esc(fmtDate(v.date, true))} · ${esc(fmtTime(v.time))}</b> — ${esc(v.type || '')} <span class="m">(${esc(STATUS[v.status] || '')})</span><div class="m">الدكتور: ${esc(uName(v.doctorId))}${v.tooth ? ' · السن: ' + esc(v.tooth) : ''}</div>${v.diagnosis ? `<p><b>التشخيص:</b> ${esc(v.diagnosis)}</p>` : ''}${v.procedure ? `<p><b>الإجراء:</b> ${esc(v.procedure)}</p>` : ''}${v.notes ? `<p><b>ملاحظات:</b> ${esc(v.notes)}</p>` : ''}${num(v.fee) ? `<p><b>التكلفة:</b> ${money(v.fee)} · <b>المدفوع:</b> ${money(v.paid)}</p>` : ''}${v.followUpDate ? `<p><b>إعادة الكشف:</b> ${esc(fmtDate(v.followUpDate))}</p>` : ''}</div></div>`; });
  if (ph.length) {
    h += `<div class="blk"><h4>الصور (${ph.length})</h4></div>`;
    for (let i = 0; i < ph.length; i += 6) h += `<div class="blk"><div class="imgs">${ph.slice(i, i + 6).map(x => `<figure><img src="${esc(fulls[x.id] || x.thumb)}" alt=""><figcaption>${esc(KINDS[x.kind] || '')} · ${esc(fmtDate(x.date))}${x.caption ? ' · ' + esc(x.caption) : ''}</figcaption></figure>`).join('')}</div></div>`;
  }
  h += `<div class="ft">وثيقة سرّية — خاصة بالعيادة والمريض</div>`;
  const st = $('#pdfStage'); st.innerHTML = h;
  try {
    await Promise.all($$('img', st).map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = 210, H = 297, M = 8; let y = 0;
    for (const b of [...st.children]) {
      const c = await window.html2canvas(b, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const hh = W * c.height / c.width;
      if (y > 0 && y + hh > H - M) { pdf.addPage(); y = 0; }
      pdf.addImage(c.toDataURL('image/jpeg', .9), 'JPEG', 0, y, W, hh); y += hh;
    }
    const blob = pdf.output('blob');
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'ملف ' + p.name.replace(/[^\p{L}\p{N} ]/gu, '') + '.pdf'; document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
    toast('تم تجهيز الـ PDF ✓');
  } catch (e) { if (!e || e.code !== 'declined') toast('معرفتش أجهز الـ PDF: ' + ((e && (e.message || e.code)) || ''), true); }
  finally { st.innerHTML = ''; }
}

/* ========== الأحداث ========== */
const A = {
  togglePw(t) { const i = $('#lgPass'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'إخفاء' : 'إظهار'; i.focus(); },
  logout: () => logout(),
  nav(t) { go(t.dataset.v, null); },
  openPatient(t) { S.tab = 'history'; go('patient', t.dataset.id); },
  newPatient: () => patientModal(),
  newPatientThen() { patientModal(null, 'appt'); },
  editPatient(t) { patientModal(t.dataset.id, 'stay'); },
  delPatient(t) { const id = t.dataset.id; confirmBox('هيتحذف المريض وكل زياراته وصوره نهائيًا. متأكد؟', 'احذف نهائيًا', async () => { for (const v of S.visits.filter(x => x.patientId === id)) await S.db.doc('visits/' + v.id).delete(); for (const x of S.photos.filter(x => x.patientId === id)) { await S.db.doc('photoData/' + x.id).delete(); await S.db.doc('photos/' + x.id).delete(); } await S.db.doc('patients/' + id).delete(); go('patients'); }); },
  confirmBooking(t) { confirmBookingModal(t.dataset.id); },
  rejectBooking(t) { const id = t.dataset.id; confirmBox('ترفض طلب الحجز ده؟', 'رفض', () => S.db.doc('bookings/' + id).update({ status: 'rejected', handledBy: S.me.id })); },
  delBooking(t) { S.db.doc('bookings/' + t.dataset.id).delete(); },
  copyBookLink() { const i = $('#bkLink'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(() => toast('تم نسخ اللينك ✓'), () => { document.execCommand('copy'); toast('تم نسخ اللينك ✓'); }); },
  newAppt(t) { apptModal(null, t.dataset.pid, t.dataset.type); },
  editVisit(t) { apptModal(t.dataset.id); },
  finishVisit(t) { apptModal(t.dataset.id, null, null, true); },
  delVisit(t) { const id = t.dataset.id; confirmBox('تحذف الزيارة دي من السجل؟', 'حذف', () => S.db.doc('visits/' + id).delete()); },
  setStatus(t) { setStatus(t.dataset.id, t.dataset.s); },
  async startExam(t) { const v = byId(S.visits, t.dataset.id); await setStatus(v.id, 'inroom'); if (!v.doctorId) await S.db.doc('visits/' + v.id).update({ doctorId: S.me.id }); S.tab = 'history'; go('patient', v.patientId); },
  dismissFu(t) { if (!isClin()) { toast('الدكتور بس يقدر يشيل التذكير', true); return; } dbDo(() => S.db.doc('visits/' + t.dataset.id).update({ followUpDismissed: true })).catch(() => { }); },
  docFilter(t) { S.docFilter = t.dataset.f; render(); },
  setDay(t) { S.day = t.dataset.d; render(); },
  tab(t) { S.tab = t.dataset.t; render(); },
  uploadPhoto: () => photoModal(),
  viewPhoto(t) { viewPhoto(t.dataset.id); },
  closeLb() { $('.lightbox')?.remove(); },
  delPhoto(t) { const id = t.dataset.id; $('.lightbox')?.remove(); confirmBox('تحذف الصورة؟', 'حذف', async () => { await S.db.doc('photoData/' + id).delete(); await S.db.doc('photos/' + id).delete(); }); },
  comparePhotos: () => compareModal(),
  exportPdf(t) { exportPdf(t.dataset.id); },
  newStaff: () => staffModal(),
  editStaff(t) { staffModal(t.dataset.id); },
  resetPw(t) { pwModal(t.dataset.id, false); },
  myPw: () => pwModal(S.me.id, true),
  async saveHours() {
    const days = {};
    for (const n of WORDER) {
      const on = $('#hd' + n).checked, from = $('#hf' + n).value, to = $('#ht' + n).value;
      if (on && (!from || !to || from >= to)) { $('#hErr').textContent = 'راجع ساعات يوم ' + WD[n] + ' (البداية لازم قبل النهاية)'; return; }
      days[n] = { on, from: from || '10:00', to: to || '18:00' };
    }
    $('#hErr').textContent = '';
    try { await dbDo(() => S.db.doc('hours/week').set({ id: 'week', days, updatedAt: Date.now(), updatedBy: S.me.id })); toast('تم حفظ مواعيد العمل ✓'); } catch (x) { }
  },
  closeModal: () => closeModal(),
  backdrop(t, e) { if (e.target === t) closeModal(); }
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const f = A[t.dataset.act]; if (!f) return;
  if (t.tagName === 'A') e.preventDefault();
  f(t, e);
});
document.addEventListener('input', e => {
  if (e.target.id === 'pq') { S.q = e.target.value; drawPatientList(); }
  if (e.target.id === 'gSearch') globalSearch(e.target.value);
});
document.addEventListener('change', e => { if (e.target.id === 'dayPick' && e.target.value) { S.day = e.target.value; render(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('.lightbox')?.remove(); closeModal(); } });
document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) $('#gResults').classList.add('hidden'); });
function globalSearch(q) {
  q = q.trim().toLowerCase(); const r = $('#gResults');
  if (!q) { r.classList.add('hidden'); return; }
  const m = S.patients.filter(p => (p.name || '').toLowerCase().includes(q) || (p.phone || '').includes(q)).slice(0, 6);
  r.innerHTML = m.length ? m.map(p => `<button data-act="gOpen" data-id="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.phone || '')}</small></button>`).join('') : `<div class="empty" style="padding:12px">مفيش نتيجة</div>`;
  r.classList.remove('hidden');
}
A.gOpen = t => { $('#gResults').classList.add('hidden'); $('#gSearch').value = ''; S.tab = 'history'; go('patient', t.dataset.id); };
(() => { const b = document.createElement('button'); b.className = 'icon-btn'; b.dataset.act = 'myPw'; b.title = 'تغيير كلمة المرور'; b.setAttribute('aria-label', 'تغيير كلمة المرور'); b.textContent = '🔑'; $('.side-user').insertBefore(b, $('.side-user .icon-btn')); })();

/* ========== لمعة الخلفية ========== */
let spRaf = 0;
function sparkles(on) {
  const c = $('#sparkles'); if (!c) return; cancelAnimationFrame(spRaf); if (!on) return;
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const x = c.getContext('2d'); const W = c.width = innerWidth, H = c.height = innerHeight;
  const ps = Array.from({ length: 46 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.8 + .4, v: Math.random() * .35 + .1, a: Math.random() }));
  const tick = () => { x.clearRect(0, 0, W, H); ps.forEach(p => { p.y -= p.v; p.a += .015; if (p.y < -5) { p.y = H + 5; p.x = Math.random() * W; } x.globalAlpha = .25 + .35 * Math.abs(Math.sin(p.a)); x.fillStyle = '#e5b567'; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill(); }); spRaf = requestAnimationFrame(tick); };
  tick();
}

init().catch(e => { console.error(e); $('.boot-text').textContent = 'حصلت مشكلة في التحميل: ' + (e && e.message || ''); });
})();
