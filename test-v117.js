// v1.17 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v117.js
// মালিকের অভিযোগ (২০২৬-১২-০৪ ~১৭:৪৮): "এখন আমি ফাইনাল লিখিনি তাও তুমি
// কেন ৯ জন সামনে দেখালা" — হোমে ৯ জন দেখানো ভুল ছিল। মালিকের দুই ধাপের
// হিসাব: প্রথমে কেউ টাকা দিলে এডমিন যাচাই করে চাঁদার হিসাবে (dues টেবিল)
// লেখে, পরে আবার যাচাই করে ফাইনাল আয়ের লেজারে চাঁদা উল্লেখ করে লেখে।
// অ্যাডমিন প্যানেলের হিসাব (৮ জন) ফাইনাল আয়ের ধাপটাই গুনে — সভাপতির
// নিজের ডিসেম্বরের ৳৫০০ চাঁদার হিসাবে লেখা আছে, ফাইনাল আয়ে এখনো লেখা
// হয়নি, তাই সে ৯ম জন হিসেবে হোমে আসা উচিত নয়। v1.16-এর ভুল ছিল
// চাঁদা + লেজার মিলিয়ে গোনা (৯ জন) — ঠিক করা হয়েছে: হোমের
// "এই মাসে চাঁদা (পরিশোধ / মোট)" এখন শুধু ফাইনাল আয় (লেজার) গুনে
// (monthPayerPaidFinal)। চাঁদার পাতা আগের মতোই চাঁদা + লেজার মিলিয়ে
// গুনে (monthPayerPaid) — সেখানে ৯ জন পরিশোধ দেখানোই ঠিক।
// পরীক্ষা: dues টেবিলে শুধু দেওয়া (হোমে গোনায় আসে না — লাইভের সভাপতির
// কেস), শুধু লেজারে দেওয়া (হোমে আসে), দুটো মিলিয়ে দেওয়া (হোমে আসে),
// আংশিক লেজার জমা (আসে না), কিছু না দেওয়া (আসে না), যাচাই বাকি জমা
// (আসে না) — সব ক্ষেত্রেই হোমের গোনা = ফাইনাল লেজারের গোনা, আর চাঁদার
// পাতার গোনা তার চেয়ে বেশি হতে পারে (dues-শুধু জমা)।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');

const PORT = 3471;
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

// ড্যাশবোর্ড সবসময় চলতি মাসের হিসাব দেয় — পরীক্ষার জমাও চলতি মাসেই
const NOW = new Date();
const M = NOW.getMonth() + 1, Y = NOW.getFullYear();
const DATE_IN_MONTH = `${Y}-${String(M).padStart(2, '0')}-04`;
const PREV = M === 1 ? { m: 12, y: Y - 1 } : { m: M - 1, y: Y };
const DATE_PREV_MONTH = `${PREV.y}-${String(PREV.m).padStart(2, '0')}-05`;

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;

  // হোমের গোনা ফাইনাল লেজারের গোনার সমান কি না — ফাইনাল আয়ের লেজার
  // থেকেই সরাসরি গুনে দেখি (অ্যাডমিন প্যানেলের হিসাবে যেমন দেখায়)
  const people = [
    ['ভি১১৭ ক', '01710000220', 100], // শুধু dues টেবিলে দেবে (লাইভের সভাপতির কেস)
    ['ভি১১৭ খ', '01710000221', 100], // শুধু লেজারে দেবে
    ['ভি১১৭ গ', '01710000222', 200], // dues ১০০ + লেজার ১০০ — মোট পুরো, কিন্তু ফাইনালে অর্ধেক
    ['ভি১১৭ ঘ', '01710000223', 100], // লেজারে আংশিক দেবে (৫০)
    ['ভি১১৭ ঙ', '01710000224', 100], // কিছু দেবে না
    ['ভি১১৭ চ', '01710000225', 100], // নিজে জমা দেবে — যাচাই বাকি
    ['ভি১১৭ ছ', '01710000226', 100], // dues ১০০ + লেজার ১০০ — ফাইনালে পুরো অংক
  ];
  async function ledgerPaidCount() {
    const l = await req(`/api/ledger?kind=income&month=${M}&year=${Y}`, {}, adminTok);
    const sums = {};
    for (const r of (l.j.ledger || [])) {
      if (!r.person_name) continue;
      sums[r.person_name] = (sums[r.person_name] || 0) + Number(r.amount);
    }
    let n = 0;
    for (const [name, , amt] of people) if ((sums[name] || 0) >= amt) n++;
    return n;
  }
  async function homeVsLedger(label) {
    const d = await req('/api/dashboard', {}, adminTok);
    const n = await ledgerPaidCount();
    check(`${label}: হোমের পরিশোধ = ফাইনাল লেজারের পরিশোধ`, d.j.payers_paid === n, `home ${d.j.payers_paid} vs ledger ${n}`);
    return d;
  }
  function payerFrom(dues, id) {
    return (dues.j.payers || []).find((p) => p.user_id === id);
  }

  // 2. শুরুর অবস্থা — হোমে এই মাসে কেউ পরিশোধ নয়
  const base = await req('/api/dashboard', {}, adminTok);
  const basePaid = base.j.payers_paid;
  const baseTotal = base.j.payers_total;
  check('শুরুতে হোমে এই মাসে কেউ পরিশোধ নয়', basePaid === 0, 'got ' + basePaid);
  check('শুরুতে হোম = ফাইনাল লেজার', (await ledgerPaidCount()) === basePaid, '');

  // 3. ৭ জন নতুন চাঁদাদাতা
  const ids = {};
  const toks = {};
  for (const [name, phone, amt] of people) {
    const u = await registerUser(phone, name, phone, '1111');
    ids[name] = u.user.id;
    toks[name] = u.token;
    const mk = await req(`/api/admin/payers/${u.user.id}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: amt }) }, adminTok);
    check(`${name} চাঁদাদাতা (মাসিক ৳${amt})`, mk.status === 200 && mk.j.user.monthly_payer === true && Number(mk.j.user.monthly_amount) === amt, JSON.stringify(mk.j));
  }

  // 4. জমা দেওয়া (সব চলতি মাসে)
  // ক: শুধু dues টেবিলে ১০০ (এডমিন লিখলে সরাসরি পরিশোধ) — ফাইনাল আয়ে নেই
  const payA = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৭ ক'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, adminTok);
  check('ক: dues টেবিলে ৳১০০ জমা হয় (পরিশোধ)', payA.status === 200 && payA.j.payment && payA.j.payment.status === 'পরিশোধ', JSON.stringify(payA.j));
  // খ: শুধু লেজারে ১০০ (ফাইনাল আয়ে লেখা)
  const ledB = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৭ খ', amount: 100, entry_date: DATE_IN_MONTH, note: 'v117' }) }, adminTok);
  check('খ: লেজারে ৳১০০ জমা হয়', ledB.status === 200 && ledB.j.entry && ledB.j.entry.id, JSON.stringify(ledB.j));
  // গ: dues ১০০ + লেজার ১০০ = ২০০ (মাসিক অংক ২০০)
  const payC = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৭ গ'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, adminTok);
  check('গ: dues টেবিলে ৳১০০ জমা হয়', payC.status === 200 && payC.j.payment && payC.j.payment.id, JSON.stringify(payC.j));
  const ledC = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৭ গ', amount: 100, entry_date: DATE_IN_MONTH, note: 'v117' }) }, adminTok);
  check('গ: লেজারে ৳১০০ জমা হয়', ledC.status === 200 && ledC.j.entry && ledC.j.entry.id, JSON.stringify(ledC.j));
  // ঘ: লেজারে ৫০ (অংক ১০০ — আংশিক)
  const ledD = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৭ ঘ', amount: 50, entry_date: DATE_IN_MONTH, note: 'v117' }) }, adminTok);
  check('ঘ: লেজারে ৳৫০ জমা হয় (আংশিক)', ledD.status === 200 && ledD.j.entry && ledD.j.entry.id, JSON.stringify(ledD.j));
  // ঙ: কিছু দেয় না
  // চ: নিজে জমা দেয় — এডমিন নয়, তাই যাচাই বাকি
  const payF = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৭ চ'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, toks['ভি১১৭ চ']);
  check('চ: নিজে জমা দিলে যাচাই বাকি হয়', payF.status === 200 && payF.j.payment && payF.j.payment.status === 'যাচাই বাকি', JSON.stringify(payF.j));
  // ছ: dues ১০০ + লেজার ১০০ (মাসিক অংক ১০০ — ফাইনালে পুরো অংক লেখা)
  const payG = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৭ ছ'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, adminTok);
  check('ছ: dues টেবিলে ৳১০০ জমা হয়', payG.status === 200 && payG.j.payment && payG.j.payment.id, JSON.stringify(payG.j));
  const ledG = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৭ ছ', amount: 100, entry_date: DATE_IN_MONTH, note: 'v117' }) }, adminTok);
  check('ছ: লেজারে ৳১০০ জমা হয়', ledG.status === 200 && ledG.j.entry && ledG.j.entry.id, JSON.stringify(ledG.j));

  // 5. জমার পর — হোমে শুধু ফাইনাল আয়ের ২ জন (খ, ছ); চাঁদার পাতায় ৪ জন (ক, খ, গ, ছ)
  const afterD = await homeVsLedger('জমার পর');
  check('জমার পর হোমে পরিশোধ ২ বেড়েছে (খ, ছ — শুধু ফাইনাল আয়)', afterD.j.payers_paid === basePaid + 2, `got ${afterD.j.payers_paid}, base ${basePaid}`);
  check('জমার পর হোমে মোট ৭ বেড়েছে', afterD.j.payers_total === baseTotal + 7, `got ${afterD.j.payers_total}, base ${baseTotal}`);
  const dues = await req(`/api/dues?month=${M}&year=${Y}`, {}, adminTok);
  const paidOnPage = (dues.j.payers || []).filter((p) => p.status === 'পরিশোধ').length;
  check('চাঁদার পাতায় পরিশোধ ৪ জন (ক, খ, গ, ছ — চাঁদা + লেজার মিলিয়ে)', paidOnPage === 4, `got ${paidOnPage}`);
  check('হোমের গোনা চাঁদার পাতার চেয়ে ২ কম — dues-শুধু জমা (ক) আর ফাইনালে অর্ধেক লেখা (গ) হোমে আসে না', afterD.j.payers_paid === paidOnPage - 2, `home ${afterD.j.payers_paid} vs page ${paidOnPage}`);
  const pa = payerFrom(dues, ids['ভি১১৭ ক']);
  const pb = payerFrom(dues, ids['ভি১১৭ খ']);
  const pc = payerFrom(dues, ids['ভি১১৭ গ']);
  const pd = payerFrom(dues, ids['ভি১১৭ ঘ']);
  const pe = payerFrom(dues, ids['ভি১১৭ ঙ']);
  const pf = payerFrom(dues, ids['ভি১১৭ চ']);
  const pg = payerFrom(dues, ids['ভি১১৭ ছ']);
  check('ক: চাঁদার পাতায় পরিশোধ — কিন্তু ফাইনাল আয়ে নেই, তাই হোমে গোনায় আসে না (লাইভের সভাপতির কেস)', !!pa && pa.status === 'পরিশোধ' && Number(pa.month_total) === 100, JSON.stringify(pa && { s: pa.status, mt: pa.month_total }));
  check('খ: চাঁদার পাতায় পরিশোধ — শুধু লেজারের ১০০-তেই, হোমেও গোনায় আসে', !!pb && pb.status === 'পরিশোধ' && Number(pb.month_total) === 100, JSON.stringify(pb && { s: pb.status, mt: pb.month_total }));
  check('গ: চাঁদার পাতায় পরিশোধ (মোট ২০০) — কিন্তু লেজারে মাত্র ১০০, ফাইনাল লেখা অসম্পূর্ণ তাই হোমে আসে না', !!pc && pc.status === 'পরিশোধ' && Number(pc.month_total) === 200, JSON.stringify(pc && { s: pc.status, mt: pc.month_total }));
  check('ঘ: আংশিক (৫০ < ১০০) — পরিশোধ নয়, হোমেও আসে না', !!pd && pd.status === 'আংশিক' && Number(pd.month_total) === 50, JSON.stringify(pd && { s: pd.status, mt: pd.month_total }));
  check('ঙ: কিছু দেয়নি — বাকি', !!pe && pe.status === 'বাকি' && Number(pe.month_total) === 0, JSON.stringify(pe && { s: pe.status, mt: pe.month_total }));
  check('চ: যাচাই বাকি — পরিশোধ নয় (মোট ০), হোমেও আসে না', !!pf && pf.status === 'যাচাই বাকি' && Number(pf.month_total) === 0, JSON.stringify(pf && { s: pf.status, mt: pf.month_total }));
  check('ছ: চাঁদার পাতায় পরিশোধ — লেজারে পুরো ৳১০০ লেখা, তাই হোমেও গোনায় আসে', !!pg && pg.status === 'পরিশোধ' && Number(pg.month_total) === 200, JSON.stringify(pg && { s: pg.status, mt: pg.month_total }));

  // 6. মাস আলাদা থাকে — আগের মাসে লেজারে দিলে চলতি মাসের হোমের গোনা বদলায় না
  const ledPrev = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৭ ঙ', amount: 100, entry_date: DATE_PREV_MONTH, note: 'v117' }) }, adminTok);
  check('ঙ: আগের মাসে লেজারে ৳১০০ জমা হয়', ledPrev.status === 200 && ledPrev.j.entry && ledPrev.j.entry.id, JSON.stringify(ledPrev.j));
  const prevDues = await req(`/api/dues?month=${PREV.m}&year=${PREV.y}`, {}, adminTok);
  const pePrev = payerFrom(prevDues, ids['ভি১১৭ ঙ']);
  check('ঙ: আগের মাসের পাতায় পরিশোধ', !!pePrev && pePrev.status === 'পরিশোধ' && Number(pePrev.month_total) === 100, JSON.stringify(pePrev && { s: pePrev.status, mt: pePrev.month_total }));
  const afterPrev = await homeVsLedger('আগের মাসের জমার পরেও');
  check('আগের মাসের লেজার জমায় চলতি মাসের হোমের গোনা বদলায় না', afterPrev.j.payers_paid === basePaid + 2, `got ${afterPrev.j.payers_paid}`);
  const peNow = payerFrom(await req(`/api/dues?month=${M}&year=${Y}`, {}, adminTok), ids['ভি১১৭ ঙ']);
  check('ঙ: চলতি মাসের পাতায় এখনো বাকি', !!peNow && peNow.status === 'বাকি', JSON.stringify(peNow && peNow.status));

  // 7. সোর্স চেক — ফাইনাল হেল্পার, ড্যাশবোর্ডে সেটা; চাঁদার পাতায় আগেরটাই
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  check('monthPayerPaidFinal হেল্পার আছে', srvSrc.includes('async function monthPayerPaidFinal(month, year)'), '');
  check('ফাইনাল হেল্পার শুধু লেজার আয় গুনে', srvSrc.slice(srvSrc.indexOf('async function monthPayerPaidFinal')).includes("FROM ledger WHERE kind='income'"), '');
  check('ফাইনাল হেল্পার dues টেবিল গুনে না', !srvSrc.slice(srvSrc.indexOf('async function monthPayerPaidFinal'), srvSrc.indexOf('async function monthPayerPaidFinal') + 1500).includes('FROM dues'), '');
  check('ফাইনাল হেল্পার মাসিক অংক পুরো হলে পরিশোধ ধরে', srvSrc.slice(srvSrc.indexOf('async function monthPayerPaidFinal')).includes('>= due) paid.add(p.id)'), '');
  const dashFn = srvSrc.slice(srvSrc.indexOf("app.get('/api/dashboard'"), srvSrc.indexOf("app.get('/api/dashboard'") + 4000);
  check('ড্যাশবোর্ড monthPayerPaidFinal ব্যবহার করে', dashFn.includes('await monthPayerPaidFinal(m, y)'), '');
  check('ড্যাশবোর্ড আর চাঁদা+লেজার মিলিয়ে গুনে না', !dashFn.includes('await monthPayerPaid(m, y)'), '');
  check('ড্যাশবোর্ড paid সেটের আকার দেখায়', dashFn.includes('payers_paid: paidSet.size'), '');
  const duesFn = srvSrc.slice(srvSrc.indexOf("app.get('/api/dues'"), srvSrc.indexOf("app.get('/api/dues'") + 3500);
  check('চাঁদার এন্ডপয়েন্ট আগের মতোই monthPayerPaid (চাঁদা + লেজার) ব্যবহার করে', duesFn.includes('await monthPayerPaid(month, year)'), '');
  check('চাঁদার পাতার পরিশোধ হেল্পারের সেট থেকেই আসে', duesFn.includes('if (mt.paid.has(p.id)) status ='), '');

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
