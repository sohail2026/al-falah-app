// v1.4 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v14.js
// বাগ (v1.3 পর্যন্ত): সদস্যরা ব্যয়ের ট্যাবে নভেম্বর বাছলেও নভেম্বরের ব্যয় দেখতে পেতেন না,
// কারণ ফ্রন্টএন্ড kind ছাড়া মাস চাইতো, আর সার্ভার kind না থাকলে forcedMonth() দিয়ে
// সদস্যদের চলতি মাসে (ডিসেম্বর) আটকে দিতো — ডিসেম্বরে ব্যয় না থাকায় তালিকা খালি দেখাতো।
// ঠিক (v1.4): kind ছাড়া অনুরোধেও সদস্যরা একই জবাবে পান অনুরোধ করা মাসের ব্যয় +
// চলতি মাসের আয়; আয় আগের মতোই সদস্যদের জন্য শুধু চলতি মাস।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');

const PORT = 3460;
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
const NOW_M = new Date().getMonth() + 1; // পরীক্ষা চলে ডিসেম্বর ২০২৬-এ (চলতি মাস ১২)
const NOW_Y = new Date().getFullYear();
const sum = (rows, kind) => rows.filter((r) => r.kind === kind).reduce((s, r) => s + Number(r.amount), 0);

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. ব্যবহারকারী: Sohel (Super Admin, বাংলা সিড সারি দাবি করেন) + একজন সাধারণ সদস্য
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const member = await registerUser('01700000002', 'নতুন লোক', '01700000002', '1111');
  check('নতুন লোক সাধারণ সদস্য', member.user.role === 'member', JSON.stringify(member.user));
  const memTok = member.token;

  // 2. ডিসেম্বরের এন্ট্রি যোগ করি (এডমিন) — মিশ্র জবাবের আয়ের অংশ পরীক্ষার জন্য
  const decInc = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'নতুন লোক', amount: 200, entry_date: '2026-12-01' }) }, adminTok);
  check('ডিসেম্বরের আয় এন্ট্রি হয় (২০০)', decInc.status === 200, JSON.stringify(decInc.j));
  const decExp = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'expense', category: 'বিদ্যুৎ বিল', amount: 100, entry_date: '2026-12-01' }) }, adminTok);
  check('ডিসেম্বরের ব্যয় এন্ট্রি হয় (১০০)', decExp.status === 200, JSON.stringify(decExp.j));

  // ============ 3. মূল বাগ: kind ছাড়া নভেম্বর চাইলে সদস্য যা পান ============
  const nov = await req('/api/ledger?month=11&year=2026', {}, memTok);
  check('সদস্য kind ছাড়া নভেম্বর চাইলে month=11 ফেরে', nov.j.month === 11 && nov.j.year === 2026, JSON.stringify({ month: nov.j.month, year: nov.j.year }));
  check('জবাবে run_month/run_year আছে (চলতি মাস)', nov.j.run_month === NOW_M && nov.j.run_year === NOW_Y, JSON.stringify({ run_month: nov.j.run_month, run_year: nov.j.run_year }));
  const novExp = nov.j.ledger.filter((r) => r.kind === 'expense');
  check('নভেম্বরের ব্যয় ২টি আসে (ইমাম ৩০০০ + বিদ্যুৎ ৫৫০)', novExp.length === 2 && sum(nov.j.ledger, 'expense') === 3550, JSON.stringify(novExp.map((r) => [r.category, r.amount])));
  check('নভেম্বরের ব্যয়ে ইমাম সাহেবের বেতন ৳৩,০০০ আছে', novExp.some((r) => r.category === 'ইমাম সাহেবের বেতন' && Number(r.amount) === 3000));
  check('নভেম্বরের ব্যয়ে বিদ্যুৎ বিল ৳৫৫০ আছে', novExp.some((r) => r.category === 'বিদ্যুৎ বিল' && Number(r.amount) === 550));
  const novInc = nov.j.ledger.filter((r) => r.kind === 'income');
  check('নভেম্বরের আয় জবাবে আসে না (সদস্য শুধু চলতি মাসের আয় দেখেন)', novInc.every((r) => r.month === NOW_M), JSON.stringify(novInc.map((r) => [r.month, r.amount])));
  check('জবাবের আয় শুধু ডিসেম্বরের ২০০ (চলতি মাস)', novInc.length === 1 && sum(nov.j.ledger, 'income') === 200, JSON.stringify(novInc));
  check('মোট লাইন জবাবের সারির সাথে মেলে (আয় ২০০, ব্যয় ৩৫৫০)', sum(nov.j.ledger, 'income') === 200 && sum(nov.j.ledger, 'expense') === 3550);

  // 4. kind ছাড়া ডিসেম্বর চাইলে দুই ধরনই ডিসেম্বরের
  const dec = await req(`/api/ledger?month=${NOW_M}&year=${NOW_Y}`, {}, memTok);
  check('সদস্য ডিসেম্বর চাইলে আয় ২০০ + ব্যয় ১০০', sum(dec.j.ledger, 'income') === 200 && sum(dec.j.ledger, 'expense') === 100, JSON.stringify(dec.j.ledger.map((r) => [r.kind, r.amount])));

  // 5. kind সহ অনুরোধ (আগের আচরণ বহাল)
  const memExpNov = await req('/api/ledger?month=11&year=2026&kind=expense', {}, memTok);
  check('সদস্য kind=expense নভেম্বর → ২টি ব্যয়, month=11', memExpNov.j.month === 11 && memExpNov.j.ledger.length === 2, JSON.stringify({ m: memExpNov.j.month, n: memExpNov.j.ledger.length }));
  const memIncNov = await req('/api/ledger?month=11&year=2026&kind=income', {}, memTok);
  check('সদস্য kind=income নভেম্বর → চলতি মাসে জোর করা হয় (month=১২)', memIncNov.j.month === NOW_M && memIncNov.j.ledger.length === 1 && sum(memIncNov.j.ledger, 'income') === 200, JSON.stringify({ m: memIncNov.j.month, n: memIncNov.j.ledger.length }));
  const memExpDec = await req(`/api/ledger?month=${NOW_M}&year=${NOW_Y}&kind=expense`, {}, memTok);
  check('সদস্য kind=expense ডিসেম্বর → ১টি ব্যয় (১০০)', memExpDec.j.ledger.length === 1 && sum(memExpDec.j.ledger, 'expense') === 100, JSON.stringify(memExpDec.j.ledger));

  // 6. এডমিন: আগের মতো যেকোনো মাসের দুই ধরনই
  const admNov = await req('/api/ledger?month=11&year=2026', {}, adminTok);
  check('এডমিন নভেম্বর (kind ছাড়া) → আয় ১১টি + ব্যয় ২টি', admNov.j.ledger.filter((r) => r.kind === 'income').length === 11 && admNov.j.ledger.filter((r) => r.kind === 'expense').length === 2, JSON.stringify({ inc: admNov.j.ledger.filter((r) => r.kind === 'income').length, exp: admNov.j.ledger.filter((r) => r.kind === 'expense').length }));
  check('এডমিন নভেম্বরের মোট: আয় ৩৩০০, ব্যয় ৩৫৫০', sum(admNov.j.ledger, 'income') === 3300 && sum(admNov.j.ledger, 'expense') === 3550);
  const admIncNov = await req('/api/ledger?month=11&year=2026&kind=income', {}, adminTok);
  check('এডমিন kind=income নভেম্বর → ১১টি আয়', admIncNov.j.ledger.length === 11, 'got ' + admIncNov.j.ledger.length);

  // 7. অবৈধ মাস চাইলে চলতি মাসে ফিরে যায় (দুই ধরনই চলতি মাস)
  const bad = await req('/api/ledger?month=13&year=2026', {}, memTok);
  check('অবৈধ মাস (১৩) চাইলে month চলতি মাস হয়', bad.j.month === NOW_M && bad.j.year === NOW_Y, JSON.stringify({ m: bad.j.month, y: bad.j.year }));

  // ============ 8. ড্যাশবোর্ড: সাম্প্রতিক ব্যয় সব মাস থেকে, আয় শুধু চলতি মাস ============
  const dash = await req('/api/dashboard', {}, memTok);
  check('সদস্যের ড্যাশবোর্ডে সাম্প্রতিক ব্যয়ে নভেম্বরের ইমাম বেতন আছে', (dash.j.recent_expense || []).some((r) => r.category === 'ইমাম সাহেবের বেতন' && Number(r.amount) === 3000), JSON.stringify((dash.j.recent_expense || []).map((r) => [r.category, r.amount])));
  check('সদস্যের ড্যাশবোর্ডে সাম্প্রতিক ব্যয়ে ডিসেম্বরের ১০০-ও আছে', (dash.j.recent_expense || []).some((r) => Number(r.amount) === 100 && r.month === NOW_M), JSON.stringify((dash.j.recent_expense || []).map((r) => [r.month, r.amount])));
  check('সদস্যের ড্যাশবোর্ডে সাম্প্রতিক আয়ে নভেম্বরের কিছু নেই', !(dash.j.recent_income || []).some((r) => r.month === 11), JSON.stringify((dash.j.recent_income || []).map((r) => r.month)));
  check('সদস্যের ড্যাশবোর্ডে সাম্প্রতিক আয়ে ডিসেম্বরের ২০০ আছে', (dash.j.recent_income || []).some((r) => Number(r.amount) === 200 && r.month === NOW_M), JSON.stringify(dash.j.recent_income));

  // ============ 9. ফ্রন্টএন্ড: নোটে চলতি মাস বনাম অনুরোধ করা মাস ============
  const appjs = await req('/app.js');
  check('app.js-এ আয়ের নোটে run_month/run_year ব্যবহার হয়', appjs.text.includes('j.run_month') && appjs.text.includes('j.run_year'), 'run_month নেই');
  check('app.js-এ ব্যয়ের নোটে অনুরোধ করা মাস (j.month) দেখায়', appjs.text.includes("ব্যয়ের হিসাব (' + MONTHS[j.month - 1]"), 'ব্যয়ের নোট নেই');

  // ============ 10. রিগ্রেশন ============
  const lm = await req('/api/last-month', {}, adminTok);
  check('গত মাসের হিসাব লগইন লাগে (আয় ৩৩০০, ব্যয় ৩৫৫০)', lm.status === 200 && lm.j.income === 3300 && lm.j.expense === 3550, JSON.stringify(lm.j));
  const mem = await req('/api/members', {}, adminTok);
  check('সদস্য ৮৬ জন (৮৫ সিড + নতুন লোক; Sohel সিড সারি দাবি করেছেন)', mem.j.members.length === 86, 'got ' + mem.j.members.length);
  await srv.migrateV13();
  const mem2 = await req('/api/members', {}, adminTok);
  check('মার্জ মাইগ্রেশন আবার চালালে কিছুই বদলায় না', mem2.j.members.length === 86, 'got ' + mem2.j.members.length);
  const duesNov = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const byName = Object.fromEntries(duesNov.j.payers.map((p) => [p.name, p]));
  check('নভেম্বর: শাফায়েত মাসে মোট ৫০০ (০০ নয়)', byName['শাফায়েত আলম'] && byName['শাফায়েত আলম'].month_total === 500, JSON.stringify(byName['শাফায়েত আলম']));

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
