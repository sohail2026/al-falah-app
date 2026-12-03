// v1.2 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v12.js   (server নিজে চালু করে, পরীক্ষা করে, বন্ধ করে)
// v1.1-এর test-v11.js OTP-ভিত্তিক ছিল বলে v1.2-এ আর চলে না — এই ফাইলটাই এখন মূল টেস্ট।
const { spawn } = require('child_process');

const PORT = 3458;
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
async function loginPin(loginId, pin) {
  return req('/api/auth/login-pin', { method: 'POST', body: JSON.stringify({ login_id: loginId, pin }) });
}
const NOW_M = new Date().getMonth() + 1;
const NOW_Y = new Date().getFullYear();

async function main() {
  // 1. health + seed (OTP আর কোথাও নেই)
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));
  check('health-এ OTP/dev_otp ফিল্ড নেই', h.j.dev_otp === undefined, JSON.stringify(h.j));

  // 2. OTP এন্ডপয়েন্ট আর নেই
  const o1 = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ login_id: '01700000000' }) });
  check('request-otp 404 (OTP তুলে দেওয়া হয়েছে)', o1.status === 404, 'got ' + o1.status);
  const o2 = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ login_id: '01700000000', otp: '123456' }) });
  check('verify-otp 404', o2.status === 404, 'got ' + o2.status);

  // 3. Sohel সরাসরি রেজিস্টার (OTP ছাড়া) — প্রথম ব্যবহারকারী = Super Admin
  const sohel = await registerUser('01886689597', 'তাহসান আহমেদ সোহেল', '01886689597', '1234');
  check('Sohel Super Admin (OTP ছাড়া রেজিস্টার)', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const dup = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id: '01886689597', name: 'অন্য কেউ', phone: '01886689597', pin: '1111' }) });
  check('একই নম্বরে দ্বিতীয় অ্যাকাউন্ট হয় না', dup.status === 400);
  const badPin = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id: '01700000001', name: 'টেস্ট', phone: '01700000001', pin: '12' }) });
  check('২ সংখ্যার PIN-এ রেজিস্টার হয় না', badPin.status === 400);

  // 4. PIN লগইন
  const lp = await loginPin('01886689597', '1234');
  check('PIN দিয়ে লগইন হয়', lp.status === 200 && !!lp.j.token, JSON.stringify(lp.j));
  const bad = await loginPin('01886689597', '0000');
  check('ভুল PIN 400 দেয়', bad.status === 400);
  const noAcc = await loginPin('01999999999', '1234');
  check('অ্যাকাউন্ট না থাকলে 404', noAcc.status === 404);

  // 5. সদস্য + কমিটি রেজিস্টার (PIN দিয়ে, OTP ছাড়া)
  const hasan = await registerUser('01712345678', 'হাসান হায়দার', '01712345678', '2222');
  check('হাসান role member', hasan.user.role === 'member', JSON.stringify(hasan.user));
  const memTok = hasan.token;
  const shaf = await registerUser('01712345679', 'শাফায়েত আলম', '01712345679', '3333');
  check('শাফায়েত role committee', shaf.user.role === 'committee', JSON.stringify(shaf.user));
  const comTok = shaf.token;

  // 6. কমিটি মানেই মডারেটর নয় — কমিটি সদস্য আগের মাস দেখতে পারে না
  const comDues = await req('/api/dues?month=11&year=2026', {}, comTok);
  check('কমিটি (মডারেটর নয়) নভেম্বর চাইলে চলতি মাসই পায়', comDues.j.month === NOW_M && comDues.j.can_view_all === false, JSON.stringify({ m: comDues.j.month, nowM: NOW_M }));
  const comLedInc = await req('/api/ledger?month=11&year=2026&kind=income', {}, comTok);
  check('কমিটি নভেম্বরের আয় দেখতে পারে না', comLedInc.j.month === NOW_M, JSON.stringify({ m: comLedInc.j.month }));

  // 7. মডারেটর বানানো (এডমিন) — হাসানকে মডারেটর করা হলো
  const memList = await req('/api/members', {}, adminTok);
  const hasanId = memList.j.members.find((m) => m.name === 'হাসান হায়দার').id;
  const mkMod = await req(`/api/admin/moderators/${hasanId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('এডমিন মডারেটর বানাতে পারে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const memNoMod = await req(`/api/admin/moderators/${hasanId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, memTok);
  check('সদস্য মডারেটর বানাতে পারে না (403)', memNoMod.status === 403);
  const hasanMe = await req('/api/me', {}, memTok);
  check('মডারেটরের নিজের প্রোফাইলে is_moderator আছে', hasanMe.j.user.is_moderator === true, JSON.stringify(hasanMe.j.user));
  const modTok = memTok;

  // 8. মডারেটর সব দেখতে পারে
  const modDues = await req('/api/dues?month=11&year=2026', {}, modTok);
  check('মডারেটর নভেম্বরের চাঁদা দেখতে পারে', modDues.j.month === 11 && modDues.j.can_view_all === true, JSON.stringify({ m: modDues.j.month }));
  const modLed = await req('/api/ledger?month=11&year=2026&kind=income', {}, modTok);
  check('মডারেটর নভেম্বরের আয় দেখতে পারে', modLed.j.month === 11 && modLed.j.ledger.length === 11, 'got ' + modLed.j.ledger.length);
  const modMembers = await req('/api/members', {}, modTok);
  check('মডারেটর সদস্যদের ফোন দেখতে পারে', !!modMembers.j.members[0].phone, JSON.stringify(modMembers.j.members[0]));
  const modExp = await req('/api/admin/export', {}, modTok);
  check('মডারেটর এক্সপোর্ট করতে পারে না (403)', modExp.status === 403);

  // 9. মডারেটর কোনো লেখা/বদল/মোছা/যাচাই করতে পারে না (সার্ভার-সাইড 403)
  const w1 = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'expense', category: 'বিদ্যুৎ বিল', amount: 100, entry_date: '2026-12-01' }) }, modTok);
  check('মডারেটর লেজার যোগ 403', w1.status === 403, 'got ' + w1.status);
  // v1.7: মডারেটর নিজের চাঁদা দিতে পারেন (যাচাই বাকি থাকে); অন্যের নামে জমা দিতে পারেন না
  const w2 = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'হাতে ক্যাশ', entry_date: '2026-12-01' }) }, modTok);
  check('মডারেটর নিজের চাঁদা জমা দিতে পারে (যাচাই বাকি)', w2.status === 200 && w2.j.payment && w2.j.payment.status === 'যাচাই বাকি', 'got ' + w2.status + ' ' + JSON.stringify(w2.j));
  const w2b = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: shaf.user.id, month: NOW_M, year: NOW_Y, amount: 100, method: 'হাতে ক্যাশ', entry_date: '2026-12-01' }) }, modTok);
  check('মডারেটর অন্যের নামে চাঁদা জমা দিতে পারে না (403)', w2b.status === 403, 'got ' + w2b.status);
  const w3 = await req('/api/me', { method: 'PUT', body: JSON.stringify({ name: 'হাসান হায়দার' }) }, modTok);
  check('মডারেটর নিজের প্রোফাইল বদল 403', w3.status === 403, 'got ' + w3.status);
  const w4 = await req('/api/auth/change-pin', { method: 'POST', body: JSON.stringify({ old_pin: '2222', new_pin: '4444' }) }, modTok);
  check('মডারেটর পিন বদল 403', w4.status === 403, 'got ' + w4.status);
  const w5 = await req('/api/ledger/1', { method: 'DELETE' }, modTok);
  check('মডারেটর লেজার মোছা 403', w5.status === 403, 'got ' + w5.status);
  const w6 = await req('/api/categories', { method: 'POST', body: JSON.stringify({ name: 'টেস্ট খাত', kind: 'expense' }) }, modTok);
  check('মডারেটর খাত যোগ 403', w6.status === 403, 'got ' + w6.status);
  const w7 = await req('/api/documents', { method: 'POST', body: JSON.stringify({ title: 'x' }) }, modTok);
  check('মডারেটর ডকুমেন্ট আপলোড 403', w7.status === 403, 'got ' + w7.status);

  // 10. হাতে ক্যাশ পেমেন্ট (TrxID ছাড়া) — হাসানের বদলে শাফায়েত (কমিটি, মডারেটর নয়) জমা দেবে
  const cash = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 300, method: 'হাতে ক্যাশ', entry_date: '2026-12-01' }) }, comTok);
  check('হাতে ক্যাশ জমা হয় (TrxID ছাড়া)', cash.status === 200 && cash.j.payment.method === 'হাতে ক্যাশ' && cash.j.payment.status === 'যাচাই বাকি', JSON.stringify(cash.j));
  const cashId = cash.j.payment.id;
  const badMethod = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'চেক', entry_date: '2026-12-01' }) }, comTok);
  check('ভুল মাধ্যম 400 দেয়', badMethod.status === 400);
  const mob = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 200, method: 'বিকাশ', trxid: 'TRX123', entry_date: '2026-12-01' }) }, comTok);
  check('বিকাশ TrxID-সহ জমা হয়', mob.status === 200 && mob.j.payment.status === 'যাচাই বাকি', JSON.stringify(mob.j));

  // 11. যাচাই বাকি জমা সদস্যদের দেখায় না (শুধু এডমিন/মডারেটর)
  const memDuesNow = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, comTok);
  check('সদস্যের চাঁদার তালিকায় যাচাই বাকি জমা নেই', !(JSON.stringify(memDuesNow.j.all_payments || []).includes('যাচাই বাকি')), JSON.stringify(memDuesNow.j.all_payments));
  const modDuesNow = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, modTok);
  check('মডারেটর যাচাই বাকি জমা দেখতে পারে', (modDuesNow.j.all_payments || []).some((x) => x.status === 'যাচাই বাকি'), JSON.stringify(modDuesNow.j.all_payments));
  // এডমিন কনফার্ম করলে তবেই সদস্য দেখতে পারে
  const conf = await req(`/api/dues/${cashId}/confirm`, { method: 'POST' }, adminTok);
  check('এডমিন ক্যাশ জমা পরিশোধ করতে পারে', conf.status === 200 && conf.j.payment.status === 'পরিশোধ', JSON.stringify(conf.j));
  const memDuesAfter = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, comTok);
  const shafRow = memDuesAfter.j.payers.find((p) => p.name === 'শাফায়েত আলম');
  check('কনফার্মের পর সদস্য পরিশোধ দেখতে পারে', shafRow && shafRow.month_total >= 300, JSON.stringify(shafRow));

  // 12. ব্যয় যেকোনো মাসের — সদস্য নভেম্বরের ব্যয় দেখতে পারে, আয় পারে না
  const memExpNov = await req('/api/ledger?month=11&year=2026&kind=expense', {}, comTok);
  check('সদস্য নভেম্বরের ব্যয় দেখতে পারে (২টি)', memExpNov.j.month === 11 && memExpNov.j.ledger.length === 2, JSON.stringify({ m: memExpNov.j.month, n: memExpNov.j.ledger.length }));
  const memIncNov = await req('/api/ledger?month=11&year=2026&kind=income', {}, comTok);
  check('সদস্য নভেম্বরের আয় দেখতে পারে না (চলতি মাসই পায়)', memIncNov.j.month === NOW_M, JSON.stringify({ m: memIncNov.j.month }));

  // 13. গত মাসের হিসাব — v1.10 থেকে লগইন লাগে
  const lm = await req('/api/last-month', {}, adminTok);
  const prevM = NOW_M === 1 ? 12 : NOW_M - 1;
  const prevY = NOW_M === 1 ? NOW_Y - 1 : NOW_Y;
  check('গত মাসের হিসাব লগইন লাগে (v1.10)', lm.status === 200 && lm.j.month === prevM && lm.j.year === prevY, JSON.stringify(lm.j));
  if (prevM === 11 && prevY === 2026) {
    check('গত মাস (নভেম্বর) আয় ৩৩০০', lm.j.income === 3300, 'got ' + lm.j.income);
    check('গত মাস (নভেম্বর) ব্যয় ৩৫৫০', lm.j.expense === 3550, 'got ' + lm.j.expense);
  }
  const dash = await req('/api/dashboard', {}, comTok);
  check('ড্যাশবোর্ডে গত মাসের মোট আছে', dash.j.prev_month === prevM && typeof dash.j.prev_month_income === 'number', JSON.stringify({ pm: dash.j.prev_month }));

  // 14. কপি বাটন + হাতে ক্যাশ — ফ্রন্টএন্ডে আছে (কপি বাটন JS দিয়ে রেন্ডার হয়, নম্বর সেটিংস API থেকে আসে)
  const appjs = await req('/app.js');
  check('app.js-এ কপি বাটন আছে', appjs.text.includes('কপি') && appjs.text.includes('copyPayNum') && appjs.text.includes('navigator.clipboard'), 'কপি বাটন পাওয়া যায়নি');
  const st = await req('/api/settings');
  check('পেমেন্ট নম্বর সেটিংসে টেক্সট হিসেবে আছে (ছবি নয়)', st.j.settings && st.j.settings.payment_number === '01886689597', JSON.stringify(st.j.settings));
  const home = await req('/');
  check('ফ্রন্টএন্ডে হাতে ক্যাশ অপশন আছে', home.text.includes('হাতে ক্যাশ'));
  check('ফ্রন্টএন্ডে OTP শব্দ নেই', !home.text.includes('OTP'), 'OTP পাওয়া গেছে');
  check('হোমে গত মাসের হিসাব কার্ড আছে', home.text.includes('গত মাসের হিসাব'));

  // 15. রিগ্রেশন (v1/v1.1): সিরিয়াল, নভেম্বর মোট, ডকুমেন্ট, এক্সপোর্ট
  const mem2 = await req('/api/members', {}, adminTok);
  check('সদস্য ৮৫ জন', mem2.j.members.length === 85, 'got ' + mem2.j.members.length);
  check('কমিটি সিরিয়াল: ১ম তাহসান', mem2.j.members[0].name === 'তাহসান আহমেদ সোহেল');
  const nov = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const byName = Object.fromEntries(nov.j.payers.map((p) => [p.name, p]));
  check('নভেম্বর: শাফায়েত মাসে মোট ৫০০ (০০ নয়)', byName['শাফায়েত আলম'] && byName['শাফায়েত আলম'].month_total === 500, JSON.stringify(byName['শাফায়েত আলম']));
  const docs = await req('/api/documents', {}, comTok);
  check('সদস্য ডকুমেন্ট দেখতে পারে (১টি)', docs.j.documents.length === 1, 'got ' + docs.j.documents.length);
  const csv = await req('/api/admin/export', {}, adminTok);
  check('এডমিন CSV এক্সপোর্ট 200', csv.status === 200 && csv.text.includes('তাহসান') && csv.text.includes('চাউল'), 'status ' + csv.status);
  const memExp = await req('/api/admin/export', {}, comTok);
  check('সদস্য এক্সপোর্ট 403', memExp.status === 403);

  // 16. পিন সেট করা নেই এমন ব্যবহারকারী — এডমিন পিন সেট করে দেন
  const reset = await req(`/api/admin/reset-pin/${mem2.j.members.find((m) => m.name === 'হাসান হায়দার').id}`, { method: 'POST' }, adminTok);
  check('এডমিন পিন মুছতে পারে', reset.status === 200);
  const lpNoPin = await loginPin('01712345678', '2222');
  check('পিন না থাকলে needs_pin দেয়', lpNoPin.j.needs_pin === true, JSON.stringify(lpNoPin.j));
  const setp = await req(`/api/admin/set-pin/${mem2.j.members.find((m) => m.name === 'হাসান হায়দার').id}`, { method: 'POST', body: JSON.stringify({ pin: '7777' }) }, adminTok);
  check('এডমিন নতুন পিন সেট করতে পারে', setp.status === 200, JSON.stringify(setp.j));
  const lpNew = await loginPin('01712345678', '7777');
  check('এডমিনের সেট করা পিন দিয়ে লগইন হয়', lpNew.status === 200 && !!lpNew.j.token);
  const setpBad = await req(`/api/admin/set-pin/${hasanId}`, { method: 'POST', body: JSON.stringify({ pin: '12' }) }, adminTok);
  check('২ সংখ্যার পিন সেট হয় না', setpBad.status === 400);
  const setpMem = await req(`/api/admin/set-pin/${hasanId}`, { method: 'POST', body: JSON.stringify({ pin: '1111' }) }, comTok);
  check('সদস্য অন্যের পিন সেট করতে পারে না (403)', setpMem.status === 403);

  // 17. মডারেটর বাদ দিলে আবার সাধারণ সদস্য
  const unmod = await req(`/api/admin/moderators/${hasanId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: false }) }, adminTok);
  check('এডমিন মডারেটর বাদ দিতে পারে', unmod.status === 200 && unmod.j.user.is_moderator === false, JSON.stringify(unmod.j));
  const hasanDuesNov = await req('/api/dues?month=11&year=2026', {}, memTok);
  check('মডারেটর বাদ গেলে নভেম্বর আর দেখতে পারে না', hasanDuesNov.j.month === NOW_M && hasanDuesNov.j.can_view_all === false);

  console.log(results.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  return fail;
}

const server = spawn('node', ['server.js'], {
  cwd: __dirname,
  env: { ...process.env, USE_PGMEM: 'true', PORT: String(PORT) },
  stdio: 'ignore',
});
const deadline = setTimeout(() => { console.error('server start timeout'); process.exit(2); }, 20000);
(async () => {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); const j = await r.json(); if (r.ok && j.db_ready) break; } catch (e) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  clearTimeout(deadline);
  let code = 0;
  try { const f = await main(); code = f ? 1 : 0; }
  catch (e) { console.error('TEST ERROR:', e); code = 2; }
  server.kill();
  process.exit(code);
})();
