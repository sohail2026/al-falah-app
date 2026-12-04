// আল-ফালাহ অ্যাপ — ফ্রন্টএন্ড
const MONTHS = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
let token = localStorage.getItem('alfalah_token') || '';
let me = null, settings = {}, categories = [], members = [];
const $ = (id) => document.getElementById(id);
const tk = (n) => '৳' + Number(n || 0).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ভূমিকার লেবেল — হেডার আর প্রোফাইল দুই জায়গায় একই নিয়ম (v1.3)
function roleLabel(u) {
  if (!u) return '';
  return u.role === 'super_admin' ? 'Super Admin' : u.is_moderator ? 'মডারেটর' : u.role === 'committee' ? 'কমিটি' : 'সদস্য';
}

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'কিছু একটা ভুল হয়েছে');
  return j;
}
function fillMonthYear() {
  const now = new Date();
  for (const id of ['duesMonth', 'ledMonth', 'payFormMonth', 'adminFormMonth', 'ipsMonth', 'ipsFormMonth']) {
    const s = $(id); if (!s) continue; s.innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === now.getMonth() + 1 ? 'selected' : ''}>${m}</option>`).join('');
  }
  for (const id of ['duesYear', 'ledYear', 'payFormYear', 'adminFormYear', 'ipsYear', 'ipsFormYear']) {
    const s = $(id); if (!s) continue; let h = '';
    for (let y = 2026; y <= now.getFullYear() + 1; y++) h += `<option ${y === now.getFullYear() ? 'selected' : ''}>${y}</option>`;
    s.innerHTML = h;
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const id of ['payDate', 'adminPayDate', 'ledDate', 'docDate', 'ipsDate', 'duesDlDate', 'ledDlDate', 'ipsDlDate']) { const el = $(id); if (el) el.value = today; }
}

// ---------- Auth (v1.2: শুধু ফোন/Gmail + ৪ সংখ্যার PIN — OTP নেই) ----------
function showAuth() { $('authCard').classList.remove('hidden'); $('authCard').scrollIntoView({ behavior: 'smooth' }); }
function showReg() { $('regBox').classList.remove('hidden'); $('regBox').scrollIntoView({ behavior: 'smooth' }); }
async function loginPin() {
  const login_id = $('loginId').value.trim();
  const pin = $('pinInput').value.trim();
  if (!login_id || !/^\d{4}$/.test(pin)) return $('authMsg').innerHTML = '<div class="err">মোবাইল নম্বর/Gmail ও ৪ সংখ্যার পিন দিন</div>';
  try {
    const j = await api('/api/auth/login-pin', { method: 'POST', body: JSON.stringify({ login_id, pin }) });
    if (j.needs_pin) {
      $('authMsg').innerHTML = '<div class="err">' + esc(j.message || 'পিন সেট করা হয়নি। এডমিনের সাথে যোগাযোগ করুন।') + '</div>';
      return;
    }
    setSession(j.token, j.user);
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
function fileToDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function register() {
  try {
    const pin = $('regPin').value.trim();
    if (!/^\d{4}$/.test(pin)) throw new Error('৪ সংখ্যার পিন দিন');
    const login_id = $('loginId').value.trim();
    if (!login_id) throw new Error('উপরে মোবাইল নম্বর বা Gmail দিন');
    let photo = null;
    const f = $('regPhoto').files[0];
    if (f) { photo = await fileToDataURL(f); if (photo.length > 400000) throw new Error('ছবি অনেক বড়। ছোট ছবি দিন।'); }
    const j = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id, name: $('regName').value.trim(), phone: $('regPhone').value.trim(), photo, pin }) });
    setSession(j.token, j.user);
    $('authMsg').innerHTML = '<div class="okmsg">অ্যাকাউন্ট তৈরি হয়েছে।' + (j.is_first_admin ? ' আপনি প্রথম ব্যবহারকারী, তাই আপনিই Super Admin।' : '') + '</div>';
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
function setSession(t, user) {
  token = t; localStorage.setItem('alfalah_token', t); me = user;
  $('authCard').classList.add('hidden');
  $('loginBtn').classList.add('hidden'); $('logoutBtn').classList.remove('hidden');
  $('whoBox').textContent = user.name + ' (' + roleLabel(user) + ')';
  if (user.role === 'super_admin') $('adminTab').classList.remove('hidden');
  applyGate(true);
  loadDashboard(); loadLastMonth(); go('home');
}
async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
  token = ''; me = null; localStorage.removeItem('alfalah_token');
  location.reload();
}
async function loadMe() {
  try {
    const h = await fetch('/api/health').then((r) => r.json());
    if (!h.db_ready) { $('dbWarn').classList.remove('hidden'); $('dbWarn').innerHTML = '⚠️ ডাটাবেজ সংযোগ নেই: ' + esc(h.error || '') + ' — হোম পেজ দেখা যাচ্ছে, কিন্তু লগইন/হিসাব কাজ করবে না।'; return; }
    const s = await fetch('/api/settings').then((r) => r.json());
    settings = s.settings || {};
    renderPayInfo();
    if (!token) { applyGate(false); return; }
    const j = await api('/api/me');
    me = j.user;
    $('loginBtn').classList.add('hidden'); $('logoutBtn').classList.remove('hidden');
    $('whoBox').textContent = me.name + ' (' + roleLabel(me) + ')';
    if (me.role === 'super_admin') $('adminTab').classList.remove('hidden');
    applyGate(true);
    loadDashboard(); loadLastMonth();
  } catch (e) { /* লগইন ছাড়া হোম দেখা যাবে */ }
}

// ---------- লগইন গেট (v1.10) ----------
// অ্যাকাউন্ট ছাড়া কেউ হিসাব দেখতে পারবে না — লগইন ছাড়া শুধু ব্যানার,
// সংগঠনের তথ্য, গ্যালারি আর লগইন প্রম্পট দেখায়।
function applyGate(loggedIn) {
  for (const id of ['statsRow', 'lastMonthCard', 'recentIncomeCard', 'recentExpenseCard', 'payInfoCard', 'payCard']) {
    const el = $(id); if (el) el.classList.toggle('hidden', !loggedIn);
  }
  const lp = $('loginPromptCard'); if (lp) lp.classList.toggle('hidden', loggedIn);
}

// ---------- পেমেন্ট নম্বর কপি (v1.2) ----------
function renderPayInfo() {
  const num = settings.payment_number || '';
  const note = settings.payment_note || 'বিকাশ / নগদ / রকেট';
  const html = esc(note) + ' — নম্বর: <b id="payNumText">' + esc(num) + '</b> ' +
    '<button class="btn sm" type="button" onclick="copyPayNum(this)">কপি</button> <span class="copiedMsg muted"></span>';
  $('payInfo').innerHTML = html;
  $('payInfo2').innerHTML = 'পেমেন্ট নম্বর: <b>' + esc(num) + '</b> (' + esc(note) + ') ' +
    '<button class="btn sm" type="button" onclick="copyPayNum(this)">কপি</button> <span class="copiedMsg muted"></span>';
}
async function copyPayNum(btn) {
  const num = settings.payment_number || '';
  if (!num) return;
  const done = () => {
    const msg = btn.parentElement.querySelector('.copiedMsg');
    if (msg) { msg.textContent = ' কপি হয়েছে ✓'; setTimeout(() => { msg.textContent = ''; }, 2000); }
  };
  try {
    await navigator.clipboard.writeText(num);
    done();
  } catch (e) {
    // পুরনো ব্রাউজারের জন্য ফলব্যাক
    const ta = document.createElement('textarea');
    ta.value = num; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e2) { alert('কপি হয়নি — নম্বরটি সিলেক্ট করে কপি করুন: ' + num); }
    document.body.removeChild(ta);
  }
}
// হাতে ক্যাশ সিলেক্ট করলে TrxID-এর ঘর লুকিয়ে যায় (ক্যাশে TrxID লাগে না)
function toggleTrx() {
  const cash1 = $('payMethod') && $('payMethod').value === 'হাতে ক্যাশ';
  const w1 = $('payTrxWrap'); if (w1) w1.style.display = cash1 ? 'none' : '';
  const n1 = $('payCashNote'); if (n1) n1.style.display = cash1 ? '' : 'none';
  const cash2 = $('adminPayMethod') && $('adminPayMethod').value === 'হাতে ক্যাশ';
  const w2 = $('adminPayTrxWrap'); if (w2) w2.style.display = cash2 ? 'none' : '';
}
// v1.8: তারিখ বদলালে ফর্মের "কোন মাসের চাঁদা" সেই তারিখের মাসে মিলে যায় (যেমন অক্টোবরের তারিখ দিলে
// অক্টোবরের চাঁদা হয়)। সাধারণ সদস্য শুধু চলতি মাস দিতে পারেন — তাদের জন্য তারিখ বদলালেও মাস বদলায় না।
function syncFormMonth(dateId, monthId, yearId) {
  if (!(me && (me.role === 'super_admin' || me.is_moderator))) return;
  const v = $(dateId) && $(dateId).value;
  if (!v) return;
  const d = new Date(v + 'T00:00:00');
  if (isNaN(d)) return;
  $(monthId).value = String(d.getMonth() + 1);
  $(yearId).value = String(d.getFullYear());
}
// ---------- হোম ব্যানার (v1.8) — লগইন ছাড়াও সবাই দেখতে পারেন ----------
async function loadBanner() {
  try {
    const b = await fetch('/api/home-banner').then((r) => r.json());
    const el = $('homeBanner');
    if (!el) return;
    if (b.type === 'video' && b.video_id) {
      el.innerHTML = `<div class="banner-video"><iframe src="https://www.youtube.com/embed/${esc(b.video_id)}" title="ভিডিও" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
    } else if (b.type === 'notice' && (b.notice_title || b.notice_text)) {
      el.innerHTML = `<div class="card banner-notice"><h3>${esc(b.notice_title || 'নোটিশ')}</h3><p>${esc(b.notice_text || '')}</p></div>`;
    } else {
      el.innerHTML = '<img class="banner" src="/group-photo.jpg" alt="সদস্যদের দলগত ছবি">';
    }
  } catch (e) { /* ব্যানার না পেলে দলগত ছবিই থাকবে */ }
}
function toggleBannerFields() {
  const t = $('bannerType') && $('bannerType').value;
  const v = $('bannerVideoWrap'); if (v) v.style.display = t === 'video' ? '' : 'none';
  const n1 = $('bannerNoticeWrap'); if (n1) n1.style.display = t === 'notice' ? '' : 'none';
  const n2 = $('bannerNoticeTextWrap'); if (n2) n2.style.display = t === 'notice' ? '' : 'none';
}
async function loadBannerAdmin() {
  try {
    const b = await api('/api/home-banner');
    $('bannerType').value = b.type || 'photo';
    $('bannerVideoUrl').value = b.video_url || '';
    $('bannerNoticeTitle').value = b.notice_title || '';
    $('bannerNoticeText').value = b.notice_text || '';
    toggleBannerFields();
  } catch (e) { /* */ }
}
async function saveBanner() {
  try {
    await api('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: $('bannerType').value, video_url: $('bannerVideoUrl').value.trim(), notice_title: $('bannerNoticeTitle').value.trim(), notice_text: $('bannerNoticeText').value.trim() }) });
    $('bannerMsg').innerHTML = '<div class="okmsg">ব্যানার সেভ হয়েছে।</div>';
    toggleBannerFields();
    loadBanner();
  } catch (e) { $('bannerMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// গত মাসের হিসাব — v1.10 থেকে লগইন লাগে (অ্যাকাউন্ট ছাড়া কেউ হিসাব দেখতে পারবে না)
async function loadLastMonth() {
  if (!token) return;
  try {
    const j = await api('/api/last-month');
    $('lastMonthSummary').innerHTML = `<b>${esc(j.month_name)} ${j.year}</b> — মোট আয়: <b>${tk(j.income)}</b> &nbsp; মোট ব্যয়: <b>${tk(j.expense)}</b> &nbsp; বাকি: <b>${tk(j.balance)}</b>`;
  } catch (e) { $('lastMonthSummary').textContent = '—'; }
}

// ---------- Tabs ----------
function go(tab) {
  document.querySelectorAll('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  ['home', 'members', 'dues', 'ledger', 'docs', 'profile', 'admin', 'ips'].forEach((t) => $('tab-' + t).classList.toggle('hidden', t !== tab));
  if (tab === 'members') loadMembers();
  if (tab === 'dues') loadDues();
  if (tab === 'ledger') loadLedger();
  if (tab === 'docs') loadDocs();
  if (tab === 'profile') loadProfile();
  if (tab === 'admin') loadAdmin();
  if (tab === 'ips') loadIps();
}

// ---------- Dashboard ----------
function recentTable(rows, kind) {
  if (!rows.length) return '<p class="muted">কোনো এন্ট্রি নেই।</p>';
  return '<table><tr><th>তারিখ</th><th>খাত</th><th>নাম</th><th>টাকা</th></tr>' +
    rows.map((r) => `<tr><td>${esc(r.entry_date.slice(0, 10))}</td><td>${esc(r.category)}</td><td>${esc(r.person_name || '—')}</td><td style="color:${kind === 'income' ? '#0B5D2E' : '#b3261e'}">${kind === 'income' ? '+' : '−'} ${tk(r.amount)}</td></tr>`).join('') + '</table>';
}
async function loadDashboard() {
  if (!token) return;
  try {
    const d = await api('/api/dashboard');
    const memberOnly = d.scope === 'month';
    $('stIncome').textContent = tk(d.total_income);
    $('stExpense').textContent = tk(d.total_expense);
    $('stBalance').textContent = tk(d.balance);
    $('lblIncome').textContent = memberOnly ? 'এই মাসের আয়' : 'মোট আয়';
    $('lblExpense').textContent = memberOnly ? 'এই মাসের ব্যয়' : 'মোট ব্যয়';
    $('lblBalance').textContent = memberOnly ? 'এই মাসের বাকি' : 'বর্তমান তহবিল';
    $('stMonthCard').classList.toggle('hidden', memberOnly);
    $('stMonth').textContent = tk(d.month_income) + ' — ' + tk(d.month_expense);
    $('stDues').textContent = d.payers_paid + ' / ' + d.payers_total + ' জন';
    $('monthScopeNote').textContent = memberOnly ? 'সদস্য হিসেবে আয় ও চাঁদা শুধু চলতি মাসের দেখতে পারেন; ব্যয়ের হিসাব যেকোনো মাসের দেখতে পারেন।' : '';
    $('recentIncomeList').innerHTML = recentTable(d.recent_income || [], 'income');
    $('recentExpenseList').innerHTML = recentTable(d.recent_expense || [], 'expense');
  } catch (e) { $('recentIncomeList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// ---------- Members ----------
async function loadMembers() {
  if (!token) return $('memberList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  try {
    const j = await api('/api/members'); members = j.members;
    // সংখ্যাটা আসল সারি থেকে আসে — ৮৫ হার্ডকোড নয় (v1.3)
    $('membersTitle').textContent = 'সদস্যবৃন্দ (' + members.length + ' জন)';
    const groups = {};
    members.forEach((m) => { (groups[m.category] = groups[m.category] || []).push(m); });
    $('memberList').innerHTML = Object.entries(groups).map(([cat, list]) => `<h4 style="margin:12px 0 6px">${esc(cat)} — ${list.length} জন</h4>` +
      '<table>' + list.map((m) => `<tr><td>${m.photo ? `<img class="avatar" src="${esc(m.photo)}">` : '<span class="avatar" style="display:inline-block"></span>'}</td><td><b>${esc(m.name)}</b>${m.post ? `<br><span class="muted">${esc(m.post)}</span>` : ''}</td><td>${m.monthly_payer ? '<span class="badge ok">মাসিক চাঁদা</span>' : ''}</td>${me && me.role === 'super_admin' && m.phone ? `<td>${esc(m.phone)}</td>` : ''}</tr>`).join('') + '</table>').join('');
  } catch (e) { $('memberList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// ---------- Dues ----------
let duesSeq = 0; // পুরনো অনুরোধের জবাব নতুনটাকে ওভাররাইট করতে পারবে না (v1.3)
let lastDues = null; // v1.10: চাঁদা ইডিট প্যানেল এই মাসের তথ্য এখান থেকে নেয়
function badge(s) {
  return s === 'পরিশোধ' ? '<span class="badge ok">পরিশোধ</span>' : s === 'আংশিক' ? '<span class="badge part">আংশিক</span>' : s === 'যাচাই বাকি' ? '<span class="badge pend">যাচাই বাকি</span>' : '<span class="badge due">বাকি</span>';
}
async function loadDues() {
  if (!token) return $('duesList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  const my = ++duesSeq;
  const m = $('duesMonth').value, y = $('duesYear').value;
  try {
    const j = await api(`/api/dues?month=${m}&year=${y}`);
    if (my !== duesSeq) return; // এর মধ্যে নতুন অনুরোধ গেলে এই পুরনো জবাব দেখানো হবে না
    lastDues = j;
    // নিয়মিত চাঁদা দেয় এমন সদস্যের আসল সংখ্যা — ১৪ হার্ডকোড নয় (v1.3)
    $('duesPayerNote').textContent = 'প্রতি মাসে নিয়মিত চাঁদা দেয় ' + j.payers.length + ' জন। প্রত্যেকের মাসিক অংক আলাদা করে এডমিন বসান।';
    const isAdmin = me && me.role === 'super_admin';
    const isMod = me && me.is_moderator;
    // v1.7: মডারেটরও নিজের চাঁদা জমা দিতে পারেন — জমা দেওয়ার কার্ড সবার জন্য খোলা (অন্যের নামে জমা শুধু এডমিনের ফর্মে)
    // সাধারণ সদস্য: শুধু চলতি মাস — মাস বাছাইয়ের ঘর দেখানো হয় না
    $('duesMonthRow').classList.toggle('hidden', !j.can_view_all);
    // v1.8: জমা দেওয়ার ফর্মের "কোন মাসের চাঁদা" বাছাইও শুধু যারা সব মাস দেখতে পারেন (এডমিন/মডারেটর) তাদের জন্য
    $('payFormMonthRow').classList.toggle('hidden', !j.can_view_all);
    $('adminFormMonthRow').classList.toggle('hidden', !j.can_view_all);
    // v1.14: প্যাড ডাউনলোড শুধু এডমিন+মডারেটর দেখতে পারেন; প্যাডের তারিখ
    // বদলানোর ঘর শুধু এডমিনের — মডারেটরের ডাউনলোডে আজকের তারিখ+সময় অটো আসে
    $('duesDlRow').classList.toggle('hidden', !(isAdmin || isMod));
    $('duesDlDateWrap').classList.toggle('hidden', !isAdmin);
    $('duesMonthNote').textContent = j.can_view_all ? '' : 'চলতি মাসের চাঁদার হিসাব (' + MONTHS[j.month - 1] + ' ' + j.year + ')';
    $('duesList').innerHTML = '<table><tr><th>সদস্য</th><th>মাসিক অংক</th><th>এই মাসে দিয়েছেন</th><th>সব মিলিয়ে মোট</th><th>অবস্থা</th><th></th></tr>' +
      j.payers.map((p) => `<tr><td><div class="flex">${p.photo ? `<img class="avatar sm" src="${esc(p.photo)}">` : ''}<span><b>${esc(p.name)}</b>${p.post ? `<br><span class="muted">${esc(p.post)}</span>` : ''}</span></div></td><td>${p.monthly_amount == null ? '<span class="muted">অংক বসানো হয়নি</span>' : tk(p.monthly_amount)}</td><td><b>${tk(p.month_total)}</b></td><td>${tk(p.total_given)}</td><td>${badge(p.status)}</td><td>${(isAdmin || isMod) ? p.payments.map((x) => `<div style="font-size:12px">${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''} ${isAdmin && x.status === 'যাচাই বাকি' ? `<button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button>` : ''} ${isAdmin ? `<button class="btn sm" onclick="openDuesEdit(${p.user_id})">ইডিট</button> <button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button>` : ''}</div>`).join('') + (p.ledger_entries || []).map((r) => `<div style="font-size:12px">${esc(r.category)} ${tk(r.amount)} <span class="muted">(${esc(String(r.entry_date).slice(0, 10))})</span>${isAdmin ? ` <button class="btn sm" onclick="editDuesLedgerEntry(${r.id}, ${p.user_id})">ইডিট</button> <button class="btn sm danger" onclick="deleteDuesLedgerEntry(${r.id}, ${p.user_id})">মুছুন</button>` : ''}</div>`).join('') : ''}}</td></tr>`).join('') + '</table>' +
      (j.donors && j.donors.length ? '<h4 style="margin:14px 0 6px">অন্যান্য দাতা (এই মাসে)</h4><table>' + j.donors.map((d) => `<tr><td><b>${esc(d.name)}</b></td><td>${tk(d.total)}</td></tr>`).join('') + '</table>' : '');
    // যাচাই বাকি জমা: এডমিন দেখেন + পরিশোধ করেন; মডারেটর শুধু দেখেন
    $('adminDuesCard').classList.toggle('hidden', !(isAdmin || isMod));
    $('adminPayForm').classList.toggle('hidden', !isAdmin);
    if (isAdmin || isMod) {
      if (isAdmin) {
        const all = await api('/api/members');
        $('adminPayUser').innerHTML = all.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
      }
      const pend = (j.all_payments || []).filter((x) => x.status === 'যাচাই বাকি');
      $('pendingList').innerHTML = pend.length ? pend.map((x) => `<div class="flex" style="margin:6px 0"><span>${esc(x.member_name)} — ${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''}</span>${isAdmin ? `<button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button><button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button>` : ''}</div>`).join('') : '<p class="muted">যাচাই বাকি কোনো জমা নেই।</p>';
    }
  } catch (e) { $('duesList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function submitPay() {
  const method = $('payMethod').value, trxid = $('payTrx').value.trim();
  // v1.8: বিকাশ/নগদ/রকেটে TrxID ছাড়া জমা হয় না (ক্যাশে লাগে না)
  if (method !== 'হাতে ক্যাশ' && !trxid) return $('payMsg').innerHTML = '<div class="err">TrxID দিন</div>';
  // v1.8: চাঁদার মাস ফর্মের "কোন মাসের চাঁদা" বাছাই থেকে আসে — উপরের দেখার মাস থেকে নয়
  const m = Number($('payFormMonth').value), y = Number($('payFormYear').value);
  try {
    const j = await api('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: m, year: y, amount: Number($('payAmount').value), method, trxid, entry_date: $('payDate').value }) });
    $('payMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
    // v1.8: জমা দেওয়ার পর ওই মাসের তালিকাটাই দেখাই, যাতে নতুন জমা চোখে পড়ে
    $('duesMonth').value = m; $('duesYear').value = y;
    loadDues(); loadDashboard();
  } catch (e) { $('payMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function adminRecordPay() {
  const method = $('adminPayMethod').value, trxid = $('adminPayTrx').value.trim();
  // v1.8: বিকাশ/নগদ/রকেটে TrxID ছাড়া জমা হয় না (ক্যাশে লাগে না)
  if (method !== 'হাতে ক্যাশ' && !trxid) return $('adminPayMsg').innerHTML = '<div class="err">TrxID দিন</div>';
  const m = Number($('adminFormMonth').value), y = Number($('adminFormYear').value);
  try {
    const j = await api('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: Number($('adminPayUser').value), month: m, year: y, amount: Number($('adminPayAmount').value), method, trxid, entry_date: $('adminPayDate').value }) });
    $('adminPayMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
    // v1.8: জমা দেওয়ার পর ওই মাসের তালিকাটাই দেখাই, যাতে নতুন জমা চোখে পড়ে
    $('duesMonth').value = m; $('duesYear').value = y;
    loadDues(); loadDashboard();
  } catch (e) { $('adminPayMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function confirmPay(id) { try { await api('/api/dues/' + id + '/confirm', { method: 'POST' }); loadDues(); loadDashboard(); } catch (e) { alert(e.message); } }
async function deletePay(id) { if (!confirm('এই জমা মুছে ফেলবেন?')) return; try { await api('/api/dues/' + id, { method: 'DELETE' }); loadDues(); } catch (e) { alert(e.message); } }

// ---------- চাঁদা ইডিট (v1.10) — চাঁদার জমা (dues) + লেজারের আয়, দুইটাই ----------
// নভেম্বরে চাঁদা শুধু লেজারেই আছে (dues টেবিলে কোনো সারি নেই), তাই ইডিট প্যানেলে
// দুই ধরনের এন্ট্রিই দেখায়।
function yearOptions(sel) {
  let h = '';
  for (let yy = 2026; yy <= new Date().getFullYear() + 1; yy++) h += `<option ${yy === sel ? 'selected' : ''}>${yy}</option>`;
  return h;
}
function openDuesEdit(userId) {
  const p = (lastDues && lastDues.payers || []).find((x) => x.user_id === userId);
  if (!p) return;
  const m = lastDues.month, y = lastDues.year;
  $('duesEditTitle').textContent = 'ইডিট — ' + p.name + ' (' + MONTHS[m - 1] + ' ' + y + ')';
  const payRows = (p.payments || []).map((x) => `<div style="margin:8px 0;padding:8px;border:1px solid #e5eee6;border-radius:8px">
    <div class="grid2">
      <div><label>টাকার অংক</label><input type="number" min="1" id="deAmt-${x.id}" value="${x.amount}"></div>
      <div><label>মাধ্যম</label><select id="deMethod-${x.id}">${['বিকাশ', 'নগদ', 'রকেট', 'হাতে ক্যাশ'].map((mm) => `<option ${mm === x.method ? 'selected' : ''}>${mm}</option>`).join('')}</select></div>
      <div><label>TrxID</label><input id="deTrx-${x.id}" value="${esc(x.trxid || '')}"></div>
      <div><label>তারিখ</label><input type="date" id="deDate-${x.id}" value="${esc(String(x.entry_date).slice(0, 10))}" min="2026-06-03"></div>
      <div><label>মাস</label><select id="deMonth-${x.id}">${MONTHS.map((mm, i) => `<option value="${i + 1}" ${i + 1 === x.month ? 'selected' : ''}>${mm}</option>`).join('')}</select></div>
      <div><label>সাল</label><select id="deYear-${x.id}">${yearOptions(x.year)}</select></div>
      <div><label>অবস্থা</label><select id="deStatus-${x.id}">${['পরিশোধ', 'যাচাই বাকি'].map((ss) => `<option ${ss === x.status ? 'selected' : ''}>${ss}</option>`).join('')}</select></div>
      <div style="align-self:end"><button class="btn sm" onclick="saveDuesEntry(${x.id})">সেভ করুন</button> <button class="btn sm danger" onclick="deleteDuesEntry(${x.id}, ${userId})">মুছুন</button></div>
    </div>
  </div>`).join('');
  const ledRows = (p.ledger_entries || []).map((r) => `<div class="flex" style="margin:6px 0"><span style="flex:1">${esc(r.category)} — ${tk(r.amount)} <span class="muted">(${esc(String(r.entry_date).slice(0, 10))})</span></span><button class="btn sm" onclick="editDuesLedgerEntry(${r.id}, ${userId})">ইডিট</button> <button class="btn sm danger" onclick="deleteDuesLedgerEntry(${r.id}, ${userId})">মুছুন</button></div>`).join('');
  $('duesEditBody').innerHTML =
    '<h4>চাঁদার জমা (' + (p.payments || []).length + 'টি)</h4>' + (payRows || '<p class="muted">এই মাসে কোনো চাঁদার জমা নেই।</p>') +
    '<h4 style="margin-top:12px">লেজারের আয় (' + (p.ledger_entries || []).length + 'টি)</h4>' + (ledRows || '<p class="muted">এই মাসে লেজারে কোনো আয় নেই।</p>');
  $('duesEditMsg').innerHTML = '';
  $('duesEditCard').classList.remove('hidden');
  $('duesEditCard').scrollIntoView({ behavior: 'smooth' });
}
function closeDuesEdit() { $('duesEditCard').classList.add('hidden'); }
async function saveDuesEntry(id) {
  const method = $('deMethod-' + id).value, trxid = $('deTrx-' + id).value.trim();
  if (method !== 'হাতে ক্যাশ' && !trxid) return $('duesEditMsg').innerHTML = '<div class="err">TrxID দিন</div>';
  try {
    const j = await api('/api/dues/' + id, { method: 'PUT', body: JSON.stringify({
      amount: Number($('deAmt-' + id).value), method, trxid,
      status: $('deStatus-' + id).value, entry_date: $('deDate-' + id).value,
      month: Number($('deMonth-' + id).value), year: Number($('deYear-' + id).value) }) });
    $('duesEditMsg').innerHTML = '<div class="okmsg">সেভ হয়েছে।</div>';
    // মাস বদলে গেলে ওই মাসের তালিকাটাই দেখাই
    $('duesMonth').value = j.payment.month; $('duesYear').value = j.payment.year;
    await loadDues(); loadDashboard();
    openDuesEdit(j.payment.user_id);
  } catch (e) { $('duesEditMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function deleteDuesEntry(id, userId) {
  if (!confirm('এই জমা মুছে ফেলবেন?')) return;
  try { await api('/api/dues/' + id, { method: 'DELETE' }); await loadDues(); loadDashboard(); openDuesEdit(userId); }
  catch (e) { alert(e.message); }
}
async function editDuesLedgerEntry(id, userId) {
  let row = null;
  (lastDues.payers || []).forEach((p) => (p.ledger_entries || []).forEach((r) => { if (r.id === id) row = r; }));
  if (!row) return alert('এন্ট্রি পাওয়া যায়নি');
  const amount = prompt('নতুন টাকার অংক লিখুন:', row.amount);
  if (!amount) return;
  try {
    await updateLedgerEntry(row, amount);
    await loadDues(); loadDashboard(); openDuesEdit(userId);
  } catch (e) { alert(e.message); }
}
async function deleteDuesLedgerEntry(id, userId) {
  if (!confirm('এই লেজার এন্ট্রি মুছে ফেলবেন?')) return;
  try {
    await api('/api/ledger/' + id, { method: 'DELETE' });
    await loadDues(); loadDashboard();
    if (!$('duesEditCard').classList.contains('hidden')) openDuesEdit(userId);
  } catch (e) { alert(e.message); }
}

// ---------- Ledger (আয় ও ব্যয় আলাদা ট্যাব) ----------
let ledTab = 'income';
let ledSeq = 0; // পুরনো অনুরোধের জবাব নতুনটাকে ওভাররাইট করতে পারবে না (v1.3 — প্রথম ক্লিকে ট্যাব না বদলানোর কারণ)
function setLedTab(kind) {
  ledTab = kind;
  $('ledTabIncome').classList.toggle('on', kind === 'income');
  $('ledTabExpense').classList.toggle('on', kind === 'expense');
  loadLedger();
}
// খাতের তালিকা বেছে নেওয়া ধরনের (আয়/ব্যয়) মতো দেখানো হয় (v1.3 —
// আগে সব খাত একসাথে দেখাতো বলে ধরন "আয়" থাকলেও প্রথমে ব্যয়ের খাত সিলেক্ট থাকতো)
function renderLedCats() {
  const kind = $('ledKind') ? $('ledKind').value : 'income';
  const prev = $('ledCat') ? $('ledCat').value : '';
  const list = categories.filter((c) => c.kind === kind);
  $('ledCat').innerHTML = list.map((c) => `<option value="${esc(c.name)}">${esc(c.name)} (${c.kind === 'income' ? 'আয়' : 'ব্যয়'})</option>`).join('');
  if (prev && list.some((c) => c.name === prev)) $('ledCat').value = prev;
}
async function loadCats() {
  try { const j = await api('/api/categories'); categories = j.categories; } catch (e) { categories = []; }
  renderLedCats();
}
async function loadLedger(all = false) {
  if (!token) return $('ledgerList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  const my = ++ledSeq;
  await loadCats();
  const isAdmin = me && me.role === 'super_admin';
  const isMod = me && me.is_moderator;
  // v1.14: প্যাড ডাউনলোড শুধু এডমিন+মডারেটর দেখতে পারেন; প্যাডের তারিখ
  // বদলানোর ঘর শুধু এডমিনের — মডারেটরের ডাউনলোডে আজকের তারিখ+সময় অটো আসে
  $('ledDlRow').classList.toggle('hidden', !(isAdmin || isMod));
  $('ledDlDateWrap').classList.toggle('hidden', !isAdmin);
  $('ledgerFormCard').classList.toggle('hidden', !isAdmin);
  try {
    const url = all ? '/api/ledger?all=1' : `/api/ledger?month=${$('ledMonth').value}&year=${$('ledYear').value}`;
    const j = await api(url);
    if (my !== ledSeq) return; // এর মধ্যে নতুন অনুরোধ গেলে এই পুরনো জবাব দেখানো হবে না
    // ব্যয়ের ট্যাবে সবাই যেকোনো মাস দেখতে পারে (v1.2) — তাই ব্যয়ের ট্যাবে মাস বাছাই দেখানো হয়;
    // আয়ের ট্যাবে সাধারণ সদস্য শুধু চলতি মাস দেখেন, মাস বাছাই ও "সব মাস" দেখানো হয় না
    const showMonthRow = j.can_view_all || ledTab === 'expense';
    $('ledMonthRow').classList.toggle('hidden', !showMonthRow);
    $('ledAllBtn').classList.toggle('hidden', !j.can_view_all);
    // v1.4: আয়ের ট্যাবে চলতি মাসের (run_month) কথা লেখা হয়, ব্যয়ের ট্যাবে অনুরোধ করা মাসের (month) —
    // আগে দুই ট্যাবেই month দেখাতো, কিন্তু সদস্যের জন্য month আসলে জোর করে চলতি মাস বসানো হতো।
    $('ledMonthNote').textContent = j.can_view_all ? '' : (ledTab === 'expense' ? 'ব্যয়ের হিসাব (' + MONTHS[j.month - 1] + ' ' + j.year + ') — যেকোনো মাস দেখতে পারেন।' : 'চলতি মাসের হিসাব (' + MONTHS[(j.run_month || j.month) - 1] + ' ' + (j.run_year || j.year) + ')');
    const rows = j.ledger.filter((r) => r.kind === ledTab);
    const inc = j.ledger.filter((r) => r.kind === 'income').reduce((s, r) => s + Number(r.amount), 0);
    const exp = j.ledger.filter((r) => r.kind === 'expense').reduce((s, r) => s + Number(r.amount), 0);
    $('ledgerTotals').innerHTML = `<b>আয়: ${tk(inc)}</b> &nbsp; <b>ব্যয়: ${tk(exp)}</b> &nbsp; <b>বাকি: ${tk(inc - exp)}</b>`;
    $('ledgerList').innerHTML = rows.length ? '<table><tr><th>তারিখ</th><th>খাত</th><th>নাম</th><th>টাকা</th><th></th></tr>' +
      rows.map((r) => `<tr><td>${esc(r.entry_date.slice(0, 10))}</td><td>${esc(r.category)}</td><td>${esc(r.person_name || '—')}${r.note ? `<br><span class="muted">${esc(r.note)}</span>` : ''}</td><td>${tk(r.amount)}</td><td>${isAdmin ? `<button class="btn sm" onclick="editLedger(${r.id})">ইডিট</button> <button class="btn sm danger" onclick="deleteLedger(${r.id})">মুছুন</button>` : ''}</td></tr>`).join('') + '</table>'
      : '<p class="muted">এই তালিকায় কোনো এন্ট্রি নেই।</p>';
  } catch (e) { $('ledgerList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function addLedger() {
  try {
    const j = await api('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: $('ledKind').value, category: $('ledCat').value, person_name: $('ledPerson').value.trim(), amount: Number($('ledAmount').value), entry_date: $('ledDate').value, note: $('ledNote').value.trim() }) });
    $('ledMsg').innerHTML = '<div class="okmsg">যোগ হয়েছে।</div>';
    loadLedger(); loadDashboard();
  } catch (e) { $('ledMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
// লেজার এন্ট্রির টাকার অংক বদলানো — লেজার পাতা আর চাঁদার ইডিট প্যানেল দুই জায়গাতেই ব্যবহার হয় (v1.10)
async function updateLedgerEntry(row, amount) {
  await api('/api/ledger/' + row.id, { method: 'PUT', body: JSON.stringify({ kind: row.kind, category: row.category, person_name: row.person_name, amount: Number(amount), entry_date: String(row.entry_date).slice(0, 10), note: row.note }) });
}
async function editLedger(id) {
  const amount = prompt('নতুন টাকার অংক লিখুন:');
  if (!amount) return;
  try {
    const cur = await api(`/api/ledger?month=${$('ledMonth').value}&year=${$('ledYear').value}`);
    const row = cur.ledger.find((r) => r.id === id);
    if (!row) throw new Error('এন্ট্রি পাওয়া যায়নি। মাস বদলে আবার চেষ্টা করুন।');
    await updateLedgerEntry(row, amount);
    loadLedger(); loadDashboard();
  } catch (e) { alert(e.message); }
}
async function deleteLedger(id) { if (!confirm('এই এন্ট্রি মুছে ফেলবেন?')) return; try { await api('/api/ledger/' + id, { method: 'DELETE' }); loadLedger(); loadDashboard(); } catch (e) { alert(e.message); } }

// ---------- প্যাডে ডাউনলোড (v1.10) — প্রিন্ট ভিউ ----------
// সার্ভারে PDF বানানো হয় না (Bengali shaping pdfkit-এ ভাঙে; Render free-তে হেডলেস
// ব্রাউজার নেই) — ব্রাউজারে প্যাডের প্রিন্ট ভিউ খোলে, সেখান থেকে PDF/প্রিন্ট।
const BN_D = '০১২৩৪৫৬৭৮৯';
const toBn = (s) => String(s).replace(/[0-9]/g, (d) => BN_D[+d]);
const tkBn = (n) => '৳' + toBn(Number(n || 0).toLocaleString('en-US'));
const dateBn = (iso) => { const [y, m, d] = String(iso || '').split('-'); return { d: toBn(d || ''), m: toBn(m || ''), y: toBn(y || '') }; };
// v1.15: প্যাডের ডিজাইন অনুমোদিত ডেমোর মতো — নীতিবাক্য একেবারে উপরে
// (ঈমান, ঐক্য, শিক্ষা বামে / সেবা, উন্নয়ন ডানে), বিসমিল্লাহ তার নিচে
// আলাদা লাইনে, উপরের প্যাডিং ৫মিমি; টেবিল ৯pt যাতে ৩০ সারি এক পেজে
// ধরে; সাইনের লাইনের উপরে ১০মিমি ফাঁকা জায়গা (হাতে সাইন করার জন্য)।
// ডাউনলোডে মোটের আলাদা লাইন নেই — টেবিলের মোট সারিতেই মোট/আদায়/বাকি।
const PAD_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: "Noto Sans Bengali", sans-serif; font-size: 11pt; color: #1a1a1a; }
  .page { position: relative; width: 210mm; height: 297mm; padding: 5mm 13mm 12mm 13mm; background-color: #f2f7ee; background-image: url("/pattern.svg"); background-repeat: repeat; overflow: hidden; page-break-after: always; }
  .page:last-of-type { page-break-after: auto; }
  .wm { position: absolute; top: 82mm; left: 30mm; width: 150mm; height: 150mm; opacity: 0.06; z-index: 0; }
  .content { position: relative; z-index: 1; }
  .toprow { width: 100%; font-size: 10pt; margin-bottom: 2mm; }
  .toprow td { vertical-align: top; padding: 0; }
  .toprow .r { text-align: right; }
  .bismillah { text-align: center; font-weight: 700; font-size: 11pt; margin: 0 0 1.5mm 0; }
  .head { width: 100%; }
  .head td { vertical-align: middle; padding: 0; }
  .head td.logo { width: 26mm; }
  .head img.logo { width: 24mm; height: 24mm; display: block; }
  .org-bn { font-family: "Noto Serif Bengali", serif; font-size: 20pt; font-weight: 700; color: #177245; line-height: 1.2; }
  .org-en { font-family: "Noto Sans", sans-serif; font-size: 12.5pt; font-weight: 700; color: #1c1c1c; margin-top: 1mm; }
  .addr { font-size: 11pt; margin-top: 1mm; }
  .rule { border: none; border-top: 2pt solid #177245; border-bottom: 0.75pt solid #177245; height: 1.2mm; margin: 2.5mm 0 2mm 0; }
  .daterow { text-align: right; font-size: 11pt; margin-bottom: 2.5mm; }
  .dbox { display: inline-block; width: 13mm; height: 8mm; border: 0.75pt solid #333; text-align: center; line-height: 8mm; margin-left: 1mm; background: rgba(255,255,255,0.55); vertical-align: middle; }
  .dbox.y { width: 17mm; }
  .time { font-family: "Noto Sans", sans-serif; font-size: 11pt; margin-left: 4mm; vertical-align: middle; }
  .title { text-align: center; font-family: "Noto Serif Bengali", serif; font-size: 15pt; font-weight: 700; color: #177245; margin: 1.5mm 0 3mm 0; }
  h3.sec { font-size: 12pt; color: #177245; margin: 5mm 0 1.5mm 0; border-bottom: 1pt solid #bcd8c6; padding-bottom: 1mm; }
  table.data { width: 100%; border-collapse: collapse; font-size: 9pt; }
  table.data th { background: rgba(220,234,217,0.85); color: #177245; text-align: left; padding: 1.2mm 2.5mm; border: 0.5pt solid #a9c6ae; }
  table.data td { padding: 0.5mm 2.5mm; border: 0.5pt solid #b9cdb2; background: rgba(255,255,255,0.35); }
  td.amt, th.amt { text-align: right; white-space: nowrap; }
  td.c, th.c { text-align: center; white-space: nowrap; }
  tr.total td { font-weight: 700; background: rgba(232,243,236,0.9); border-top: 1pt solid #177245; }
  .paid { color: #177245; font-weight: 700; }
  .due { color: #b3261e; }
  .muted { color: #666; }
  .sign { width: 100%; margin-top: 10mm; font-size: 10.5pt; }
  .sign td { text-align: center; vertical-align: top; padding: 0; }
  .sign .line { border-top: 0.75pt solid #333; width: 55mm; margin: 0 auto 1.5mm auto; }
  .bottomrule { position: absolute; left: 13mm; right: 13mm; bottom: 9mm; border: none; border-top: 2pt solid #177245; border-bottom: 0.75pt solid #177245; height: 1.2mm; z-index: 1; }
  .printbar { text-align: center; margin: 12px 0; }
  .printbar button { background: #0B5D2E; color: #fff; border: none; border-radius: 8px; padding: 10px 20px; font-size: 15px; cursor: pointer; font-family: inherit; }
  @media print { .printbar { display: none; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  `;
// এক পেজের প্যাড — হেডার + তারিখ + শিরোনাম + বিষয় + সাইনের জায়গা
// (সাইন গতকালকের মতো: নাম ছাপা + খালি লাইন, হাতে সাইন — অটো সাইন নয়)।
function padPageHTML({ title, dateISO, body, timeBn }) {
  const dt = dateBn(dateISO);
  return `<div class="page"><img class="wm" src="/watermark-logo.png" alt=""><div class="content">
  <table class="toprow"><tr><td>ঈমান, ঐক্য, শিক্ষা</td><td class="r">সেবা, উন্নয়ন</td></tr></table>
  <div class="bismillah">বিসমিল্লাহির রহমানির রহিম</div>
  <table class="head"><tr><td class="logo"><img class="logo" src="/logo.png" alt="লোগো"></td><td><div class="org-bn">আল-ফালাহ ইসলামী সমাজ উন্নয়ন পরিষদ</div><div class="org-en">Al-Falah Islamic Social Development Council</div><div class="addr">দিউপাড়া পূর্বপাড়া, পূর্বধলা, নেত্রকোণা।</div></td></tr></table>
  <hr class="rule">
  <div class="daterow">তারিখ: <span class="dbox">${dt.d}</span><span class="dbox">${dt.m}</span><span class="dbox y">${dt.y}</span>${timeBn ? `<span class="time">সময়: ${esc(timeBn)}</span>` : ''}</div>
  <div class="title">${esc(title)}</div>
  ${body}
  <table class="sign"><tr><td><div class="line"></div>তাহসান আহমেদ সোহেল<br><span class="muted">সভাপতি</span></td><td><div class="line"></div>হারুন মিয়া<br><span class="muted">কোষাধ্যক্ষ</span></td></tr></table>
  </div><hr class="bottomrule"></div>`;
}
function padHTML({ title, dateISO, body, timeBn }) {
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${PAD_CSS}</style></head><body>
  <div class="printbar"><button onclick="window.print()">PDF ডাউনলোড / প্রিন্ট</button></div>
  ${padPageHTML({ title, dateISO, body, timeBn })}</body></html>`;
}
function openPadPages(title, dateISO, bodies, timeBn) {
  const w = window.open('', '_blank');
  if (!w) return alert('পপ-আপ বন্ধ আছে — ব্রাউজার থেকে পপ-আপ চালু করুন।');
  w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${PAD_CSS}</style></head><body>
  <div class="printbar"><button onclick="window.print()">PDF ডাউনলোড / প্রিন্ট</button></div>
  ${bodies.map((body) => padPageHTML({ title, dateISO, body, timeBn })).join('')}</body></html>`);
  w.document.close();
}
function openPad(title, dateISO, body, timeBn) {
  const w = window.open('', '_blank');
  if (!w) return alert('পপ-আপ বন্ধ আছে — ব্রাউজার থেকে পপ-আপ চালু করুন।');
  w.document.write(padHTML({ title, dateISO, body, timeBn }));
  w.document.close();
}
// মডারেটরের ডাউনলোডে প্যাডের তারিখ বদলানো যায় না — ডাউনলোডের সময়ের
// তারিখ ও সময় অটো লেখা থাকে (v1.14); এডমিনের ক্ষেত্রে তারিখ বদলানো যায়।
// v1.15: সময় ১২-ঘণ্টা ফরম্যাটে, ইংরেজি সংখ্যায় (যেমন "10:20 am") —
// ডাউনলোডের মুহূর্তের লাইভ সময়; "10:20 am" শুধু ফরম্যাটের উদাহরণ,
// নির্দিষ্ট সময় নয় (আগে ২৪-ঘণ্টা বাংলা সংখ্যায় ছিল)।
const nowTime12 = () => { const n = new Date(); let h = n.getHours(); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + String(n.getMinutes()).padStart(2, '0') + ' ' + ap; };
const isModOnly = () => me && me.is_moderator && me.role !== 'super_admin';
// v1.15: প্যাড ডাউনলোডে প্রতি পেজে ৩০ লাইন; প্রতি পেজের নিচে সাইনের
// জায়গা থাকে (padPageHTML-এ), তাই লম্বা তালিকা পেজে ভাগ হয়।
const PAD_PER_PAGE = 30;
const chunkRows = (rows, n = PAD_PER_PAGE) => { const out = []; for (let i = 0; i < rows.length; i += n) out.push(rows.slice(i, i + n)); return out.length ? out : [[]]; };
async function downloadDues() {
  if (!lastDues) return alert('আগে চাঁদার তালিকা দেখুন।');
  const m = lastDues.month, y = lastDues.year;
  const modOnly = isModOnly();
  const dateISO = modOnly ? new Date().toISOString().slice(0, 10) : ($('duesDlDate').value || new Date().toISOString().slice(0, 10));
  const total = lastDues.payers.reduce((s, p) => s + Number(p.month_total || 0), 0);
  const monthlyTotal = lastDues.payers.reduce((s, p) => s + Number(p.monthly_amount || 0), 0);
  const dueTotal = monthlyTotal - total;
  const chunks = chunkRows(lastDues.payers);
  const bodies = chunks.map((page, pi) => {
    const start = pi * PAD_PER_PAGE;
    const rows = page.map((p, i) => `<tr><td class="c">${toBn(start + i + 1)}</td><td>${esc(p.name)}</td><td class="amt">${p.monthly_amount == null ? '—' : tkBn(p.monthly_amount)}</td><td class="amt">${tkBn(p.month_total)}</td><td class="c ${p.status === 'পরিশোধ' ? 'paid' : 'due'}">${esc(p.status)}</td></tr>`).join('');
    const isLast = pi === chunks.length - 1;
    return `<h3 class="sec">মাসিক চাঁদা</h3><table class="data"><tr><th class="c">ক্রমিক</th><th>সদস্য</th><th class="amt">মাসিক অংক</th><th class="amt">এই মাসে দিয়েছেন</th><th class="c">অবস্থা</th></tr>${rows}${isLast ? `<tr class="total"><td colspan="2">মোট (${toBn(lastDues.payers.length)} জন চাঁদাদাতা)</td><td class="amt">${tkBn(monthlyTotal)}</td><td class="amt">${tkBn(total)}</td><td class="c">বাকি ${tkBn(dueTotal)}</td></tr>` : ''}</table>`;
  });
  // অন্যান্য দাতা — শেষ পেজের পরে আলাদা পেজে (বেশি হলে ৩০ করে ভাগ)
  const donors = lastDues.donors || [];
  if (donors.length) {
    chunkRows(donors).forEach((page) => {
      bodies.push(`<h3 class="sec">অন্যান্য দাতা (এই মাসে)</h3><table class="data"><tr><th>নাম</th><th class="amt">টাকা</th></tr>${page.map((d) => `<tr><td>${esc(d.name)}</td><td class="amt">${tkBn(d.total)}</td></tr>`).join('')}</table>`);
    });
  }
  openPadPages('মাসিক চাঁদার হিসাব — ' + MONTHS[m - 1] + ' ' + toBn(y), dateISO, bodies, modOnly ? nowTime12() : null);
}
async function downloadLedger(kind) {
  const m = $('ledMonth').value, y = $('ledYear').value;
  const modOnly = isModOnly();
  const dateISO = modOnly ? new Date().toISOString().slice(0, 10) : ($('ledDlDate').value || new Date().toISOString().slice(0, 10));
  try {
    const j = await api(`/api/ledger?month=${m}&year=${y}&kind=${kind}`);
    const rows = j.ledger.filter((r) => r.kind === kind);
    const total = rows.reduce((s, r) => s + Number(r.amount), 0);
    const isInc = kind === 'income';
    const chunks = chunkRows(rows);
    const bodies = chunks.map((page, pi) => {
      const isLast = pi === chunks.length - 1;
      return `<h3 class="sec">${isInc ? 'আয়' : 'ব্যয়'}</h3><table class="data"><tr><th>তারিখ</th><th>খাত</th><th>নাম</th><th class="amt">টাকা</th></tr>` +
        (page.length ? page.map((r) => `<tr><td>${toBn(String(r.entry_date).slice(0, 10))}</td><td>${esc(r.category)}</td><td>${esc(r.person_name || '—')}</td><td class="amt">${tkBn(r.amount)}</td></tr>`).join('') : `<tr><td colspan="4" class="muted">এই মাসে কোনো ${isInc ? 'আয়' : 'ব্যয়'} নেই</td></tr>`) +
        (isLast ? `<tr class="total"><td colspan="3">মোট ${isInc ? 'আয়' : 'ব্যয়'}</td><td class="amt">${tkBn(total)}</td></tr>` : '') + `</table>`;
    });
    openPadPages(`${isInc ? 'আয়ের হিসাব' : 'ব্যয়ের হিসাব'} — ${MONTHS[Number(m) - 1]} ${toBn(y)}`, dateISO, bodies, modOnly ? nowTime12() : null);
  } catch (e) { alert(e.message); }
}
// ---------- আইপিএস তহবিল ডাউনলোড (v1.15) ----------
// ১ মাস বা সব ১২ মাস বেছে নেওয়া যায়; কে কবে কত দিয়েছে তার তালিকা
// প্যাডে আসে (প্রতি পেজে ৩০ লাইন, প্রতি পেজের নিচে সাইনের জায়গা)।
// ডাউনলোডের নিয়ম অন্য ডাউনলোডের মতোই — সদস্য পারবে না, মডারেটর
// পারবে (তারিখ আজকের + লাইভ সময়), এডমিন তারিখ বদলাতে পারবে।
async function downloadIps() {
  const scope = $('ipsDlScope').value; // 'month' | 'year'
  const m = Number($('ipsMonth').value), y = Number($('ipsYear').value);
  const modOnly = isModOnly();
  const dateISO = modOnly ? new Date().toISOString().slice(0, 10) : ($('ipsDlDate').value || new Date().toISOString().slice(0, 10));
  try {
    const j = scope === 'year'
      ? await api(`/api/ips-fund?year=${y}&all=1`)
      : await api(`/api/ips-fund?month=${m}&year=${y}`);
    const rows = j.entries || [];
    const total = rows.reduce((s, r) => s + Number(r.amount), 0);
    const cols = scope === 'year' ? 5 : 4;
    const chunks = chunkRows(rows);
    const bodies = chunks.map((page, pi) => {
      const isLast = pi === chunks.length - 1;
      const head = scope === 'year'
        ? `<tr><th>মাস</th><th>তারিখ</th><th>নাম</th><th>মন্তব্য</th><th class="amt">টাকা</th></tr>`
        : `<tr><th>তারিখ</th><th>নাম</th><th>মন্তব্য</th><th class="amt">টাকা</th></tr>`;
      const body = page.length ? page.map((r) => scope === 'year'
        ? `<tr><td>${esc(MONTHS[Number(r.month) - 1])}</td><td>${toBn(String(r.entry_date).slice(0, 10))}</td><td>${esc(r.person_name)}</td><td>${esc(r.note || '—')}</td><td class="amt">${tkBn(r.amount)}</td></tr>`
        : `<tr><td>${toBn(String(r.entry_date).slice(0, 10))}</td><td>${esc(r.person_name)}</td><td>${esc(r.note || '—')}</td><td class="amt">${tkBn(r.amount)}</td></tr>`).join('')
        : `<tr><td colspan="${cols}" class="muted">কোনো জমা নেই</td></tr>`;
      return `<h3 class="sec">আইপিএস তহবিল</h3><table class="data">${head}${body}${isLast ? `<tr class="total"><td colspan="${cols - 1}">মোট</td><td class="amt">${tkBn(total)}</td></tr>` : ''}</table>`;
    });
    const title = scope === 'year'
      ? `আইপিএস তহবিল — ${toBn(y)} (১২ মাস)`
      : `আইপিএস তহবিল — ${MONTHS[m - 1]} ${toBn(y)}`;
    openPadPages(title, dateISO, bodies, modOnly ? nowTime12() : null);
  } catch (e) { alert(e.message); }
}
async function deleteLedger(id) { if (!confirm('এই এন্ট্রি মুছে ফেলবেন?')) return; try { await api('/api/ledger/' + id, { method: 'DELETE' }); loadLedger(); loadDashboard(); } catch (e) { alert(e.message); } }

// ---------- Documents ----------
async function loadDocs() {
  if (!token) return $('docGrid').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  const isAdmin = me && me.role === 'super_admin';
  $('docFormCard').classList.toggle('hidden', !isAdmin);
  try {
    const j = await api('/api/documents');
    $('docGrid').innerHTML = j.documents.map((d) => `<div class="doc"><a href="${esc(d.file_url)}" target="_blank"><img src="${esc(d.file_url)}" onerror="this.style.display='none'"></a><div class="b"><b>${esc(d.title)}</b><br><span class="muted">${esc(d.doc_date.slice(0, 10))}</span>${isAdmin ? `<br><button class="btn sm danger" onclick="deleteDoc(${d.id})">মুছুন</button>` : ''}</div></div>`).join('') || '<p class="muted">কোনো ডকুমেন্ট নেই।</p>';
  } catch (e) { $('docGrid').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function uploadDoc() {
  try {
    const f = $('docFile').files[0];
    if (!f) throw new Error('ফাইল বাছাই করুন');
    const fd = new FormData();
    fd.append('file', f); fd.append('title', $('docTitle').value.trim()); fd.append('doc_date', $('docDate').value);
    const r = await fetch('/api/documents', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'আপলোড হয়নি');
    $('docMsg').innerHTML = '<div class="okmsg">আপলোড হয়েছে।</div>';
    loadDocs();
  } catch (e) { $('docMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function deleteDoc(id) { if (!confirm('এই ডকুমেন্ট মুছে ফেলবেন?')) return; try { await api('/api/documents/' + id, { method: 'DELETE' }); loadDocs(); } catch (e) { alert(e.message); } }

// ---------- আইপিএস তহবিল (v1.10) — মোট আয়/ব্যয় থেকে আলাদা ----------
// লগইন করা যেকোনো সদস্য যেকোনো মাস দেখতে পারেন (১২ মাস + সাল বাছাই); লেখা শুধু Super Admin।
let ipsEditId = null;
async function loadIps() {
  if (!token) return $('ipsList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  const m = $('ipsMonth').value, y = $('ipsYear').value;
  try {
    const j = await api(`/api/ips-fund?month=${m}&year=${y}`);
    const isAdmin = me && me.role === 'super_admin';
    const isMod = me && me.is_moderator;
    $('ipsFormCard').classList.toggle('hidden', !isAdmin);
    // v1.15: আইপিএস ডাউনলোড শুধু এডমিন+মডারেটর দেখতে পারেন; প্যাডের
    // তারিখ বদলানোর ঘর শুধু এডমিনের — মডারেটরের ডাউনলোডে আজকের
    // তারিখ + লাইভ সময় ("10:20 am" ফরম্যাটে) অটো আসে
    $('ipsDlRow').classList.toggle('hidden', !(isAdmin || isMod));
    $('ipsDlDateWrap').classList.toggle('hidden', !isAdmin);
    $('ipsTotals').innerHTML = `<b>এই মাসে: ${tk(j.month_total)}</b> &nbsp; <b>সব মিলিয়ে: ${tk(j.all_total)}</b>`;
    $('ipsList').innerHTML = j.entries.length ? '<table><tr><th>নাম</th><th>তারিখ</th><th>মন্তব্য</th><th>টাকা</th><th></th></tr>' +
      j.entries.map((r) => `<tr><td><b>${esc(r.person_name)}</b></td><td>${esc(String(r.entry_date).slice(0, 10))}</td><td>${esc(r.note || '—')}</td><td>${tk(r.amount)}</td><td>${isAdmin ? `<button class="btn sm" onclick="editIps(${r.id})">ইডিট</button> <button class="btn sm danger" onclick="deleteIps(${r.id})">মুছুন</button>` : ''}</td></tr>`).join('') + '</table>'
      : '<p class="muted">এই মাসে আইপিএস তহবিলে কোনো জমা নেই।</p>';
    if (isAdmin) {
      const all = await api('/api/members');
      $('ipsPerson').innerHTML = all.members.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('');
    }
  } catch (e) { $('ipsList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function saveIps() {
  const body = { person_name: $('ipsPerson').value.trim(), amount: Number($('ipsAmount').value), month: Number($('ipsFormMonth').value), year: Number($('ipsFormYear').value), entry_date: $('ipsDate').value, note: $('ipsNote').value.trim() };
  try {
    if (ipsEditId) {
      await api('/api/admin/ips-fund/' + ipsEditId, { method: 'PUT', body: JSON.stringify(body) });
      $('ipsMsg').innerHTML = '<div class="okmsg">আপডেট হয়েছে।</div>';
    } else {
      await api('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify(body) });
      $('ipsMsg').innerHTML = '<div class="okmsg">যোগ হয়েছে।</div>';
    }
    ipsEditId = null; $('ipsSaveBtn').textContent = 'যোগ করুন';
    $('ipsAmount').value = ''; $('ipsNote').value = '';
    // জমা যে মাসের, সেই মাসের তালিকাটাই দেখাই
    $('ipsMonth').value = String(body.month); $('ipsYear').value = String(body.year);
    loadIps();
  } catch (e) { $('ipsMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function editIps(id) {
  try {
    const j = await api(`/api/ips-fund?month=${$('ipsMonth').value}&year=${$('ipsYear').value}`);
    const row = j.entries.find((r) => r.id === id);
    if (!row) throw new Error('এন্ট্রি পাওয়া যায়নি');
    ipsEditId = id;
    $('ipsPerson').value = row.person_name;
    $('ipsAmount').value = row.amount;
    $('ipsFormMonth').value = String(row.month);
    $('ipsFormYear').value = String(row.year);
    $('ipsDate').value = String(row.entry_date).slice(0, 10);
    $('ipsNote').value = row.note || '';
    $('ipsSaveBtn').textContent = 'আপডেট করুন';
    $('ipsFormCard').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { alert(e.message); }
}
async function deleteIps(id) { if (!confirm('এই জমা মুছে ফেলবেন?')) return; try { await api('/api/admin/ips-fund/' + id, { method: 'DELETE' }); loadIps(); } catch (e) { alert(e.message); } }

// ---------- Profile ----------
async function loadProfile() {
  if (!token) return $('profileBox').innerHTML = '<p class="muted">লগইন করুন।</p>';
  const isMod = me && me.is_moderator;
  $('profileBox').innerHTML = `<div class="flex">${me.photo ? `<img class="avatar" src="${esc(me.photo)}">` : ''}<div><b>${esc(me.name)}</b><br><span class="muted">${esc(me.category)}${me.post ? ' — ' + esc(me.post) : ''}</span><br><span>ভূমিকা: <b>${esc(roleLabel(me))}</b></span>${isMod ? '<br><span class="badge">মডারেটর (শুধু দেখতে পারেন)</span>' : ''}</div></div>
  ${isMod ? '' : `<label>নাম</label><input id="pfName" value="${esc(me.name)}">
  <label>ফোন নম্বর</label><input id="pfPhone" value="${esc(me.phone || '')}">
  <label>প্রোফাইল ছবি বদলান</label><input id="pfPhoto" type="file" accept="image/*">
  <div class="flex" style="margin-top:10px"><button class="btn" onclick="saveProfile()">সেভ করুন</button></div><div id="pfMsg"></div>
  <h4 style="margin-top:16px">পিন বদলান</h4>
  <label>পুরনো পিন</label><input id="oldPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
  <label>নতুন পিন (৪ সংখ্যা)</label><input id="newPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
  <div class="flex" style="margin-top:10px"><button class="btn" onclick="changePin()">পিন বদলান</button></div><div id="pinMsg"></div>`}`;
}
async function changePin() {
  try {
    const j = await api('/api/auth/change-pin', { method: 'POST', body: JSON.stringify({ old_pin: $('oldPin').value.trim(), new_pin: $('newPin').value.trim() }) });
    $('pinMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
  } catch (e) { $('pinMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function saveProfile() {
  try {
    let photo;
    const f = $('pfPhoto').files[0];
    if (f) { photo = await fileToDataURL(f); if (photo.length > 400000) throw new Error('ছবি অনেক বড়।'); }
    const j = await api('/api/me', { method: 'PUT', body: JSON.stringify({ name: $('pfName').value.trim(), phone: $('pfPhone').value.trim(), ...(photo ? { photo } : {}) }) });
    me = j.user; $('pfMsg').innerHTML = '<div class="okmsg">সেভ হয়েছে।</div>';
  } catch (e) { $('pfMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// ---------- Admin ----------
let adminMembers = [];
async function loadAdmin() {
  if (!me || me.role !== 'super_admin') return;
  await loadCats();
  $('catList').innerHTML = categories.map((c) => `<div class="flex" style="margin:6px 0"><span style="flex:1">${esc(c.name)} (${c.kind === 'income' ? 'আয়' : 'ব্যয়'})</span><button class="btn sm" onclick="renameCategory(${c.id},'${esc(c.name)}','${c.kind}')">নাম বদলান</button><button class="btn sm danger" onclick="deleteCategory(${c.id})">মুছুন</button></div>`).join('');
  try {
    const j = await api('/api/members');
    adminMembers = j.members;
    $('payerAdminList').innerHTML = '<table><tr><th>নাম</th><th>ফোন</th><th>মাসিক চাঁদা দেয়?</th><th>মাসিক অংক (৳)</th><th></th></tr>' +
      j.members.map((m) => `<tr><td>${esc(m.name)}${m.post ? `<br><span class="muted">${esc(m.post)}</span>` : ''}</td><td>${esc(m.phone || '—')}</td><td>${m.monthly_payer ? 'হ্যাঁ' : 'না'}</td><td><input type="number" min="0" id="amt-${m.id}" value="${m.monthly_amount ?? ''}" placeholder="অংক" style="width:110px"></td><td><button class="btn sm" onclick="savePayer(${m.id},true)">সেভ করুন</button> <button class="btn sm danger" onclick="savePayer(${m.id},false)">চাঁদা থেকে বাদ</button> <button class="btn sm" onclick="editMember(${m.id})">প্রোফাইল ইডিট</button> <button class="btn sm danger" onclick="deleteMember(${m.id})">সদস্য মুছুন</button> <button class="btn sm ghost" onclick="resetPin(${m.id},'${esc(m.name)}')">পিন সেট</button> <button class="btn sm ${m.is_moderator ? 'danger' : ''}" onclick="toggleMod(${m.id},${!!m.is_moderator})">${m.is_moderator ? 'মডারেটর বাদ দিন' : 'মডারেটর করুন'}</button></td></tr>`).join('') + '</table>';
    $('mergeKeep').innerHTML = '<option value="">থাকবে যার নাম (বাছাই করুন)</option>' + j.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    $('mergeDup').innerHTML = '<option value="">মিশবে যার নাম (বাছাই করুন)</option>' + j.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    const s = await api('/api/settings');
    $('setPayNum').value = s.settings.payment_number || '';
    $('setPayNote').value = s.settings.payment_note || '';
    loadBannerAdmin();
  } catch (e) { $('payerAdminList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
// সদস্যের প্রোফাইল এডিট (v1.7, শুধু এডমিন) — নাম, ফোন, ক্যাটাগরি, পদ, role,
// মাসিক চাঁদা/অংক, ছবি। নাম বদলালে তার চাঁদা ও লেজারের নামও সার্ভারেই বদলে যায়।
function editMember(id) {
  const m = adminMembers.find((x) => x.id === id);
  if (!m) return alert('সদস্য পাওয়া যায়নি');
  $('editMemberId').value = m.id;
  $('editName').value = m.name;
  $('editPhone').value = m.phone || '';
  $('editCategory').value = m.category || 'সাধারণ সদস্য';
  $('editPost').value = m.post || '';
  $('editRole').value = m.role === 'committee' ? 'committee' : 'member';
  $('editPayer').checked = !!m.monthly_payer;
  $('editAmount').value = m.monthly_amount ?? '';
  $('editPhoto').value = '';
  $('editMemberTitle').textContent = 'প্রোফাইল ইডিট — ' + m.name;
  $('editMemberCard').classList.remove('hidden');
  $('editMemberCard').scrollIntoView({ behavior: 'smooth' });
}
function cancelMemberEdit() { $('editMemberCard').classList.add('hidden'); }
async function saveMemberEdit() {
  try {
    const id = Number($('editMemberId').value);
    let photo;
    const f = $('editPhoto').files[0];
    if (f) { photo = await fileToDataURL(f); if (photo.length > 400000) throw new Error('ছবি অনেক বড়। ছোট ছবি দিন।'); }
    const j = await api('/api/admin/members/' + id, { method: 'PUT', body: JSON.stringify({
      name: $('editName').value.trim(), phone: $('editPhone').value.trim(),
      category: $('editCategory').value, post: $('editPost').value.trim(),
      role: $('editRole').value, monthly_payer: $('editPayer').checked,
      monthly_amount: $('editPayer').checked ? ($('editAmount').value === '' ? null : Number($('editAmount').value)) : null,
      ...(photo ? { photo } : {}) }) });
    $('editMemberMsg').innerHTML = '<div class="okmsg">সেভ হয়েছে — ' + esc(j.user.name) + '</div>';
    loadAdmin();
  } catch (e) { $('editMemberMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
// সদস্য বাদ দেওয়া (v1.7, শুধু এডমিন) — টাকার হিসাব থেকে যায়, লগইন মুছে যায়।
async function deleteMember(id) {
  const m = adminMembers.find((x) => x.id === id);
  if (!m) return alert('সদস্য পাওয়া যায়নি');
  if (!confirm(m.name + ' — এই সদস্যকে বাদ দেবেন?\n\nতার চাঁদা ও আয়-ব্যয়ের হিসাব থেকে যাবে (টাকার মোট বদলাবে না), কিন্তু তার নাম তালিকা থেকে মুছে যাবে আর তার লগইন বন্ধ হয়ে যাবে।')) return;
  try { const j = await api('/api/admin/members/' + id, { method: 'DELETE' }); alert(j.message || 'সদস্য বাদ দেওয়া হয়েছে।'); loadAdmin(); }
  catch (e) { alert(e.message); }
}
// ডুপ্লিকেট নাম এক করা (v1.7, শুধু এডমিন) — দুই সারি একজনের হলে এক করে দেওয়া।
async function mergeMembers() {
  const keepId = Number($('mergeKeep').value), dupId = Number($('mergeDup').value);
  if (!keepId || !dupId) { $('mergeMsg').innerHTML = '<div class="err">দুইজন সদস্যই বাছাই করুন।</div>'; return; }
  if (keepId === dupId) { $('mergeMsg').innerHTML = '<div class="err">দুইজন আলাদা সদস্য বাছাই করুন।</div>'; return; }
  const keep = adminMembers.find((x) => x.id === keepId), dup = adminMembers.find((x) => x.id === dupId);
  if (!confirm('"' + (dup ? dup.name : '') + '" — "' + (keep ? keep.name : '') + '"-এর সাথে এক করবেন?\n\nডুপ্লিকেটের চাঁদা, হিসাব, মডারেটর/মাসিক চাঁদা আর লগইন — সব থাকবে যার নামে চলে যাবে, তারপর ডুপ্লিকেট নাম মুছে যাবে।')) return;
  try {
    const j = await api('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: keepId, duplicate_id: dupId }) });
    $('mergeMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
    loadAdmin();
  } catch (e) { $('mergeMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function addCategory() {
  try { await api('/api/categories', { method: 'POST', body: JSON.stringify({ name: $('catName').value.trim(), kind: $('catKind').value }) }); $('catName').value = ''; loadAdmin(); loadCats(); }
  catch (e) { alert(e.message); }
}
async function renameCategory(id, old, kind) {
  const name = prompt('খাতের নতুন নাম:', old);
  if (!name) return;
  // নাম বদলালে খাতের ধরন (আয়/ব্যয়) যেমন ছিল তেমনই থাকে — আগে ভুল করে সবসময় "ব্যয়" হয়ে যেতো (v1.3)
  try { await api('/api/categories/' + id, { method: 'PUT', body: JSON.stringify({ name, kind: kind || 'expense' }) }); loadAdmin(); } catch (e) { alert(e.message); }
}
async function deleteCategory(id) { if (!confirm('এই খাত মুছে ফেলবেন?')) return; try { await api('/api/categories/' + id, { method: 'DELETE' }); loadAdmin(); } catch (e) { alert(e.message); } }
async function savePayer(id, on) {
  try {
    const amt = $(`amt-${id}`).value;
    await api('/api/admin/payers/' + id, { method: 'PUT', body: JSON.stringify({ monthly_payer: on, monthly_amount: on ? (amt === '' ? null : Number(amt)) : null }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
}
async function saveSettings() {
  try {
    await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ payment_number: $('setPayNum').value.trim(), payment_note: $('setPayNote').value.trim() }) });
    $('setMsg').innerHTML = '<div class="okmsg">সেভ হয়েছে।</div>';
  } catch (e) { $('setMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function resetPin(id, name) {
  // v1.2: OTP নেই — এডমিন সরাসরি নতুন পিন সেট করে দেন (খালি রাখলে পিন মুছে যাবে)
  const pin = prompt(name + '-এর নতুন ৪ সংখ্যার পিন লিখুন (খালি রাখলে পিন মুছে যাবে):');
  if (pin === null) return;
  try {
    if (pin.trim() === '') {
      const j = await api('/api/admin/reset-pin/' + id, { method: 'POST' });
      alert(j.message);
    } else if (/^\d{4}$/.test(pin.trim())) {
      const j = await api('/api/admin/set-pin/' + id, { method: 'POST', body: JSON.stringify({ pin: pin.trim() }) });
      alert(j.message);
    } else {
      alert('পিন ৪ সংখ্যার হতে হবে');
    }
  } catch (e) { alert(e.message); }
}
async function toggleMod(id, current) {
  if (!confirm(current ? 'এই সদস্যের মডারেটর অ্যাকসেস বাদ দেবেন?' : 'এই সদস্যকে মডারেটর বানাবেন? মডারেটর সব দেখতে পারবেন, কিন্তু কিছুই বদলাতে পারবেন না।')) return;
  try { await api('/api/admin/moderators/' + id, { method: 'PUT', body: JSON.stringify({ is_moderator: !current }) }); loadAdmin(); }
  catch (e) { alert(e.message); }
}
async function downloadBackup(format) {
  try {
    const r = await fetch('/api/admin/export?format=' + format, { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'ডাউনলোড হয়নি'); }
    const blob = await r.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'al-falah-backup-' + new Date().toISOString().slice(0, 10) + (format === 'json' ? '.json' : '.csv');
    a.click();
    $('backupMsg').innerHTML = '<div class="okmsg">ব্যাকআপ ডাউনলোড হচ্ছে।</div>';
  } catch (e) { $('backupMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

fillMonthYear();
loadBanner();
loadLastMonth();
loadMe();
