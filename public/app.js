// আল-ফালাহ অ্যাপ — ফ্রন্টএন্ড
const MONTHS = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
let token = localStorage.getItem('alfalah_token') || '';
let me = null, settings = {}, categories = [], members = [];
const $ = (id) => document.getElementById(id);
const tk = (n) => '৳' + Number(n || 0).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'কিছু একটা ভুল হয়েছে');
  return j;
}
function fillMonthYear() {
  const now = new Date();
  for (const id of ['duesMonth', 'ledMonth']) {
    const s = $(id); s.innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === now.getMonth() + 1 ? 'selected' : ''}>${m}</option>`).join('');
  }
  for (const id of ['duesYear', 'ledYear']) {
    const s = $(id); let h = '';
    for (let y = 2026; y <= now.getFullYear() + 1; y++) h += `<option ${y === now.getFullYear() ? 'selected' : ''}>${y}</option>`;
    s.innerHTML = h;
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const id of ['payDate', 'adminPayDate', 'ledDate', 'docDate']) { const el = $(id); if (el) el.value = today; }
}

// ---------- Auth (PIN: প্রথমবার OTP, তারপর শুধু PIN) ----------
function showAuth() { $('authCard').classList.remove('hidden'); $('authCard').scrollIntoView({ behavior: 'smooth' }); }
function showPinLogin() { $('pinBox').classList.remove('hidden'); $('otpBox').classList.add('hidden'); }
function showOtpLogin() { $('otpBox').classList.remove('hidden'); $('pinBox').classList.add('hidden'); }
async function loginPin() {
  const login_id = $('loginId').value.trim();
  const pin = $('pinInput').value.trim();
  if (!login_id || !/^\d{4}$/.test(pin)) return $('authMsg').innerHTML = '<div class="err">মোবাইল নম্বর/Gmail ও ৪ সংখ্যার পিন দিন</div>';
  try {
    const j = await api('/api/auth/login-pin', { method: 'POST', body: JSON.stringify({ login_id, pin }) });
    if (j.needs_pin) {
      $('authMsg').innerHTML = '<div class="err">' + esc(j.message || 'পিন সেট করা হয়নি। OTP দিয়ে পিন সেট করুন।') + '</div>';
      showOtpLogin();
      return;
    }
    setSession(j.token, j.user);
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function requestOtp() {
  const login_id = $('loginId').value.trim();
  if (!login_id) return $('authMsg').innerHTML = '<div class="err">মোবাইল নম্বর বা Gmail দিন</div>';
  try {
    const j = await api('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ login_id }) });
    $('otpBox').classList.remove('hidden');
    $('authMsg').innerHTML = '<div class="okmsg">' + esc(j.message || 'OTP পাঠানো হয়েছে') +
      (j.test_mode && j.otp ? `<br><b>টেস্ট মোড OTP: ${esc(j.otp)}</b>` : '') + '</div>';
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function verifyOtp() {
  try {
    const j = await api('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ login_id: $('loginId').value.trim(), otp: $('otpInput').value.trim() }) });
    if (j.registered && !j.needs_pin) { setSession(j.token, j.user); }
    else if (j.needs_pin) {
      window._regToken = j.reg_token;
      $('setPinBox').classList.remove('hidden');
      $('authMsg').innerHTML = '<div class="okmsg">OTP ঠিক আছে। এখন ৪ সংখ্যার পিন সেট করুন।</div>';
    }
    else { window._regToken = j.reg_token; $('regBox').classList.remove('hidden'); $('authMsg').innerHTML = '<div class="okmsg">OTP ঠিক আছে। এখন তথ্য দিন।</div>'; }
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function setPin() {
  const pin = $('setPinInput').value.trim();
  if (!/^\d{4}$/.test(pin)) return $('authMsg').innerHTML = '<div class="err">৪ সংখ্যার পিন দিন</div>';
  try {
    const j = await api('/api/auth/set-pin', { method: 'POST', body: JSON.stringify({ reg_token: window._regToken, pin }) });
    setSession(j.token, j.user);
    $('authMsg').innerHTML = '<div class="okmsg">পিন সেট হয়েছে। পরের বার শুধু পিন দিয়েই লগইন করবেন।</div>';
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
function fileToDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function register() {
  try {
    const pin = $('regPin').value.trim();
    if (!/^\d{4}$/.test(pin)) throw new Error('৪ সংখ্যার পিন দিন');
    let photo = null;
    const f = $('regPhoto').files[0];
    if (f) { photo = await fileToDataURL(f); if (photo.length > 400000) throw new Error('ছবি অনেক বড়। ছোট ছবি দিন।'); }
    const j = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ reg_token: window._regToken, name: $('regName').value.trim(), phone: $('regPhone').value.trim(), photo, pin }) });
    setSession(j.token, j.user);
    $('authMsg').innerHTML = '<div class="okmsg">অ্যাকাউন্ট তৈরি হয়েছে।' + (j.is_first_admin ? ' আপনি প্রথম ব্যবহারকারী, তাই আপনিই Super Admin।' : '') + '</div>';
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
function setSession(t, user) {
  token = t; localStorage.setItem('alfalah_token', t); me = user;
  $('authCard').classList.add('hidden');
  $('loginBtn').classList.add('hidden'); $('logoutBtn').classList.remove('hidden');
  $('whoBox').textContent = user.name + (user.role === 'super_admin' ? ' (Super Admin)' : user.role === 'committee' ? ' (কমিটি)' : ' (সদস্য)');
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
    $('otpTestNote').classList.toggle('hidden', !h.dev_otp);
    const s = await fetch('/api/settings').then((r) => r.json());
    settings = s.settings || {};
    $('payInfo').textContent = (settings.payment_note || '') + ' — নম্বর: ' + (settings.payment_number || '');
    $('payInfo2').textContent = 'পেমেন্ট নম্বর: ' + (settings.payment_number || '') + ' (' + (settings.payment_note || 'বিকাশ / নগদ / রকেট') + ')';
    if (!token) return;
    const j = await api('/api/me');
    me = j.user;
    $('loginBtn').classList.add('hidden'); $('logoutBtn').classList.remove('hidden');
    $('whoBox').textContent = me.name + (me.role === 'super_admin' ? ' (Super Admin)' : me.role === 'committee' ? ' (কমিটি)' : ' (সদস্য)');
    if (me.role === 'super_admin') $('adminTab').classList.remove('hidden');
    loadDashboard();
  } catch (e) { /* লগইন ছাড়া হোম দেখা যাবে */ }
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
    $('monthScopeNote').textContent = memberOnly ? 'সদস্য হিসেবে আপনি শুধু চলতি মাসের হিসাব দেখতে পারেন।' : '';
    $('recentIncomeList').innerHTML = recentTable(d.recent_income || [], 'income');
    $('recentExpenseList').innerHTML = recentTable(d.recent_expense || [], 'expense');
  } catch (e) { $('recentIncomeList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// ---------- Members ----------
async function loadMembers() {
  if (!token) return $('memberList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  try {
    const j = await api('/api/members'); members = j.members;
    const groups = {};
    members.forEach((m) => { (groups[m.category] = groups[m.category] || []).push(m); });
    $('memberList').innerHTML = Object.entries(groups).map(([cat, list]) => `<h4 style="margin:12px 0 6px">${esc(cat)} — ${list.length} জন</h4>` +
      '<table>' + list.map((m) => `<tr><td>${m.photo ? `<img class="avatar" src="${esc(m.photo)}">` : '<span class="avatar" style="display:inline-block"></span>'}</td><td><b>${esc(m.name)}</b>${m.post ? `<br><span class="muted">${esc(m.post)}</span>` : ''}</td><td>${m.monthly_payer ? '<span class="badge ok">মাসিক চাঁদা</span>' : ''}</td>${me && me.role === 'super_admin' && m.phone ? `<td>${esc(m.phone)}</td>` : ''}</tr>`).join('') + '</table>').join('');
  } catch (e) { $('memberList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}

// ---------- Dues ----------
function badge(s) {
  return s === 'পরিশোধ' ? '<span class="badge ok">পরিশোধ</span>' : s === 'আংশিক' ? '<span class="badge part">আংশিক</span>' : s === 'যাচাই বাকি' ? '<span class="badge pend">যাচাই বাকি</span>' : '<span class="badge due">বাকি</span>';
}
async function loadDues() {
  if (!token) return $('duesList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  const m = $('duesMonth').value, y = $('duesYear').value;
  try {
    const j = await api(`/api/dues?month=${m}&year=${y}`);
    const isAdmin = me && me.role === 'super_admin';
    // সাধারণ সদস্য: শুধু চলতি মাস — মাস বাছাইয়ের ঘর দেখানো হয় না
    $('duesMonthRow').classList.toggle('hidden', !j.can_view_all);
    $('duesMonthNote').textContent = j.can_view_all ? '' : 'চলতি মাসের চাঁদার হিসাব (' + MONTHS[j.month - 1] + ' ' + j.year + ')';
    $('duesList').innerHTML = '<table><tr><th>সদস্য</th><th>মাসিক অংক</th><th>এই মাসে দিয়েছেন</th><th>সব মিলিয়ে মোট</th><th>অবস্থা</th><th></th></tr>' +
      j.payers.map((p) => `<tr><td><div class="flex">${p.photo ? `<img class="avatar sm" src="${esc(p.photo)}">` : ''}<span><b>${esc(p.name)}</b>${p.post ? `<br><span class="muted">${esc(p.post)}</span>` : ''}</span></div></td><td>${p.monthly_amount == null ? '<span class="muted">অংক বসানো হয়নি</span>' : tk(p.monthly_amount)}</td><td><b>${tk(p.month_total)}</b></td><td>${tk(p.total_given)}</td><td>${badge(p.status)}</td><td>${isAdmin ? p.payments.map((x) => `<div style="font-size:12px">${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''} ${x.status === 'যাচাই বাকি' ? `<button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button>` : ''} <button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button></div>`).join('') : ''}</td></tr>`).join('') + '</table>' +
      (j.donors && j.donors.length ? '<h4 style="margin:14px 0 6px">অন্যান্য দাতা (এই মাসে)</h4><table>' + j.donors.map((d) => `<tr><td><b>${esc(d.name)}</b></td><td>${tk(d.total)}</td></tr>`).join('') + '</table>' : '');
    $('adminDuesCard').classList.toggle('hidden', !isAdmin);
    if (isAdmin) {
      const all = await api('/api/members');
      $('adminPayUser').innerHTML = all.members.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
      const pend = j.all_payments.filter((x) => x.status === 'যাচাই বাকি');
      $('pendingList').innerHTML = pend.length ? pend.map((x) => `<div class="flex" style="margin:6px 0"><span>${esc(x.member_name)} — ${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''}</span><button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button><button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button></div>`).join('') : '<p class="muted">যাচাই বাকি কোনো জমা নেই।</p>';
    }
  } catch (e) { $('duesList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function submitPay() {
  try {
    const j = await api('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: $('duesMonth').value, year: $('duesYear').value, amount: Number($('payAmount').value), method: $('payMethod').value, trxid: $('payTrx').value.trim(), entry_date: $('payDate').value }) });
    $('payMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
    loadDues(); loadDashboard();
  } catch (e) { $('payMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function adminRecordPay() {
  try {
    const j = await api('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: Number($('adminPayUser').value), month: $('duesMonth').value, year: $('duesYear').value, amount: Number($('adminPayAmount').value), method: $('adminPayMethod').value, trxid: $('adminPayTrx').value.trim(), entry_date: $('adminPayDate').value }) });
    $('adminPayMsg').innerHTML = '<div class="okmsg">' + esc(j.message) + '</div>';
    loadDues(); loadDashboard();
  } catch (e) { $('adminPayMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function confirmPay(id) { try { await api('/api/dues/' + id + '/confirm', { method: 'POST' }); loadDues(); loadDashboard(); } catch (e) { alert(e.message); } }
async function deletePay(id) { if (!confirm('এই জমা মুছে ফেলবেন?')) return; try { await api('/api/dues/' + id, { method: 'DELETE' }); loadDues(); } catch (e) { alert(e.message); } }

// ---------- Ledger (আয় ও ব্যয় আলাদা ট্যাব) ----------
let ledTab = 'income';
function setLedTab(kind) {
  ledTab = kind;
  $('ledTabIncome').classList.toggle('on', kind === 'income');
  $('ledTabExpense').classList.toggle('on', kind === 'expense');
  loadLedger();
}
async function loadCats() {
  try { const j = await api('/api/categories'); categories = j.categories; } catch (e) { categories = []; }
  $('ledCat').innerHTML = categories.map((c) => `<option value="${esc(c.name)}">${esc(c.name)} (${c.kind === 'income' ? 'আয়' : 'ব্যয়'})</option>`).join('');
}
async function loadLedger(all = false) {
  if (!token) return $('ledgerList').innerHTML = '<p class="muted">দেখতে লগইন করুন।</p>';
  await loadCats();
  const isAdmin = me && me.role === 'super_admin';
  $('ledgerFormCard').classList.toggle('hidden', !isAdmin);
  try {
    const url = all ? '/api/ledger?all=1' : `/api/ledger?month=${$('ledMonth').value}&year=${$('ledYear').value}`;
    const j = await api(url);
    // সাধারণ সদস্য: শুধু চলতি মাস — মাস বাছাই ও "সব মাস" দেখানো হয় না
    $('ledMonthRow').classList.toggle('hidden', !j.can_view_all);
    $('ledAllBtn').classList.toggle('hidden', !j.can_view_all);
    $('ledMonthNote').textContent = j.can_view_all ? '' : 'চলতি মাসের হিসাব (' + MONTHS[j.month - 1] + ' ' + j.year + ')';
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
  $('profileBox').innerHTML = `<div class="flex">${me.photo ? `<img class="avatar" src="${esc(me.photo)}">` : ''}<div><b>${esc(me.name)}</b><br><span class="muted">${esc(me.category)}${me.post ? ' — ' + esc(me.post) : ''}</span></div></div>
  <label>নাম</label><input id="pfName" value="${esc(me.name)}">
  <label>ফোন নম্বর</label><input id="pfPhone" value="${esc(me.phone || '')}">
  <label>প্রোফাইল ছবি বদলান</label><input id="pfPhoto" type="file" accept="image/*">
  <div class="flex" style="margin-top:10px"><button class="btn" onclick="saveProfile()">সেভ করুন</button></div><div id="pfMsg"></div>
  <h4 style="margin-top:16px">পিন বদলান</h4>
  <label>পুরনো পিন</label><input id="oldPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
  <label>নতুন পিন (৪ সংখ্যা)</label><input id="newPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">
  <div class="flex" style="margin-top:10px"><button class="btn" onclick="changePin()">পিন বদলান</button></div><div id="pinMsg"></div>`;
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
async function loadAdmin() {
  if (!me || me.role !== 'super_admin') return;
  await loadCats();
  $('catList').innerHTML = categories.map((c) => `<div class="flex" style="margin:6px 0"><span style="flex:1">${esc(c.name)} (${c.kind === 'income' ? 'আয়' : 'ব্যয়'})</span><button class="btn sm" onclick="renameCategory(${c.id},'${esc(c.name)}')">নাম বদলান</button><button class="btn sm danger" onclick="deleteCategory(${c.id})">মুছুন</button></div>`).join('');
  try {
    const j = await api('/api/members');
    $('payerAdminList').innerHTML = '<table><tr><th>নাম</th><th>ফোন</th><th>মাসিক চাঁদা দেয়?</th><th>মাসিক অংক (৳)</th><th></th></tr>' +
      j.members.map((m) => `<tr><td>${esc(m.name)}${m.post ? `<br><span class="muted">${esc(m.post)}</span>` : ''}</td><td>${esc(m.phone || '—')}</td><td>${m.monthly_payer ? 'হ্যাঁ' : 'না'}</td><td><input type="number" min="0" id="amt-${m.id}" value="${m.monthly_amount ?? ''}" placeholder="অংক" style="width:110px"></td><td><button class="btn sm" onclick="savePayer(${m.id},true)">যোগ করুন</button> <button class="btn sm danger" onclick="savePayer(${m.id},false)">বাদ দিন</button> <button class="btn sm ghost" onclick="resetPin(${m.id},'${esc(m.name)}')">পিন রিসেট</button></td></tr>`).join('') + '</table>';
    const s = await api('/api/settings');
    $('setPayNum').value = s.settings.payment_number || '';
    $('setPayNote').value = s.settings.payment_note || '';
  } catch (e) { $('payerAdminList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
async function addCategory() {
  try { await api('/api/categories', { method: 'POST', body: JSON.stringify({ name: $('catName').value.trim(), kind: $('catKind').value }) }); $('catName').value = ''; loadAdmin(); loadCats(); }
  catch (e) { alert(e.message); }
}
async function renameCategory(id, old) {
  const name = prompt('খাতের নতুন নাম:', old);
  if (!name) return;
  try { await api('/api/categories/' + id, { method: 'PUT', body: JSON.stringify({ name, kind: 'expense' }) }); loadAdmin(); } catch (e) { alert(e.message); }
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
  if (!confirm(name + '-এর পিন রিসেট করবেন? তিনি OTP দিয়ে নতুন পিন সেট করবেন।')) return;
  try { const j = await api('/api/admin/reset-pin/' + id, { method: 'POST' }); alert(j.message); }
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
loadMe();
