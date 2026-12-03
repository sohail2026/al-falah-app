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
  for (const id of ['duesMonth', 'ledMonth', 'payFormMonth', 'adminFormMonth']) {
    const s = $(id); s.innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === now.getMonth() + 1 ? 'selected' : ''}>${m}</option>`).join('');
  }
  for (const id of ['duesYear', 'ledYear', 'payFormYear', 'adminFormYear']) {
    const s = $(id); let h = '';
    for (let y = 2026; y <= now.getFullYear() + 1; y++) h += `<option ${y === now.getFullYear() ? 'selected' : ''}>${y}</option>`;
    s.innerHTML = h;
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const id of ['payDate', 'adminPayDate', 'ledDate', 'docDate']) { const el = $(id); if (el) el.value = today; }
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
  loadDashboard(); go('home');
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
    if (!token) return;
    const j = await api('/api/me');
    me = j.user;
    $('loginBtn').classList.add('hidden'); $('logoutBtn').classList.remove('hidden');
    $('whoBox').textContent = me.name + ' (' + roleLabel(me) + ')';
    if (me.role === 'super_admin') $('adminTab').classList.remove('hidden');
    loadDashboard();
  } catch (e) { /* লগইন ছাড়া হোম দেখা যাবে */ }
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

// ---------- হোম গ্যালারি (v1.9) — লগইন ছাড়াও সবাই দেখতে পারেন ----------
// ছবি ডাটাবেজে থাকে; ভিডিও শুধু ইউটিউব লিংক (Render free ডিস্ক ephemeral —
// আপলোড করা ভিডিও ফাইল রিস্টার্টে মুছে যাবে, তাই ফাইল আপলোড নেই)।
async function loadGallery() {
  const el = $('galleryGrid');
  if (!el) return;
  try {
    const j = await fetch('/api/gallery').then((r) => r.json());
    const items = j.items || [];
    if (!items.length) { el.innerHTML = '<p class="muted">এখনো কোনো ছবি/ভিডিও নেই।</p>'; return; }
    el.innerHTML = items.map((it) => {
      const cap = it.title ? `<div class="b">${esc(it.title)}</div>` : '';
      if (it.type === 'video' && it.video_id) {
        return `<div class="doc"><div class="banner-video" style="margin-bottom:0"><iframe src="https://www.youtube.com/embed/${esc(it.video_id)}" title="${esc(it.title || 'ভিডিও')}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>${cap}</div>`;
      }
      return `<div class="doc"><img src="${esc(it.photo_data || '')}" alt="${esc(it.title || 'ছবি')}">${cap}</div>`;
    }).join('');
  } catch (e) { el.innerHTML = '<p class="muted">গ্যালারি লোড হয়নি।</p>'; }
}
async function loadGalleryAdmin() {
  const el = $('galleryAdminList');
  if (!el) return;
  try {
    const j = await api('/api/gallery');
    const items = j.items || [];
    el.innerHTML = items.length ? items.map((it) => `<div class="flex" style="margin:6px 0"><span style="flex:1">${it.type === 'video' ? 'ভিডিও' : 'ছবি'} — ${esc(it.title || '(শিরোনাম নেই)')}</span><button class="btn sm danger" onclick="deleteGalleryItem(${it.id})">মুছুন</button></div>`).join('') : '<p class="muted">গ্যালারি খালি।</p>';
  } catch (e) { el.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function addGalleryPhoto() {
  const f = $('galPhotoFile').files[0];
  if (!f) return $('galPhotoMsg').innerHTML = '<div class="err">ছবি বাছাই করুন</div>';
  if (f.size > 1024 * 1024) return $('galPhotoMsg').innerHTML = '<div class="err">ছবি অনেক বড়। ১ MB-এর ছোট ছবি দিন।</div>';
  try {
    const data = await fileToDataURL(f);
    if (data.length > 1400000) throw new Error('ছবি অনেক বড়। ১ MB-এর ছোট ছবি দিন।');
    await api('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: $('galPhotoTitle').value.trim(), photo_data: data }) });
    $('galPhotoMsg').innerHTML = '<div class="okmsg">ছবি যোগ হয়েছে।</div>';
    $('galPhotoFile').value = ''; $('galPhotoTitle').value = '';
    loadGallery(); loadGalleryAdmin();
  } catch (e) { $('galPhotoMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function addGalleryVideo() {
  try {
    await api('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: $('galVideoTitle').value.trim(), video_url: $('galVideoUrl').value.trim() }) });
    $('galVideoMsg').innerHTML = '<div class="okmsg">ভিডিও যোগ হয়েছে।</div>';
    $('galVideoUrl').value = ''; $('galVideoTitle').value = '';
    loadGallery(); loadGalleryAdmin();
  } catch (e) { $('galVideoMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function deleteGalleryItem(id) {
  if (!confirm('এই ছবি/ভিডিও গ্যালারি থেকে মুছে ফেলবেন?')) return;
  try { await api('/api/admin/gallery/' + id, { method: 'DELETE' }); loadGallery(); loadGalleryAdmin(); }
  catch (e) { alert(e.message); }
}

// গত মাসের হিসাব — লগইন ছাড়াই সবাই দেখতে পারে (v1.2)
async function loadLastMonth() {
  try {
    const j = await fetch('/api/last-month').then((r) => r.json());
    $('lastMonthSummary').innerHTML = `<b>${esc(j.month_name)} ${j.year}</b> — মোট আয়: <b>${tk(j.income)}</b> &nbsp; মোট ব্যয়: <b>${tk(j.expense)}</b> &nbsp; বাকি: <b>${tk(j.balance)}</b>`;
  } catch (e) { $('lastMonthSummary').textContent = '—'; }
}

// ---------- Tabs ----------
function go(tab) {
  document.querySelectorAll('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  ['home', 'members', 'dues', 'ledger', 'docs', 'profile', 'admin'].forEach((t) => $('tab-' + t).classList.toggle('hidden', t !== tab));
  if (tab === 'members') loadMembers();
  if (tab === 'dues') loadDues();
  if (tab === 'ledger') loadLedger();
  if (tab === 'docs') loadDocs();
  if (tab === 'profile') loadProfile();
  if (tab === 'admin') loadAdmin();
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
    $('duesMonthNote').textContent = j.can_view_all ? '' : 'চলতি মাসের চাঁদার হিসাব (' + MONTHS[j.month - 1] + ' ' + j.year + ')';
    $('duesList').innerHTML = '<table><tr><th>সদস্য</th><th>মাসিক অংক</th><th>এই মাসে দিয়েছেন</th><th>সব মিলিয়ে মোট</th><th>অবস্থা</th><th></th></tr>' +
      j.payers.map((p) => `<tr><td><div class="flex">${p.photo ? `<img class="avatar sm" src="${esc(p.photo)}">` : ''}<span><b>${esc(p.name)}</b>${p.post ? `<br><span class="muted">${esc(p.post)}</span>` : ''}</span></div></td><td>${p.monthly_amount == null ? '<span class="muted">অংক বসানো হয়নি</span>' : tk(p.monthly_amount)}</td><td><b>${tk(p.month_total)}</b></td><td>${tk(p.total_given)}</td><td>${badge(p.status)}</td><td>${(isAdmin || isMod) ? p.payments.map((x) => `<div style="font-size:12px">${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''} ${isAdmin && x.status === 'যাচাই বাকি' ? `<button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button>` : ''} ${isAdmin ? `<button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button>` : ''}</div>`).join('') : ''}</td></tr>`).join('') + '</table>' +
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
async function editLedger(id) {
  const amount = prompt('নতুন টাকার অংক লিখুন:');
  if (!amount) return;
  try {
    const cur = await api(`/api/ledger?month=${$('ledMonth').value}&year=${$('ledYear').value}`);
    const row = cur.ledger.find((r) => r.id === id);
    if (!row) throw new Error('এন্ট্রি পাওয়া যায়নি। মাস বদলে আবার চেষ্টা করুন।');
    await api('/api/ledger/' + id, { method: 'PUT', body: JSON.stringify({ kind: row.kind, category: row.category, person_name: row.person_name, amount: Number(amount), entry_date: row.entry_date.slice(0, 10), note: row.note }) });
    loadLedger(); loadDashboard();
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

// ---------- Profile ----------
async function loadProfile() {
  if (!token) return $('profileBox').innerHTML = '<p class="muted">লগইন করুন।</p>';
  const isMod = me && me.is_moderator;
  $('profileBox').innerHTML = `<div class="flex">${me.photo ? `<img class="avatar" src="${esc(me.photo)}">` : ''}<div><b>${esc(me.name)}</b><br><span class="muted">${esc(me.category)}${me.post ? ' — ' + esc(me.post) : ''}</span><br><span>ভূমিকা: <b>${esc(roleLabel(me))}</b></span>${isMod ? '<br><span class="badge">মডারেটর (শুধু দেখতে পারেন)</span>' : ''}</div></div>
  ${isMod ? '<p class="muted">মডারেটর হিসেবে আপনি কিছু বদলাতে পারবেন না।</p>' : `<label>নাম</label><input id="pfName" value="${esc(me.name)}">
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
      j.members.map((m) => `<tr><td>${esc(m.name)}${m.post ? `<br><span class="muted">${esc(m.post)}</span>` : ''}</td><td>${esc(m.phone || '—')}</td><td>${m.monthly_payer ? 'হ্যাঁ' : 'না'}</td><td><input type="number" min="0" id="amt-${m.id}" value="${m.monthly_amount ?? ''}" placeholder="অংক" style="width:110px"></td><td><button class="btn sm" onclick="savePayer(${m.id},true)">যোগ করুন</button> <button class="btn sm danger" onclick="savePayer(${m.id},false)">চাঁদা থেকে বাদ</button> <button class="btn sm" onclick="editMember(${m.id})">প্রোফাইল ইডিট</button> <button class="btn sm danger" onclick="deleteMember(${m.id})">সদস্য মুছুন</button> <button class="btn sm ghost" onclick="resetPin(${m.id},'${esc(m.name)}')">পিন সেট</button> <button class="btn sm ${m.is_moderator ? 'danger' : ''}" onclick="toggleMod(${m.id},${!!m.is_moderator})">${m.is_moderator ? 'মডারেটর বাদ দিন' : 'মডারেটর করুন'}</button></td></tr>`).join('') + '</table>';
    $('mergeKeep').innerHTML = '<option value="">থাকবে যার নাম (বাছাই করুন)</option>' + j.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    $('mergeDup').innerHTML = '<option value="">মিশবে যার নাম (বাছাই করুন)</option>' + j.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    const s = await api('/api/settings');
    $('setPayNum').value = s.settings.payment_number || '';
    $('setPayNote').value = s.settings.payment_note || '';
    loadBannerAdmin();
    loadGalleryAdmin();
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
loadGallery();
loadLastMonth();
loadMe();
