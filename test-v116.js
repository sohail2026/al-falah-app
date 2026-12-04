// v1.16 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v116.js
// মালিকের অভিযোগ (২০২৬-১২-০৪ ~১৭:৩৩): ডিসেম্বরে ৮ জন চাঁদা দিয়েছে,
// কিন্তু হোমের "এই মাসে চাঁদা (পরিশোধ / মোট)" কার্ডে দেখায় ২ / ২২ জন।
// কারণ: ড্যাশবোর্ড শুধু dues টেবিলের পরিশোধ সারি গুনতো, আর চাঁদার পাতা
// চাঁদা + লেজার আয় মিলিয়ে গুনতো। লেজার থেকে দেওয়া টাকা (এমদাদুল ও
// হারুনের ডিসেম্বরের জমা, আর ০৪/১২/২০২৬-এর ৫টি নতুন জমা) হোমের গোনায়
// আসতো না।
// *** v1.17-এর সংশোধন (২০২৬-১২-০৪): v1.16-এর "হোম = চাঁদার পাতা
// (চাঁদা + লেজার)" ধারণাটাই ভুল ছিল — মালিকের দুই ধাপের হিসাবে হোমের
// গোনা ফাইনাল আয়ের (লেজার) ধাপটাই গুনে। তাই এই ফাইলের "হোমের গোনা =
// চাঁদার পাতার গোনা" দাবিগুলো v1.17-এ বদলে দেওয়া হয়েছে: হোমের গোনা =
// ফাইনাল লেজারের গোনা; চাঁদার পাতার গোনা তার চেয়ে বেশি হতে পারে
// (dues-শুধু জমা, বা ফাইনালে অর্ধেক লেখা জমা)। বিস্তারিত test-v117.js-এ।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');

const PORT = 3470;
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

  // শুরুর অবস্থা — সিডে এই মাসে কেউ পরিশোধ নয় (হোমের বেসলাইন)
  const baseDash = await req('/api/dashboard', {}, adminTok);
  const basePaid0 = baseDash.j.payers_paid;
  const baseTotal0 = baseDash.j.payers_total;
  check('শুরুতে হোমে এই মাসে কেউ পরিশোধ নয়', basePaid0 === 0, 'got ' + basePaid0);

  // হোম আর ফাইনাল লেজারের গোনা মেলানোর হেল্পার (v1.17: হোম ফাইনাল
  // আয়ের ধাপটাই গুনে — চাঁদার পাতার গোনা তার চেয়ে বেশি হতে পারে)
  async function agreement(label) {
    const d = await req('/api/dashboard', {}, adminTok);
    const dues = await req(`/api/dues?month=${M}&year=${Y}`, {}, adminTok);
    const led = await req(`/api/ledger?kind=income&month=${M}&year=${Y}`, {}, adminTok);
    const sums = {};
    for (const r of (led.j.ledger || [])) {
      if (!r.person_name) continue;
      sums[r.person_name] = (sums[r.person_name] || 0) + Number(r.amount);
    }
    const testPeople = [['ভি১১৬ ক', 100], ['ভি১১৬ খ', 100], ['ভি১১৬ গ', 200], ['ভি১১৬ ঘ', 100], ['ভি১১৬ ঙ', 100], ['ভি১১৬ চ', 100]];
    const ledgerPaid = testPeople.filter(([name, amt]) => (sums[name] || 0) >= amt).length;
    check(`${label}: হোমের পরিশোধ = ফাইনাল লেজারের পরিশোধ`, d.j.payers_paid === basePaid0 + ledgerPaid, `home ${d.j.payers_paid} vs ledger ${basePaid0 + ledgerPaid}`);
    check(`${label}: হোমের মোট = চাঁদার পাতার চাঁদাদাতা`, d.j.payers_total === (dues.j.payers || []).length, `home ${d.j.payers_total} vs page ${(dues.j.payers || []).length}`);
    return { d, dues };
  }
  function payerFrom(dues, id) {
    return (dues.j.payers || []).find((p) => p.user_id === id);
  }

  // 2. শুরুর অবস্থা — হোমের গোনা ফাইনাল লেজারের গোনার সমান
  const base = await agreement('শুরুতে');
  const basePaid = base.d.j.payers_paid;
  const baseTotal = base.d.j.payers_total;

  // 3. ৬ জন নতুন চাঁদাদাতা (লাইভের ৮/২২ কেসের ছোট নমুনা)
  const people = [
    ['ভি১১৬ ক', '01710000120', 100], // dues টেবিলে দেবে
    ['ভি১১৬ খ', '01710000121', 100], // লেজারে দেবে (এমদাদুল/হারুনের কেস)
    ['ভি১১৬ গ', '01710000122', 200], // দুটো মিলিয়ে দেবে
    ['ভি১১৬ ঘ', '01710000123', 100], // আংশিক দেবে (অংকের কম)
    ['ভি১১৬ ঙ', '01710000124', 100], // কিছু দেবে না
    ['ভি১১৬ চ', '01710000125', 100], // যাচাই বাকি জমা দেবে
  ];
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
  // ক: dues টেবিলে ১০০ (এডমিন লিখলে সরাসরি পরিশোধ)
  const payA = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৬ ক'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, adminTok);
  check('ক: dues টেবিলে ৳১০০ জমা হয় (পরিশোধ)', payA.status === 200 && payA.j.payment && payA.j.payment.status === 'পরিশোধ', JSON.stringify(payA.j));
  // খ: শুধু লেজারে ১০০ (এমদাদুল/হারুন + ০৪/১২-এর ৫ জমার কেস)
  const ledB = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৬ খ', amount: 100, entry_date: DATE_IN_MONTH, note: 'v116' }) }, adminTok);
  check('খ: লেজারে ৳১০০ জমা হয়', ledB.status === 200 && ledB.j.entry && ledB.j.entry.id, JSON.stringify(ledB.j));
  // গ: dues ১০০ + লেজার ১০০ = ২০০ (মাসিক অংক ২০০)
  const payC = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৬ গ'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, adminTok);
  check('গ: dues টেবিলে ৳১০০ জমা হয়', payC.status === 200 && payC.j.payment && payC.j.payment.id, JSON.stringify(payC.j));
  const ledC = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৬ গ', amount: 100, entry_date: DATE_IN_MONTH, note: 'v116' }) }, adminTok);
  check('গ: লেজারে ৳১০০ জমা হয়', ledC.status === 200 && ledC.j.entry && ledC.j.entry.id, JSON.stringify(ledC.j));
  // ঘ: লেজারে ৫০ (অংক ১০০ — আংশিক)
  const ledD = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৬ ঘ', amount: 50, entry_date: DATE_IN_MONTH, note: 'v116' }) }, adminTok);
  check('ঘ: লেজারে ৳৫০ জমা হয় (আংশিক)', ledD.status === 200 && ledD.j.entry && ledD.j.entry.id, JSON.stringify(ledD.j));
  // ঙ: কিছু দেয় না
  // চ: নিজে জমা দেয় — এডমিন নয়, তাই যাচাই বাকি
  const payF = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: ids['ভি১১৬ চ'], month: M, year: Y, amount: 100, method: 'হাতে ক্যাশ', trxid: '', entry_date: DATE_IN_MONTH }) }, toks['ভি১১৬ চ']);
  check('চ: নিজে জমা দিলে যাচাই বাকি হয়', payF.status === 200 && payF.j.payment && payF.j.payment.status === 'যাচাই বাকি', JSON.stringify(payF.j));

  // 5. জমার পর — হোমে শুধু ফাইনাল আয়ের ১ জন (খ); চাঁদার পাতায় ৩ জন (ক, খ, গ)
  const after = await agreement('জমার পর');
  check('জমার পর হোমে পরিশোধ ১ বেড়েছে (খ — শুধু ফাইনাল আয়)', after.d.j.payers_paid === basePaid + 1, `got ${after.d.j.payers_paid}, base ${basePaid}`);
  check('জমার পর হোমে মোট ৬ বেড়েছে', after.d.j.payers_total === baseTotal + 6, `got ${after.d.j.payers_total}, base ${baseTotal}`);
  const pa = payerFrom(after.dues, ids['ভি১১৬ ক']);
  const pb = payerFrom(after.dues, ids['ভি১১৬ খ']);
  const pc = payerFrom(after.dues, ids['ভি১১৬ গ']);
  const pd = payerFrom(after.dues, ids['ভি১১৬ ঘ']);
  const pe = payerFrom(after.dues, ids['ভি১১৬ ঙ']);
  const pf = payerFrom(after.dues, ids['ভি১১৬ চ']);
  check('ক: চাঁদার পাতায় পরিশোধ (মোট ১০০)', !!pa && pa.status === 'পরিশোধ' && Number(pa.month_total) === 100, JSON.stringify(pa && { s: pa.status, mt: pa.month_total }));
  check('খ: চাঁদার পাতায় পরিশোধ — শুধু লেজারের ১০০-তেই (লাইভের কেস)', !!pb && pb.status === 'পরিশোধ' && Number(pb.month_total) === 100, JSON.stringify(pb && { s: pb.status, mt: pb.month_total }));
  check('গ: চাঁদার পাতায় পরিশোধ — dues ১০০ + লেজার ১০০ = ২০০', !!pc && pc.status === 'পরিশোধ' && Number(pc.month_total) === 200, JSON.stringify(pc && { s: pc.status, mt: pc.month_total }));
  check('ঘ: আংশিক (৫০ < ১০০) — পরিশোধ নয়', !!pd && pd.status === 'আংশিক' && Number(pd.month_total) === 50, JSON.stringify(pd && { s: pd.status, mt: pd.month_total }));
  check('ঙ: কিছু দেয়নি — বাকি', !!pe && pe.status === 'বাকি' && Number(pe.month_total) === 0, JSON.stringify(pe && { s: pe.status, mt: pe.month_total }));
  check('চ: যাচাই বাকি — পরিশোধ নয় (মোট ০)', !!pf && pf.status === 'যাচাই বাকি' && Number(pf.month_total) === 0, JSON.stringify(pf && { s: pf.status, mt: pf.month_total }));

  // 6. মাস আলাদা থাকে — আগের মাসে দিলে চলতি মাসের গোনা বদলায় না
  const ledPrev = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'মাসিক চাঁদা', person_name: 'ভি১১৬ ঙ', amount: 100, entry_date: DATE_PREV_MONTH, note: 'v116' }) }, adminTok);
  check('ঙ: আগের মাসে লেজারে ৳১০০ জমা হয়', ledPrev.status === 200 && ledPrev.j.entry && ledPrev.j.entry.id, JSON.stringify(ledPrev.j));
  const prevDues = await req(`/api/dues?month=${PREV.m}&year=${PREV.y}`, {}, adminTok);
  const pePrev = payerFrom(prevDues, ids['ভি১১৬ ঙ']);
  check('ঙ: আগের মাসের পাতায় পরিশোধ', !!pePrev && pePrev.status === 'পরিশোধ' && Number(pePrev.month_total) === 100, JSON.stringify(pePrev && { s: pePrev.status, mt: pePrev.month_total }));
  const afterPrev = await agreement('আগের মাসের জমার পরেও');
  check('আগের মাসের জমায় চলতি মাসের হোমের গোনা বদলায় না', afterPrev.d.j.payers_paid === basePaid + 1, `got ${afterPrev.d.j.payers_paid}`);
  const peNow = payerFrom(afterPrev.dues, ids['ভি১১৬ ঙ']);
  check('ঙ: চলতি মাসের পাতায় এখনো বাকি', !!peNow && peNow.status === 'বাকি', JSON.stringify(peNow && peNow.status));

  // 7. সোর্স চেক — একটাই হেল্পার, দুই জায়গায়
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  check('monthPayerPaid হেল্পার আছে', srvSrc.includes('async function monthPayerPaid(month, year)'), '');
  check('হেল্পার চাঁদা + লেজার মিলিয়ে হিসাব করে (monthTotals ব্যবহার)', srvSrc.slice(srvSrc.indexOf('async function monthPayerPaid')).includes('const mt = await monthTotals(month, year);'), '');
  check('হেল্পার মাসিক অংক পুরো হলে পরিশোধ ধরে', srvSrc.slice(srvSrc.indexOf('async function monthPayerPaid')).includes('>= due) paid.add(p.id)'), '');
  const dashFn = srvSrc.slice(srvSrc.indexOf("app.get('/api/dashboard'"), srvSrc.indexOf("app.get('/api/dashboard'") + 4000);
  check('ড্যাশবোর্ড monthPayerPaidFinal ব্যবহার করে (v1.17: ফাইনাল আয়ের ধাপ)', dashFn.includes('await monthPayerPaidFinal(m, y)'), '');
  check('ড্যাশবোর্ড আর চাঁদা+লেজার মিলিয়ে গুনে না', !dashFn.includes('await monthPayerPaid(m, y)'), '');
  check('ড্যাশবোর্ড paid সেটের আকার দেখায়', dashFn.includes('payers_paid: paidSet.size'), '');
  check('ড্যাশবোর্ডে পুরনো dues-শুধু গোনা আর নেই', !srvSrc.includes("COUNT(DISTINCT user_id) c FROM dues"), '');
  const duesFn = srvSrc.slice(srvSrc.indexOf("app.get('/api/dues'"), srvSrc.indexOf("app.get('/api/dues'") + 3500);
  check('চাঁদার এন্ডপয়েন্ট monthPayerPaid ব্যবহার করে', duesFn.includes('await monthPayerPaid(month, year)'), '');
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
