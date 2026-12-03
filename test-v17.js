// v1.7 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v17.js
// মালিকের ৪টি কাজ (২০২৬-১২-০২, "ok"):
//  ১. এডমিন সদস্য বাদ দিতে পারেন — টাকার হিসাব (চাঁদা/লেজার) থেকে যায়, লগইন মুছে যায়;
//     Super Admin-কে বা নিজেকে বাদ দেওয়া যায় না।
//  ২. ডুপ্লিকেট নাম এক করা (মার্জ) — ডুপ্লিকেটের চাঁদা, লেজার, মডারেটর/মাসিক চাঁদা
//     আর লগইন সব রাখা সারিতে যায়, ডুপ্লিকেট সারি মোছে। Super Admin মার্জ করা যায় না।
//  ৩. শামীম মার্জ — সিড "মোঃ শামীম মিয়া" + রেজিস্টার করা "মোঃ শামীম হাসান" এক করে
//     নাম "মোঃ শামীম হাসান"; পদ/মডারেটর/মাসিক চাঁদা ৳২০০/ফোন 01920156473 ঠিক থাকে।
//  ৪. এডমিন যেকোনো সদস্যের প্রোফাইল এডিট করতে পারেন (নাম/ফোন/ক্যাটাগরি/পদ/role/চাঁদা/ছবি)।
//  ৫. মডারেটর নিজের চাঁদা দিতে পারেন (v1.7-এ যোগ — মালিক ধরিয়ে দিয়েছেন ২০২৬-১২-০২:
//     সার্ভারে /api/dues/pay থেকে modReadOnly তুলে দেওয়া হয়েছে, ক্লায়েন্টে জমা কার্ড খুলে দেওয়া হয়েছে;
//     অন্যের নামে জমা এখনো শুধু Super Admin দিতে পারেন)।
process.env.USE_PGMEM = 'true';
const crypto = require('crypto');
const srv = require('./server.js');

const PORT = 3463;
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
async function registerUser(loginId, name, phone, pin) {
  const r = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id: loginId, name, phone, pin }) });
  if (!r.j.token) throw new Error('রেজিস্টার হয়নি: ' + JSON.stringify(r.j));
  return r.j;
}
async function memberCount(token) {
  const r = await req('/api/members', {}, token);
  return (r.j.members || []).length;
}
async function userRow(name) {
  const r = await srv.query(`SELECT id, name, phone, login_id, category, post, role, is_moderator, monthly_payer, monthly_amount, seq FROM users WHERE name=$1`, [name]);
  return r.rows[0] || null;
}

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin + একজন সাধারণ সদস্য
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const sohelId = sohel.user.id;
  const normal = await registerUser('01710000001', 'পরীক্ষা সদস্য', '01710000001', '1111');
  check('সাধারণ সদস্য রেজিস্টার হয়েছে', normal.user.role === 'member', JSON.stringify(normal.user));
  const normalTok = normal.token;
  const normalId = normal.user.id;
  check('সদস্য ৮৬ জন (৮৫ সিড + ১ নতুন)', (await memberCount(adminTok)) === 86, 'got ' + (await memberCount(adminTok)));

  // ============ 2. প্রোফাইল এডিট (এডমিন) ============
  const edit = await req(`/api/admin/members/${normalId}`, { method: 'PUT', body: JSON.stringify({
    name: 'পরীক্ষা সদস্য নতুন', phone: '01810000001', category: 'উপদেষ্টা', post: 'পরীক্ষা পদ',
    role: 'committee', monthly_payer: true, monthly_amount: 75 }) }, adminTok);
  check('এডমিন প্রোফাইল এডিট করতে পারেন (২০০)', edit.status === 200, JSON.stringify(edit.j));
  check('নাম/ফোন/ক্যাটাগরি/পদ/role/চাঁদা বদলেছে', edit.j.user && edit.j.user.name === 'পরীক্ষা সদস্য নতুন' && edit.j.user.phone === '01810000001' && edit.j.user.category === 'উপদেষ্টা' && edit.j.user.post === 'পরীক্ষা পদ' && edit.j.user.role === 'committee' && edit.j.user.monthly_payer === true && Number(edit.j.user.monthly_amount) === 75, JSON.stringify(edit.j.user));
  const editDup = await req(`/api/admin/members/${normalId}`, { method: 'PUT', body: JSON.stringify({ name: 'শাফায়েত আলম' }) }, adminTok);
  check('আরেকজনের নামে এডিট করলে ৪০০', editDup.status === 400, JSON.stringify(editDup.j));
  const editRole = await req(`/api/admin/members/${normalId}`, { method: 'PUT', body: JSON.stringify({ role: 'super_admin' }) }, adminTok);
  check('role super_admin বদলানো যায় না (৪০০)', editRole.status === 400, JSON.stringify(editRole.j));
  const editNonAdmin = await req(`/api/admin/members/${normalId}`, { method: 'PUT', body: JSON.stringify({ name: 'চোর এডিট' }) }, normalTok);
  check('সাধারণ সদস্য এডিট করলে ৪০৩', editNonAdmin.status === 403, JSON.stringify(editNonAdmin.j));
  const editNoAuth = await req(`/api/admin/members/${normalId}`, { method: 'PUT', body: JSON.stringify({ name: 'চোর এডিট' }) });
  check('লগইন ছাড়া এডিট করলে ৪০১', editNoAuth.status === 401, JSON.stringify(editNoAuth.j));
  const afterEdit = await userRow('পরীক্ষা সদস্য নতুন');
  check('এডিটের পর নাম বদলে গেছে, আগের নাম আর নেই', !!afterEdit && !(await userRow('পরীক্ষা সদস্য')), JSON.stringify(afterEdit));
  // নাম বদলানোর সাথে চাঁদা/লেজারের নামও বদলায় — এডিট করা সদস্যের নামে চাঁদা লিখে যাচাই
  const payRenamed = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: normalId, month: 12, year: 2026, amount: 75, method: 'হাতে ক্যাশ', entry_date: '2026-12-02' }) }, adminTok);
  check('এডিট করা সদস্যের নামে চাঁদা লেখা যায়', payRenamed.status === 200 && payRenamed.j.payment.member_name === 'পরীক্ষা সদস্য নতুন', JSON.stringify(payRenamed.j));

  // ============ 3. ডুপ্লিকেট মার্জ ============
  const keep = await registerUser('01710000002', 'মার্জ রাখা', '01710000002', '2222');
  const dup = await registerUser('01710000003', 'মার্জ ডুপ্লিকেট', '01710000003', '3333');
  const keepId = keep.user.id, dupId = dup.user.id;
  // ডুপ্লিকেটের হিসাব: চাঁদা ৳১০০ (পরিশোধ), লেজার আয় ৳১৫০, মডারেটর + মাসিক চাঁদা ৳১০০
  const dupPay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: dupId, month: 12, year: 2026, amount: 100, method: 'বিকাশ', trxid: 'TRXMERGE1', entry_date: '2026-12-02' }) }, adminTok);
  check('ডুপ্লিকেটের নামে চাঁদা লেখা হয়েছে', dupPay.status === 200, JSON.stringify(dupPay.j));
  const dupLed = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'মার্জ ডুপ্লিকেট', amount: 150, entry_date: '2026-12-02', note: 'মার্জ পরীক্ষা' }) }, adminTok);
  check('ডুপ্লিকেটের নামে লেজার আয় লেখা হয়েছে', dupLed.status === 200, JSON.stringify(dupLed.j));
  await req(`/api/admin/moderators/${dupId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  await req(`/api/admin/payers/${dupId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 100 }) }, adminTok);
  const countBeforeMerge = await memberCount(adminTok);
  const merge = await req('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: keepId, duplicate_id: dupId }) }, adminTok);
  check('এডমিন মার্জ করতে পারেন (২০০)', merge.status === 200, JSON.stringify(merge.j));
  const keepAfter = await userRow('মার্জ রাখা');
  check('মার্জের পর রাখা সারিতে মডারেটর ফ্ল্যাগ এসেছে', keepAfter && keepAfter.is_moderator === true, JSON.stringify(keepAfter));
  check('মার্জের পর রাখা সারিতে মাসিক চাঁদা ৳১০০ এসেছে', keepAfter && keepAfter.monthly_payer === true && Number(keepAfter.monthly_amount) === 100, JSON.stringify(keepAfter));
  check('মার্জের পর ডুপ্লিকেট সারি আর নেই', !(await userRow('মার্জ ডুপ্লিকেট')), 'dup still there');
  check('মার্জের পর সদস্য ১ জন কমেছে', (await memberCount(adminTok)) === countBeforeMerge - 1, 'got ' + (await memberCount(adminTok)) + ' before ' + countBeforeMerge);
  const duesAfterMerge = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const keepDues = (duesAfterMerge.j.payers || []).find((p) => p.name === 'মার্জ রাখা');
  check('ডুপ্লিকেটের চাঁদা ৳১০০ + লেজার ৳১৫০ এখন রাখা সারির মাসের মোটে (৳২৫০)', keepDues && keepDues.month_total === 250, JSON.stringify(keepDues));
  const ledAfterMerge = await req('/api/ledger?all=1', {}, adminTok);
  check('ডুপ্লিকেটের লেজার এন্ট্রির নাম এখন রাখা সারির নাম', (ledAfterMerge.j.ledger || []).some((r) => r.person_name === 'মার্জ রাখা' && Number(r.amount) === 150), JSON.stringify((ledAfterMerge.j.ledger || []).filter((r) => Number(r.amount) === 150)));
  check('ডুপ্লিকেটের পুরনো নামে লেজার এন্ট্রি আর নেই', !(ledAfterMerge.j.ledger || []).some((r) => r.person_name === 'মার্জ ডুপ্লিকেট'));
  // ডুপ্লিকেটের লগইন সেশন এখন রাখা সারিতে কাজ করে (রাখা সারির নিজের লগইন থাকায়
  // ডুপ্লিকেটের ফোন নম্বর দিয়ে আর লগইন হয় না — সেশনই অ্যাকাউন্টের লিংক)
  const dupSession = await req('/api/me', {}, dup.token);
  check('ডুপ্লিকেটের সেশন এখন রাখা সারিতে ঢোকে', dupSession.status === 200 && dupSession.j.user && dupSession.j.user.name === 'মার্জ রাখা', JSON.stringify(dupSession.j));
  // মার্জের গার্ড
  const mergeSame = await req('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: keepId, duplicate_id: keepId }) }, adminTok);
  check('একই সদস্য দিয়ে মার্জ করলে ৪০০', mergeSame.status === 400, JSON.stringify(mergeSame.j));
  const mergeSuper = await req('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: sohelId, duplicate_id: keepId }) }, adminTok);
  check('Super Admin মার্জ করলে ৪০৩', mergeSuper.status === 403, JSON.stringify(mergeSuper.j));
  const mergeNonAdmin = await req('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: keepId, duplicate_id: normalId }) }, normalTok);
  check('সাধারণ সদস্য মার্জ করলে ৪০৩', mergeNonAdmin.status === 403, JSON.stringify(mergeNonAdmin.j));
  const mergeMissing = await req('/api/admin/members/merge', { method: 'POST', body: JSON.stringify({ keep_id: 99999, duplicate_id: keepId }) }, adminTok);
  check('নেই এমন সদস্য দিয়ে মার্জ করলে ৪০৪', mergeMissing.status === 404, JSON.stringify(mergeMissing.j));

  // ============ 4. সদস্য বাদ দেওয়া (টাকার হিসাব থেকে যায়) ============
  const gone = await registerUser('01710000004', 'মুছা সদস্য', '01710000004', '4444');
  const goneId = gone.user.id, goneTok = gone.token;
  const goneLed = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'মুছা সদস্য', amount: 300, entry_date: '2026-12-02', note: 'বাদ দেওয়ার পরীক্ষা' }) }, adminTok);
  check('মুছা সদস্যের নামে লেজার আয় লেখা হয়েছে', goneLed.status === 200, JSON.stringify(goneLed.j));
  const gonePay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: goneId, month: 12, year: 2026, amount: 100, method: 'নগদ', trxid: 'TRXDEL1', entry_date: '2026-12-02' }) }, adminTok);
  check('মুছা সদস্যের নামে চাঁদা লেখা হয়েছে', gonePay.status === 200, JSON.stringify(gonePay.j));
  const dashBefore = await req('/api/dashboard', {}, adminTok);
  const countBeforeDel = await memberCount(adminTok);
  const del = await req(`/api/admin/members/${goneId}`, { method: 'DELETE' }, adminTok);
  check('এডমিন সদস্য বাদ দিতে পারেন (২০০)', del.status === 200, JSON.stringify(del.j));
  check('বাদ দেওয়ার পর সদস্য আর নেই', !(await userRow('মুছা সদস্য')), 'row still there');
  check('বাদ দেওয়ার পর সদস্য ১ জন কমেছে', (await memberCount(adminTok)) === countBeforeDel - 1, 'got ' + (await memberCount(adminTok)));
  const ledAfterDel = await req('/api/ledger?all=1', {}, adminTok);
  check('বাদ দেওয়া সদস্যের লেজার এন্ট্রি থেকে গেছে (৳৩০০)', (ledAfterDel.j.ledger || []).some((r) => r.person_name === 'মুছা সদস্য' && Number(r.amount) === 300), JSON.stringify((ledAfterDel.j.ledger || []).filter((r) => r.person_name === 'মুছা সদস্য')));
  const duesAfterDel = await req('/api/dues?month=12&year=2026', {}, adminTok);
  check('বাদ দেওয়া সদস্যের চাঁদার সারি থেকে গেছে (all_payments-এ)', (duesAfterDel.j.all_payments || []).some((r) => r.member_name === 'মুছা সদস্য' && Number(r.amount) === 100), JSON.stringify((duesAfterDel.j.all_payments || []).filter((r) => r.member_name === 'মুছা সদস্য')));
  const dashAfter = await req('/api/dashboard', {}, adminTok);
  check('বাদ দেওয়ার পর মোট আয় একই আছে (টাকা হারায়নি)', dashAfter.j.total_income === dashBefore.j.total_income, JSON.stringify({ before: dashBefore.j.total_income, after: dashAfter.j.total_income }));
  const meAfterDel = await req('/api/me', {}, goneTok);
  check('বাদ দেওয়া সদস্যের লগইন আর কাজ করে না (৪০১)', meAfterDel.status === 401, JSON.stringify(meAfterDel.j));
  // বাদ দেওয়ার গার্ড
  const delSuper = await req(`/api/admin/members/${sohelId}`, { method: 'DELETE' }, adminTok);
  check('Super Admin-কে বাদ দেওয়া যায় না (৪০৩)', delSuper.status === 403, JSON.stringify(delSuper.j));
  const delNonAdmin = await req(`/api/admin/members/${normalId}`, { method: 'DELETE' }, normalTok);
  check('সাধারণ সদস্য বাদ দিতে গেলে ৪০৩', delNonAdmin.status === 403, JSON.stringify(delNonAdmin.j));
  const delMissing = await req('/api/admin/members/99999', { method: 'DELETE' }, adminTok);
  check('নেই এমন সদস্য বাদ দিতে গেলে ৪০৪', delMissing.status === 404, JSON.stringify(delMissing.j));

  // ============ 5. শামীম মার্জ (migrateV17) — লাইভের আগের অবস্থা ফিরিয়ে এনে ============
  // সিডে এখন নাম "মোঃ শামীম হাসান"; লাইভের মতো করে পুরনো নামে ফিরিয়ে আনি,
  // মডারেটর/মাসিক চাঁদা ৳২০০ বসাই, আর রেজিস্টার করা ডুপ্লিকেট সারি বানাই।
  await srv.query(`UPDATE users SET name='মোঃ শামীম মিয়া' WHERE name='মোঃ শামীম হাসান'`);
  const shamimKeep = await userRow('মোঃ শামীম মিয়া');
  await srv.query(`UPDATE users SET is_moderator=TRUE, monthly_payer=TRUE, monthly_amount=200 WHERE id=$1`, [shamimKeep.id]);
  const pinHash = crypto.createHash('sha256').update('1234').digest('hex');
  await srv.query(`INSERT INTO users (login_id, phone, name, category, role, pin_hash) VALUES ('01920156473','01920156473','মোঃ শামীম হাসান','সাধারণ সদস্য','member',$1)`, [pinHash]);
  const shamimDup = await userRow('মোঃ শামীম হাসান');
  check('পরীক্ষার জন্য শামীমের দুই সারি বানানো হয়েছে', !!shamimKeep && !!shamimDup && shamimKeep.id !== shamimDup.id, JSON.stringify({ keep: shamimKeep, dup: shamimDup }));
  const countBeforeShamim = await memberCount(adminTok);
  await srv.migrateV17();
  const shamimAfter = await userRow('মোঃ শামীম হাসান');
  check('migrateV17: শেষে ঠিক একজন শামীম, নাম মোঃ শামীম হাসান', !!shamimAfter, JSON.stringify(shamimAfter));
  check('migrateV17: পুরনো নাম মোঃ শামীম মিয়া আর নেই', !(await userRow('মোঃ শামীম মিয়া')));
  check('migrateV17: পদ সাংগঠনিক সম্পাদক, কমিটি, ক্যাটাগরি কার্যনির্বাহী কমিটি', shamimAfter && shamimAfter.post === 'সাংগঠনিক সম্পাদক' && shamimAfter.role === 'committee' && shamimAfter.category === 'কার্যনির্বাহী কমিটি', JSON.stringify(shamimAfter));
  check('migrateV17: মডারেটর হ্যাঁ, মাসিক চাঁদা ৳২০০', shamimAfter && shamimAfter.is_moderator === true && shamimAfter.monthly_payer === true && Number(shamimAfter.monthly_amount) === 200, JSON.stringify(shamimAfter));
  check('migrateV17: ফোন 01920156473 ডুপ্লিকেট সারি থেকে এসেছে', shamimAfter && shamimAfter.phone === '01920156473', JSON.stringify(shamimAfter));
  check('migrateV17: সদস্য ১ জন কমেছে', (await memberCount(adminTok)) === countBeforeShamim - 1, 'got ' + (await memberCount(adminTok)) + ' before ' + countBeforeShamim);
  const expShamim = await req('/api/admin/export?format=json', {}, adminTok);
  const shamimExp = (expShamim.j.members || []).find((m) => m.name === 'মোঃ শামীম হাসান');
  check('শামীমের মোট ৳২০০ (HM Shamim Hasan-এর নভেম্বর অনুদান, DONOR_MAP ঠিক আছে)', shamimExp && Number(shamimExp.total_given) === 200, JSON.stringify(shamimExp));
  const shamimLogin = await req('/api/auth/login-pin', { method: 'POST', body: JSON.stringify({ login_id: '01920156473', pin: '1234' }) });
  check('ডুপ্লিকেটের ফোন+পিনে লগইন এখন মার্জ করা শামীমে ঢোকে (কমিটি)', shamimLogin.status === 200 && shamimLogin.j.user && shamimLogin.j.user.name === 'মোঃ শামীম হাসান' && shamimLogin.j.user.role === 'committee', JSON.stringify(shamimLogin.j));
  const countBeforeReRun = await memberCount(adminTok);
  await srv.migrateV17();
  check('migrateV17 দ্বিতীয়বার চালালে কিছুই বদলায় না', (await memberCount(adminTok)) === countBeforeReRun && !!(await userRow('মোঃ শামীম হাসান')) && !(await userRow('মোঃ শামীম মিয়া')), 'got ' + (await memberCount(adminTok)));
  // গার্ড: ডুপ্লিকেট সারি না থাকলে শুধু নাম ঠিক হয়
  await srv.query(`UPDATE users SET name='মোঃ শামীম মিয়া' WHERE name='মোঃ শামীম হাসান'`);
  await srv.migrateV17();
  check('ডুপ্লিকেট না থাকলে শুধু নাম ঠিক হয় (মোঃ শামীম হাসান)', !!(await userRow('মোঃ শামীম হাসান')) && !(await userRow('মোঃ শামীম মিয়া')), 'name not fixed');

  // ============ 6. রিগ্রেশন ============
  const lm = await req('/api/last-month', {}, adminTok);
  check('গত মাসের হিসাব লগইন লাগে (আয় ৩৩০০, ব্যয় ৩৫৫০)', lm.status === 200 && lm.j.income === 3300 && lm.j.expense === 3550, JSON.stringify(lm.j));
  const duesReg = await req('/api/dues?month=12&year=2026', {}, adminTok);
  // সিড ১৪ + এডিটে চাঁদা দেওয়া পরীক্ষা সদস্য + মার্জে চাঁদা পাওয়া মার্জ রাখা = ১৬
  check('মাসিক চাঁদার তালিকায় ১৬ জন — শামীম ৳২০০', (duesReg.j.payers || []).length === 16 && (duesReg.j.payers || []).some((p) => p.name === 'মোঃ শামীম হাসান' && Number(p.monthly_amount) === 200), JSON.stringify((duesReg.j.payers || []).map((p) => p.name)));
  const countBeforeOldMig = await memberCount(adminTok);
  await srv.migrateV13();
  await srv.migrateV16();
  check('পুরনো মাইগ্রেশন আবার চালালে কিছুই বদলায় না', (await memberCount(adminTok)) === countBeforeOldMig, 'got ' + (await memberCount(adminTok)));
  const src = require('fs').readFileSync('./server.js', 'utf8');
  check("DONOR_MAP-এ 'HM Shamim Hasan' → 'মোঃ শামীম হাসান'", src.includes("'HM Shamim Hasan': 'মোঃ শামীম হাসান'"));
  check("সিডে 'মোঃ শামীম হাসান' (কার্যনির্বাহী কমিটি, সাংগঠনিক সম্পাদক)", src.includes("'মোঃ শামীম হাসান', 'কার্যনির্বাহী কমিটি', 'সাংগঠনিক সম্পাদক'"));
  check("MONTHLY_PAYERS-এ 'মোঃ শামীম হাসান'", src.includes("'মোঃ শামীম হাসান'"));
  const appjsSrc = require('fs').readFileSync('./public/app.js', 'utf8');
  check('মডারেটরের জমা কার্ড লুকানো হয় না (v1.7)', !appjsSrc.includes("$('payCard').classList.toggle('hidden', !!isMod)"));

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
    await new Promise((r) => setTimeout(r, 500));
  }
  clearTimeout(deadline);
  let code = 0;
  try { const f = await main(); code = f ? 1 : 0; }
  catch (e) { console.error('TEST ERROR:', e); code = 2; }
  server.close();
  process.exit(code);
})();
