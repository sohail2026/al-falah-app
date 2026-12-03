// v1.10 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v110.js
// মালিকের v1.9 তালিকার বাকি সব (২০২৬-১২-০৩) এক রাউন্ডে:
//  1. চাঁদা ইডিট — dues জমা + লেজারের আয়, দুটোই (নভেম্বরে চাঁদা শুধু লেজারেই আছে)
//  2. প্যাডে ডাউনলোড — চাঁদা / আয় / ব্যয় আলাদা, তারিখ বদলানো যায় (প্রিন্ট ভিউ)
//  3. আইপিএস তহবিল — আলাদা টেবিল, মোট আয়/ব্যয়ে যোগ হয় না
//  4. লগইন গেট — /api/last-month-এ এখন লগইন লাগে, লগইন ছাড়া হিসাব দেখা যায় না
//  5. মডারেটর প্রোফাইলের "কিছু বদলাতে পারবেন না" লেখা বাদ (নিয়ম একই থাকে)
//  6. গ্যালারি ভিডিও — সরাসরি আপলোড (১০ মিনিট পর্যন্ত, ২০০ MB) + ইউটিউব লিংক,
//     ছবি ও ভিডিও এক ফর্মে (৩০ সেকেন্ডের সীমা নেই)
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');
const path = require('path');

const PORT = 3466;
const BASE = `http://127.0.0.1:${PORT}`;
let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; results.push(`  ✓ ${name}`); }
  else { fail++; results.push(`  ✗ ${name} ${extra}`); }
}
async function req(path, opts = {}, token) {
  const r = await fetch(BASE + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) },
  });
  const text = await r.text();
  let j = {};
  try { j = JSON.parse(text); } catch (e) { j = { _raw: text }; }
  return { status: r.status, j, text };
}
async function reqMulti(path, formData, token) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: formData });
  const text = await r.text();
  let j = {};
  try { j = JSON.parse(text); } catch (e) { j = { _raw: text }; }
  return { status: r.status, j, text };
}
async function registerUser(loginId, name, phone, pin) {
  const r = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id: loginId, name, phone, pin }) });
  if (!r.j.token) throw new Error('রেজিস্টার হয়নি: ' + JSON.stringify(r.j));
  return r.j;
}

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin + সাধারণ সদস্য + মডারেটর
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const normal = await registerUser('01710000110', 'ভি১১০ সদস্য', '01710000110', '1111');
  const normalTok = normal.token;
  const normalId = normal.user.id;
  const mod = await registerUser('01710000111', 'ভি১১০ মডারেটর', '01710000111', '2222');
  const modId = mod.user.id;
  const mkMod = await req(`/api/admin/moderators/${modId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // সিড থেকে শাফায়েতের id (নভেম্বরের সিড জমা 'Safaeat Alam' নামে আছে)
  const members = await req('/api/members', {}, adminTok);
  const shaf = (members.j.members || []).find((m) => m.name === 'শাফায়েত আলম');
  check('সিডে শাফায়েত আলম আছেন', !!shaf, JSON.stringify((members.j.members || []).slice(0, 3)));
  const shafId = shaf && shaf.id;

  // ============ 2. লগইন গেট — GET /api/last-month ============
  const lmNoTok = await req('/api/last-month');
  check('গত মাসের হিসাব টোকেন ছাড়া দেখা যায় না (৪০১)', lmNoTok.status === 401, 'got ' + lmNoTok.status);
  const lmMember = await req('/api/last-month', {}, normalTok);
  check('লগইন করা সদস্য গত মাসের হিসাব দেখতে পারেন', lmMember.status === 200 && lmMember.j.income === 3300 && lmMember.j.expense === 3550, JSON.stringify(lmMember.j));
  const lmAdmin = await req('/api/last-month', {}, adminTok);
  check('Super Admin গত মাসের হিসাব দেখতে পারেন', lmAdmin.status === 200 && lmAdmin.j.month === 11 && lmAdmin.j.year === 2026, JSON.stringify(lmAdmin.j));

  // ============ 3. GET /api/dues — ledger_entries (নভেম্বর) ============
  const novBefore = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov = (novBefore.j.payers || []).find((p) => p.user_id === shafId);
  check('নভেম্বরে শাফায়েতের সিড লেজার জমা ledger_entries-এ আসে', !!shafNov && (shafNov.ledger_entries || []).some((r) => r.person_name === 'Safaeat Alam' && Number(r.amount) === 500), JSON.stringify(shafNov && shafNov.ledger_entries));
  check('নভেম্বরে শাফায়েতের dues সারি নেই (সব লেজারেই)', !!shafNov && (shafNov.payments || []).length === 0, JSON.stringify(shafNov && shafNov.payments));
  check('নভেম্বরে শাফায়েতের মোট ৫০০ (সিড লেজার)', !!shafNov && Number(shafNov.month_total) === 500, JSON.stringify(shafNov && shafNov.month_total));
  // DONOR_MAP নামে + হুবহু বাংলা নামে নতুন লেজার জমা
  const ledA = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'Safaeat Alam', amount: 150, entry_date: '2026-11-20', note: 'v110' }) }, adminTok);
  check('নভেম্বরে DONOR_MAP নামে লেজার জমা দেওয়া যায়', ledA.status === 200 && ledA.j.entry && ledA.j.entry.id, JSON.stringify(ledA.j));
  const ledB = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'শাফায়েত আলম', amount: 100, entry_date: '2026-11-21', note: 'v110' }) }, adminTok);
  check('নভেম্বরে হুবহু বাংলা নামে লেজার জমা দেওয়া যায়', ledB.status === 200 && ledB.j.entry && ledB.j.entry.id, JSON.stringify(ledB.j));
  const novAfter = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov2 = (novAfter.j.payers || []).find((p) => p.user_id === shafId);
  check('নতুন দুই লেজার জমাই ledger_entries-এ আসে', !!shafNov2 && (shafNov2.ledger_entries || []).length === 3, JSON.stringify(shafNov2 && shafNov2.ledger_entries));
  check('নভেম্বরে শাফায়েতের মোট এখন ৭৫০ (৫০০+১৫০+১০০)', !!shafNov2 && Number(shafNov2.month_total) === 750, JSON.stringify(shafNov2 && shafNov2.month_total));
  const anyChaul = (novAfter.j.payers || []).some((p) => (p.ledger_entries || []).some((r) => r.person_name === 'চাউল কালেকশন'));
  check('চাউল কালেকশন কারো ledger_entries-এ ঢোকে না (ব্যক্তি নয়)', anyChaul === false, '');

  // ============ 4. PUT /api/dues/:id — মাস বদল + TrxID যাচাই ============
  const payDec = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: shafId, month: 12, year: 2026, amount: 500, method: 'বিকাশ', trxid: 'V110A', entry_date: '2026-12-03' }) }, adminTok);
  check('ডিসেম্বরে শাফায়েতের চাঁদার জমা হয় (এডমিন)', payDec.status === 200 && payDec.j.payment && payDec.j.payment.id, JSON.stringify(payDec.j));
  const payId = payDec.j.payment && payDec.j.payment.id;
  const putNoTrx = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 500, method: 'বিকাশ', trxid: '', status: 'পরিশোধ', entry_date: '2026-12-03' }) }, adminTok);
  check('বিকাশে TrxID ছাড়া চাঁদা ইডিট হয় না (৪০০)', putNoTrx.status === 400 && String(putNoTrx.j.error || '').includes('TrxID দিন'), 'got ' + putNoTrx.status + ' ' + JSON.stringify(putNoTrx.j));
  const putBadMonth = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 500, method: 'বিকাশ', trxid: 'V110A', status: 'পরিশোধ', entry_date: '2026-12-03', month: 13, year: 2026 }) }, adminTok);
  check('ভুল মাস (১৩) দিলে ইডিট হয় না (৪০০)', putBadMonth.status === 400, 'got ' + putBadMonth.status);
  const putBadYear = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 500, method: 'বিকাশ', trxid: 'V110A', status: 'পরিশোধ', entry_date: '2026-12-03', month: 11, year: 2025 }) }, adminTok);
  check('২০২৬-এর আগের সাল দিলে ইডিট হয় না (৪০০)', putBadYear.status === 400, 'got ' + putBadYear.status);
  const putZero = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 0, method: 'বিকাশ', trxid: 'V110A', status: 'পরিশোধ', entry_date: '2026-12-03' }) }, adminTok);
  check('০ টাকায় ইডিট হয় না (৪০০)', putZero.status === 400, 'got ' + putZero.status);
  const putMember = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 500, method: 'বিকাশ', trxid: 'V110A', status: 'পরিশোধ', entry_date: '2026-12-03' }) }, normalTok);
  check('সাধারণ সদস্য চাঁদা ইডিট করতে পারে না (৪০৩)', putMember.status === 403, 'got ' + putMember.status);
  const putMove = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 600, method: 'বিকাশ', trxid: 'V110B', status: 'পরিশোধ', entry_date: '2026-12-03', month: 11, year: 2026 }) }, adminTok);
  check('চাঁদা ইডিট হয় — অংক ৬০০, TrxID V110B, মাস নভেম্বর', putMove.status === 200 && putMove.j.payment && Number(putMove.j.payment.amount) === 600 && putMove.j.payment.month === 11 && putMove.j.payment.trxid === 'V110B', JSON.stringify(putMove.j));
  const decAfter = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec = (decAfter.j.payers || []).find((p) => p.user_id === shafId);
  check('মাস বদলের পর ডিসেম্বরে ওই জমা আর নেই', !!shafDec && !(shafDec.payments || []).some((x) => x.id === payId), JSON.stringify(shafDec && shafDec.payments));
  const novMoved = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov3 = (novMoved.j.payers || []).find((p) => p.user_id === shafId);
  check('মাস বদলের পর নভেম্বরে ওই জমা আসে', !!shafNov3 && (shafNov3.payments || []).some((x) => x.id === payId && Number(x.amount) === 600), JSON.stringify(shafNov3 && shafNov3.payments));
  // লেজার এন্ট্রি ইডিট (PUT /api/ledger/:id) — চাঁদার ইডিট প্যানেল এটাই ব্যবহার করে
  const ledEdit = await req(`/api/ledger/${ledA.j.entry.id}`, { method: 'PUT', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'Safaeat Alam', amount: 175, entry_date: '2026-11-20', note: 'v110' }) }, adminTok);
  check('লেজারের আয় ইডিট হয় (১৫০ → ১৭৫)', ledEdit.status === 200 && ledEdit.j.entry && Number(ledEdit.j.entry.amount) === 175, JSON.stringify(ledEdit.j));
  const novFinal = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov4 = (novFinal.j.payers || []).find((p) => p.user_id === shafId);
  check('লেজার ইডিটের পর নভেম্বরের মোট ১৩৭৫ (৬০০+৫০০+১৭৫+১০০)', !!shafNov4 && Number(shafNov4.month_total) === 1375, JSON.stringify(shafNov4 && shafNov4.month_total));

  // ============ 5. মাসিক অংক বদল (PUT /api/admin/payers/:id) ============
  const payerMember = await req(`/api/admin/payers/${shafId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 999 }) }, normalTok);
  check('সাধারণ সদস্য মাসিক অংক বদলাতে পারে না (৪০৩)', payerMember.status === 403, 'got ' + payerMember.status);
  const payerUpd = await req(`/api/admin/payers/${shafId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 600 }) }, adminTok);
  check('এডমিন মাসিক অংক বদলাতে পারেন (৫০০ → ৬০০)', payerUpd.status === 200 && payerUpd.j.user && Number(payerUpd.j.user.monthly_amount) === 600, JSON.stringify(payerUpd.j));
  const duesDec2 = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec2 = (duesDec2.j.payers || []).find((p) => p.user_id === shafId);
  check('চাঁদার পাতায় নতুন মাসিক অংক দেখায়', !!shafDec2 && Number(shafDec2.monthly_amount) === 600, JSON.stringify(shafDec2 && shafDec2.monthly_amount));

  // ============ 6. আইপিএস তহবিল ============
  const ipsNoTok = await req('/api/ips-fund?month=11&year=2026');
  check('আইপিএস তহবিল টোকেন ছাড়া দেখা যায় না (৪০১)', ipsNoTok.status === 401, 'got ' + ipsNoTok.status);
  const ipsMemberAny = await req('/api/ips-fund?month=8&year=2026', {}, normalTok);
  check('সাধারণ সদস্য যেকোনো মাসের আইপিএস তহবিল দেখতে পারেন', ipsMemberAny.status === 200 && Array.isArray(ipsMemberAny.j.entries), JSON.stringify(ipsMemberAny.j));
  const ipsPostMember = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 500, month: 11, year: 2026, entry_date: '2026-11-20', note: 'v110' }) }, normalTok);
  check('সাধারণ সদস্য আইপিএস জমা লিখতে পারে না (৪০৩)', ipsPostMember.status === 403, 'got ' + ipsPostMember.status);
  const ipsPostMod = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 500, month: 11, year: 2026, entry_date: '2026-11-20', note: 'v110' }) }, modTok);
  check('মডারেটর আইপিএস জমা লিখতে পারে না (৪০৩)', ipsPostMod.status === 403, 'got ' + ipsPostMod.status);
  const ipsBadAmt = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 0, month: 11, year: 2026, entry_date: '2026-11-20' }) }, adminTok);
  check('০ টাকায় আইপিএস জমা হয় না (৪০০)', ipsBadAmt.status === 400, 'got ' + ipsBadAmt.status);
  const ipsBadDate = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 500, month: 11, year: 2026, entry_date: '2026-05-01' }) }, adminTok);
  check('০৩.০৬.২০২৬-এর আগের তারিখে আইপিএস জমা হয় না (৪০০)', ipsBadDate.status === 400, 'got ' + ipsBadDate.status);
  const ipsBadMonth = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 500, month: 13, year: 2026, entry_date: '2026-11-20' }) }, adminTok);
  check('ভুল মাসে আইপিএস জমা হয় না (৪০০)', ipsBadMonth.status === 400, 'got ' + ipsBadMonth.status);
  // মোট থেকে আলাদা — জমার আগে/পরে ড্যাশবোর্ড ও গত মাসের হিসাব একই থাকে
  const dashBefore = await req('/api/dashboard', {}, adminTok);
  const lmBefore = await req('/api/last-month', {}, adminTok);
  const ipsPost = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 500, month: 11, year: 2026, entry_date: '2026-11-20', note: 'আইপিএসের জন্য' }) }, adminTok);
  check('এডমিন আইপিএস জমা লিখতে পারেন', ipsPost.status === 200 && ipsPost.j.entry && ipsPost.j.entry.id, JSON.stringify(ipsPost.j));
  const ipsId = ipsPost.j.entry && ipsPost.j.entry.id;
  const dashAfter = await req('/api/dashboard', {}, adminTok);
  const lmAfter = await req('/api/last-month', {}, adminTok);
  check('আইপিএস জমা মোট আয়ে যোগ হয় না', dashBefore.status === 200 && dashAfter.status === 200 && Number(dashBefore.j.total_income) === Number(dashAfter.j.total_income), JSON.stringify({ before: dashBefore.j.total_income, after: dashAfter.j.total_income }));
  check('আইপিএস জমা গত মাসের হিসাবে যোগ হয় না', lmBefore.status === 200 && lmAfter.status === 200 && Number(lmBefore.j.income) === Number(lmAfter.j.income), JSON.stringify({ before: lmBefore.j.income, after: lmAfter.j.income }));
  const ipsGet = await req('/api/ips-fund?month=11&year=2026', {}, normalTok);
  check('আইপিএস তহবিলে জমা দেখায় (মাসের মোট ৫০০)', ipsGet.status === 200 && (ipsGet.j.entries || []).some((r) => r.id === ipsId) && Number(ipsGet.j.month_total) === 500 && Number(ipsGet.j.all_total) === 500, JSON.stringify(ipsGet.j));
  const ipsPutMember = await req(`/api/admin/ips-fund/${ipsId}`, { method: 'PUT', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 700, month: 11, year: 2026, entry_date: '2026-11-20', note: '' }) }, normalTok);
  check('সাধারণ সদস্য আইপিএস জমা ইডিট করতে পারে না (৪০৩)', ipsPutMember.status === 403, 'got ' + ipsPutMember.status);
  const ipsPut = await req(`/api/admin/ips-fund/${ipsId}`, { method: 'PUT', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 600, month: 11, year: 2026, entry_date: '2026-11-20', note: 'আইপিএসের জন্য' }) }, adminTok);
  check('এডমিন আইপিএস জমা ইডিট করতে পারেন (৫০০ → ৬০০)', ipsPut.status === 200 && ipsPut.j.entry && Number(ipsPut.j.entry.amount) === 600, JSON.stringify(ipsPut.j));
  const ipsGet2 = await req('/api/ips-fund?month=11&year=2026', {}, adminTok);
  check('ইডিটের পর মাসের মোট ৬০০', ipsGet2.status === 200 && Number(ipsGet2.j.month_total) === 600 && Number(ipsGet2.j.all_total) === 600, JSON.stringify(ipsGet2.j));
  const ipsDelMember = await req(`/api/admin/ips-fund/${ipsId}`, { method: 'DELETE' }, normalTok);
  check('সাধারণ সদস্য আইপিএস জমা মুছতে পারে না (৪০৩)', ipsDelMember.status === 403, 'got ' + ipsDelMember.status);
  const ipsDel = await req(`/api/admin/ips-fund/${ipsId}`, { method: 'DELETE' }, adminTok);
  check('এডমিন আইপিএস জমা মুছতে পারেন', ipsDel.status === 200 && ipsDel.j.ok === true, JSON.stringify(ipsDel.j));
  const ipsGet3 = await req('/api/ips-fund?month=11&year=2026', {}, adminTok);
  check('মোছার পর আইপিএস তহবিল খালি', ipsGet3.status === 200 && (ipsGet3.j.entries || []).length === 0 && Number(ipsGet3.j.month_total) === 0, JSON.stringify(ipsGet3.j));

  // ============ 7. মডারেটর প্রোফাইল — লেখা বাদ, নিয়ম একই ============
  const modPutMe = await req('/api/me', { method: 'PUT', body: JSON.stringify({ name: 'ভি১১০ মডারেটর', phone: '01710000111' }) }, modTok);
  check('মডারেটর নিজের প্রোফাইল বদলাতে পারে না (৪০৩)', modPutMe.status === 403, 'got ' + modPutMe.status);

  // ============ 8. গ্যালারি ভিডিও সরাসরি আপলোড ============
  const upNoTok = await reqMulti('/api/admin/gallery/upload-video', (() => { const f = new FormData(); f.append('video', new File([Buffer.from('fake')], 't.mp4', { type: 'video/mp4' })); return f; })());
  check('টোকেন ছাড়া ভিডিও আপলোড হয় না (৪০১)', upNoTok.status === 401, 'got ' + upNoTok.status);
  const upMember = await reqMulti('/api/admin/gallery/upload-video', (() => { const f = new FormData(); f.append('video', new File([Buffer.from('fake')], 't.mp4', { type: 'video/mp4' })); return f; })(), normalTok);
  check('সাধারণ সদস্য ভিডিও আপলোড করতে পারে না (৪০৩)', upMember.status === 403, 'got ' + upMember.status);
  const upNoFile = await reqMulti('/api/admin/gallery/upload-video', new FormData(), adminTok);
  check('ফাইল না দিলে আপলোড হয় না (৪০০)', upNoFile.status === 400, 'got ' + upNoFile.status);
  const upNotVideo = await reqMulti('/api/admin/gallery/upload-video', (() => { const f = new FormData(); f.append('video', new File([Buffer.from('hello')], 'notes.txt', { type: 'text/plain' })); return f; })(), adminTok);
  check('ভিডিও নয় এমন ফাইল আপলোড হয় না (৪০০)', upNotVideo.status === 400, 'got ' + upNotVideo.status);
  const vidBuf = Buffer.from('fake-video-bytes-1234567890');
  const upOk = await reqMulti('/api/admin/gallery/upload-video', (() => { const f = new FormData(); f.append('video', new File([vidBuf], 'mohafil.mp4', { type: 'video/mp4' })); f.append('title', 'মাহফিলের ভিডিও'); return f; })(), adminTok);
  check('ভিডিও আপলোড হয় (/uploads/ URL, video_id খালি)', upOk.status === 200 && upOk.j.item && String(upOk.j.item.video_url || '').startsWith('/uploads/videos/') && upOk.j.item.video_id === null && upOk.j.item.title === 'মাহফিলের ভিডিও', JSON.stringify(upOk.j));
  const vidUrl = upOk.j.item && upOk.j.item.video_url;
  const vidId = upOk.j.item && upOk.j.item.id;
  check('আপলোড করা ভিডিও ফাইল ডিস্কে আছে', !!vidUrl && fs.existsSync(path.join(__dirname, 'public', vidUrl)), vidUrl || '');
  const galAfterUp = await req('/api/gallery');
  check('আপলোড করা ভিডিও গ্যালারিতে দেখায়', (galAfterUp.j.items || []).some((x) => x.id === vidId && String(x.video_url || '').startsWith('/uploads/videos/')), JSON.stringify(galAfterUp.j.items));
  // ইউটিউব লিংকের পথও আগের মতো কাজ করে
  const ytPost = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'ইউটিউব ভিডিও', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, adminTok);
  check('ইউটিউব লিংকের ভিডিও এখনো যোগ হয়', ytPost.status === 200 && ytPost.j.item && ytPost.j.item.video_id === 'dQw4w9WgXcQ', JSON.stringify(ytPost.j));
  const ytId = ytPost.j.item && ytPost.j.item.id;
  const delVid = await req(`/api/admin/gallery/${vidId}`, { method: 'DELETE' }, adminTok);
  check('আপলোড করা ভিডিও মুছে ফেলা যায়', delVid.status === 200 && delVid.j.ok === true, JSON.stringify(delVid.j));
  check('মোছার পর ভিডিও ফাইল ডিস্ক থেকেও যায়', !!vidUrl && !fs.existsSync(path.join(__dirname, 'public', vidUrl)), vidUrl || '');
  const galAfterDel = await req('/api/gallery');
  check('মোছার পর গ্যালারিতে আপলোড ভিডিও আর নেই, ইউটিউব ভিডিও আছে', (galAfterDel.j.items || []).some((x) => x.id === ytId) && !(galAfterDel.j.items || []).some((x) => x.id === vidId), JSON.stringify(galAfterDel.j.items));
  await req(`/api/admin/gallery/${ytId}`, { method: 'DELETE' }, adminTok);

  // ============ 9. ক্লায়েন্ট ও সোর্স চেক ============
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  const htmlSrc = fs.readFileSync('./public/index.html', 'utf8');
  const appjsSrc = fs.readFileSync('./public/app.js', 'utf8');
  const cssSrc = fs.readFileSync('./public/style.css', 'utf8');
  check('সার্ভারে ips_fund টেবিল ও এন্ডপয়েন্ট আছে', srvSrc.includes('CREATE TABLE IF NOT EXISTS ips_fund') && srvSrc.includes("'/api/ips-fund'") && srvSrc.includes("'/api/admin/ips-fund'") && srvSrc.includes("'/api/admin/ips-fund/:id'"), '');
  check('সার্ভারে গ্যালারি ভিডিও আপলোড এন্ডপয়েন্ট আছে', srvSrc.includes("'/api/admin/gallery/upload-video'") && srvSrc.includes('uploadVideo'), '');
  check('সার্ভারে /api/last-month-এ auth আছে', srvSrc.includes("app.get('/api/last-month', needDb, auth,"), '');
  check('সার্ভারে GET /api/dues-এ ledger_entries আছে', srvSrc.includes('ledger_entries') && srvSrc.includes('ledByUser'), '');
  check('প্যাডের ফাইল public/-এ আছে', fs.existsSync('./public/watermark-logo.png') && fs.existsSync('./public/pattern.svg'), '');
  check('হোমে আইপিএস তহবিল ট্যাব আছে', htmlSrc.includes('data-tab="ips"') && htmlSrc.includes('id="tab-ips"') && htmlSrc.includes('আইপিএস তহবিল'), '');
  check('চাঁদার পাতায় ডাউনলোড বোতাম + তারিখ আছে', htmlSrc.includes('চাঁদার হিসাব ডাউনলোড') && htmlSrc.includes('id="duesDlDate"') && htmlSrc.includes('id="duesEditCard"'), '');
  check('আয়-ব্যয়ের পাতায় দুই ডাউনলোড বোতাম + তারিখ আছে', htmlSrc.includes('আয়ের হিসাব ডাউনলোড') && htmlSrc.includes('ব্যয়ের হিসাব ডাউনলোড') && htmlSrc.includes('id="ledDlDate"'), '');
  check('লগইন গেটের এলিমেন্ট আছে (statsRow, loginPromptCard, payCard)', htmlSrc.includes('id="statsRow"') && htmlSrc.includes('id="loginPromptCard"') && htmlSrc.includes('id="lastMonthCard"') && htmlSrc.includes('id="recentIncomeCard"') && htmlSrc.includes('id="recentExpenseCard"') && htmlSrc.includes('id="payInfoCard"'), '');
  check('গ্যালারি ফর্ম একটাই (ছবি+ভিডিও এক ফর্ম)', htmlSrc.includes('id="galFile"') && htmlSrc.includes('id="galYoutubeUrl"') && htmlSrc.includes('addGalleryItem') && htmlSrc.includes('গ্যালারিতে যোগ করুন') && !htmlSrc.includes('galPhotoFile') && !htmlSrc.includes('galVideoUrl'), '');
  check('ক্লায়েন্টে চাঁদা ইডিট ফাংশন আছে', appjsSrc.includes('function openDuesEdit') && appjsSrc.includes('function saveDuesEntry') && appjsSrc.includes('function saveDuesAmount') && appjsSrc.includes('function editDuesLedgerEntry') && appjsSrc.includes('function updateLedgerEntry'), '');
  check('ক্লায়েন্টে প্যাড ডাউনলোড ফাংশন আছে', appjsSrc.includes('function downloadDues') && appjsSrc.includes('function downloadLedger') && appjsSrc.includes('function openPad') && appjsSrc.includes('function padHTML') && appjsSrc.includes('watermark-logo.png') && appjsSrc.includes('pattern.svg') && appjsSrc.includes('PDF ডাউনলোড / প্রিন্ট'), '');
  check('ক্লায়েন্টে আইপিএস ফাংশন আছে', appjsSrc.includes('function loadIps') && appjsSrc.includes('function saveIps') && appjsSrc.includes('function editIps') && appjsSrc.includes('function deleteIps'), '');
  check('ক্লায়েন্টে লগইন গেট ফাংশন আছে', appjsSrc.includes('function applyGate') && appjsSrc.includes("applyGate(false)") && appjsSrc.includes("applyGate(true)"), '');
  check('ক্লায়েন্টে ভিডিও আপলোড + ১০ মিনিট যাচাই আছে', appjsSrc.includes('function addGalleryItem') && appjsSrc.includes('function videoDuration') && appjsSrc.includes('600') && appjsSrc.includes('/api/admin/gallery/upload-video') && appjsSrc.includes('<video controls') && appjsSrc.includes('ভিডিওটি আর নেই'), '');
  check('মডারেটর প্রোফাইলের "কিছু বদলাতে পারবেন না" লেখা নেই', !appjsSrc.includes('মডারেটর হিসেবে আপনি কিছু বদলাতে পারবেন না।') && appjsSrc.includes('মডারেটর (শুধু দেখতে পারেন)'), '');
  check('এডমিন প্যানেলে চাঁদার বোতাম "সেভ করুন"', appjsSrc.includes('onclick="savePayer(${m.id},true)">সেভ করুন'), '');
  check('গ্যালারি ভিডিওর <video> CSS আছে', cssSrc.includes('.doc video'), '');
  check('অ্যাপে কোথাও "৩০ সেকেন্ড" লেখা নেই', !srvSrc.includes('৩০ সেকেন্ড') && !htmlSrc.includes('৩০ সেকেন্ড') && !appjsSrc.includes('৩০ সেকেন্ড') && !cssSrc.includes('৩০ সেকেন্ড'), '');

  console.log(results.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  return fail;
}

(async () => {
  await srv.initDb();
  const server = srv.app.listen(PORT);
  const deadline = setTimeout(() => { console.error('server start timeout'); process.exit(2); }, 20000);
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); const j = await r.json(); if (r.ok && j.db_ready) break; } catch (e) {}
    await new Promise((r) => setTimeout(r, 500)); }
  clearTimeout(deadline);
  let code = 0;
  try { const f = await main(); code = f ? 1 : 0; }
  catch (e) { console.error('TEST ERROR:', e); code = 2; }
  server.close();
  process.exit(code);
})();
