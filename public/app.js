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

// ---------- Auth ----------
function showAuth() { $('authCard').classList.remove('hidden'); $('authCard').scrollIntoView({ behavior: 'smooth' }); }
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
    if (j.registered) { setSession(j.token, j.user); }
    else { window._regToken = j.reg_token; $('regBox').classList.remove('hidden'); $('authMsg').innerHTML = '<div class="okmsg">OTP ঠিক আছে। এখন নাম ও ছবি দিয়ে অ্যাকাউন্ট তৈরি করুন।</div>'; }
  } catch (e) { $('authMsg').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
}
function fileToDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function register() {
  try {
    let photo = null;
    const f = $('regPhoto').files[0];
    if (f) { photo = await fileToDataURL(f); if (photo.length > 400000) throw new Error('ছবি অনেক বড়। ছোট ছবি দিন।'); }
    const j = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ reg_token: window._regToken, name: $('regName').value.trim(), phone: $('regPhone').value.trim(), photo }) });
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
async function loadDashboard() {
  if (!token) return;
  try {
    const d = await api('/api/dashboard');
    $('stIncome').textContent = tk(d.total_income);
    $('stExpense').textContent = tk(d.total_expense);
    $('stBalance').textContent = tk(d.balance);
    $('stMonth').textContent = tk(d.month_income) + ' — ' + tk(d.month_expense);
    $('stDues').textContent = d.payers_paid + ' / ' + d.payers_total + ' জন';
    $('recentList').innerHTML = d.recent.length ? '<table><tr><th>তারিখ</th><th>খাত</th><th>নাম</th><th>টাকা</th></tr>' +
      d.recent.map((r) => `<tr><td>${esc(r.entry_date.slice(0, 10))}</td><td>${esc(r.category)}</td><td>${esc(r.person_name || '—')}</td><td style="color:${r.kind === 'income' ? '#0B5D2E' : '#b3261e'}">${r.kind === 'income' ? '+' : '−'} ${tk(r.amount)}</td></tr>`).join('') + '</table>'
      : '<p class="muted">এখনো কোনো এন্ট্রি নেই।</p>';
  } catch (e) { $('recentList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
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
    $('duesList').innerHTML = '<table><tr><th>সদস্য</th><th>মাসিক অংক</th><th>জমা</th><th>অবস্থা</th><th></th></tr>' +
      j.payers.map((p) => `<tr><td><div class="flex">${p.photo ? `<img class="avatar sm" src="${esc(p.photo)}">` : ''}<span><b>${esc(p.name)}</b>${p.post ? `<br><span class="muted">${esc(p.post)}</span>` : ''}</span></div></td><td>${p.monthly_amount == null ? '<span class="muted">অংক বসানো হয়নি</span>' : tk(p.monthly_amount)}</td><td>${tk(p.paid)}</td><td>${badge(p.status)}</td><td>${isAdmin ? p.payments.map((x) => `<div style="font-size:12px">${esc(x.method)} ${tk(x.amount)} ${x.trxid ? '(' + esc(x.trxid) + ')' : ''} ${x.status === 'যাচাই বাকি' ? `<button class="btn sm" onclick="confirmPay(${x.id})">পরিশোধ করুন</button>` : ''} <button class="btn sm danger" onclick="deletePay(${x.id})">মুছুন</button></div>`).join('') : ''}</td></tr>`).join('') + '</table>';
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

// ---------- Ledger ----------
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
    const url = all ? '/api/ledger' : `/api/ledger?month=${$('ledMonth').value}&year=${$('ledYear').value}`;
    const j = await api(url);
    let inc = 0, exp = 0;
    j.ledger.forEach((r) => { if (r.kind === 'income') inc += Number(r.amount); else exp += Number(r.amount); });
    $('ledgerTotals').innerHTML = `<b>আয়: ${tk(inc)}</b> &nbsp; <b>ব্যয়: ${tk(exp)}</b> &nbsp; <b>বাকি: ${tk(inc - exp)}</b>`;
    $('ledgerList').innerHTML = j.ledger.length ? '<table><tr><th>তারিখ</th><th>ধরন</th><th>খাত</th><th>নাম</th><th>টাকা</th><th></th></tr>' +
      j.ledger.map((r) => `<tr><td>${esc(r.entry_date.slice(0, 10))}</td><td>${r.kind === 'income' ? 'আয়' : 'ব্যয়'}</td><td>${esc(r.category)}</td><td>${esc(r.person_name || '—')}${r.note ? `<br><span class="muted">${esc(r.note)}</span>` : ''}</td><td>${tk(r.amount)}</td><td>${isAdmin ? `<button class="btn sm" onclick="editLedger(${r.id})">ইডিট</button> <button class="btn sm danger" onclick="deleteLedger(${r.id})">মুছুন</button>` : ''}</td></tr>`).join('') + '</table>'
      : '<p class="muted">এই মাসে কোনো এন্ট্রি নেই।</p>';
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
    const cur = await api('/api/ledger');
    const row = cur.ledger.find((r) => r.id === id);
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
  <div class="flex" style="margin-top:10px"><button class="btn" onclick="saveProfile()">সেভ করুন</button></div><div id="pfMsg"></div>`;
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
    $('payerAdminList').innerHTML = '<table><tr><th>নাম</th><th>মাসিক চাঁদা দেয়?</th><th>মাসিক অংক (৳)</th><th></th></tr>' +
      j.members.map((m) => `<tr><td>${esc(m.name)}</td><td>${m.monthly_payer ? 'হ্যাঁ' : 'না'}</td><td><input type="number" min="0" id="amt-${m.id}" value="${m.monthly_amount ?? ''}" placeholder="অংক" style="width:110px"></td><td><button class="btn sm" onclick="savePayer(${m.id},true)">যোগ করুন</button> <button class="btn sm danger" onclick="savePayer(${m.id},false)">বাদ দিন</button></td></tr>`).join('') + '</table>';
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

fillMonthYear();
loadMe();
