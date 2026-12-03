// v1.3 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v13.js
// test-v12.js থেকে আলাদা: server.js সরাসরি require করা হয়, যাতে merge migration
// (migrateV13) সরাসরি ডাকা যায় — সাবপ্রসেসে রিস্টার্ট দিলে pg-mem ডাটা হারিয়ে যেতো।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');

const PORT = 3459;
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
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // ============ 1. মার্জ মাইগ্রেশন (লাইভ অবস্থার পুনরাবৃত্তি) ============
  // মালিক Latin নামে রেজিস্টার করেছেন (প্রথম ব্যবহারকারী = Super Admin, নতুন সারি)
  const latin = await registerUser('01966689599', 'Tahsan Ahmad Sohel', '01966689599', '6633');
  check('Latin নামে রেজিস্টার → Super Admin', latin.user.role === 'super_admin', JSON.stringify(latin.user));
  const latinTok = latin.token;
  let mem = await req('/api/members', {}, latinTok);
  check('মার্জের আগে সদস্য ৮৬ জন (৮৫ সিড + Latin)', mem.j.members.length === 86, 'got ' + mem.j.members.length);
  const latinRow = mem.j.members.find((m) => m.name === 'Tahsan Ahmad Sohel');
  const bnRowBefore = mem.j.members.find((m) => m.name === 'তাহসান আহমেদ সোহেল');
  check('বাংলা সিড সারি এখনো খালি (ফোন নেই)', bnRowBefore && !bnRowBefore.phone, JSON.stringify(bnRowBefore));
  // Latin এডমিন নিজের নামে চাঁদা + লেজার এন্ট্রি করেন (রেফারেন্স ঘোরানোর পরীক্ষার জন্য)
  await srv.query(`UPDATE users SET photo=$1 WHERE id=$2`, ['data:test-photo', latinRow.id]);
  const pay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 500, method: 'হাতে ক্যাশ', entry_date: '2026-12-01' }) }, latinTok);
  check('Latin এডমিনের চাঁদা জমা হয় (পরিশোধ)', pay.status === 200 && pay.j.payment.status === 'পরিশোধ', JSON.stringify(pay.j));
  const led = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'expense', category: 'বিদ্যুৎ বিল', amount: 50, entry_date: '2026-12-01' }) }, latinTok);
  check('Latin এডমিনের লেজার এন্ট্রি হয়', led.status === 200, JSON.stringify(led.j));

  // মার্জ চালানো (সার্ভার রিস্টার্টের মতো)
  await srv.migrateV13();
  mem = await req('/api/members', {}, latinTok);
  check('মার্জের পর সদস্য আবার ৮৫ জন', mem.j.members.length === 85, 'got ' + mem.j.members.length);
  check('Latin সারি আর নেই', !mem.j.members.some((m) => m.name === 'Tahsan Ahmad Sohel'));
  const bn = mem.j.members.find((m) => m.name === 'তাহসান আহমেদ সোহেল');
  check('বাংলা সারিই এখন Super Admin', bn && bn.role === 'super_admin', JSON.stringify(bn));
  check('বাংলা সারিতে ফোন/লগইন এসেছে', bn && bn.phone === '01966689599' && bn.login_id === '01966689599', JSON.stringify(bn));
  check('বাংলা সারির পদ/ক্যাটাগরি আগের মতো (সভাপতি/কমিটি)', bn && bn.post === 'সভাপতি' && bn.category === 'কার্যনির্বাহী কমিটি', JSON.stringify(bn));
  check('বাংলা সারির মাসিক চাঁদা ফ্ল্যাগ আগের মতো', bn && bn.monthly_payer === true, JSON.stringify(bn));
  const bnPhoto = await srv.query(`SELECT photo FROM users WHERE id=$1`, [bn.id]);
  check('এডমিনের ছবি সিড সারিতে এসেছে', bnPhoto.rows[0].photo === 'data:test-photo', 'got ' + bnPhoto.rows[0].photo);
  // একই ফোন+PIN দিয়ে লগইন হয় (পুরনো সেশনও চলে)
  const lpAfter = await loginPin('01966689599', '6633');
  check('মার্জের পর একই ফোন+PIN দিয়ে লগইন হয়', lpAfter.status === 200 && !!lpAfter.j.token, JSON.stringify(lpAfter.j));
  const adminTok = lpAfter.j.token;
  const meOldTok = await req('/api/me', {}, latinTok);
  check('মার্জের আগের সেশনও চলে (নাম এখন বাংলা)', meOldTok.status === 200 && meOldTok.j.user.name === 'তাহসান আহমেদ সোহেল', JSON.stringify(meOldTok.j));
  // রেফারেন্স ঘুরেছে
  const duesAfter = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, adminTok);
  const payRow = (duesAfter.j.all_payments || []).find((x) => x.amount === 500 && x.method === 'হাতে ক্যাশ');
  check('চাঁদার জমা এখন বাংলা সারির id-তে', !!payRow && payRow.user_id === bn.id, JSON.stringify(payRow));
  const ledBy = await srv.query(`SELECT created_by FROM ledger WHERE amount=50 AND category='বিদ্যুৎ বিল'`);
  check('লেজার এন্ট্রির created_by এখন বাংলা সারির id', ledBy.rows.length === 1 && ledBy.rows[0].created_by === bn.id, JSON.stringify(ledBy.rows));
  const bnPayer = duesAfter.j.payers.find((p) => p.name === 'তাহসান আহমেদ সোহেল');
  check('বাংলা সারির মোটে চাঁদা ৫০০ গোনা হয়', bnPayer && bnPayer.month_total >= 500, JSON.stringify(bnPayer));
  // দ্বিতীয়বার চালালে কিছুই বদলায় না (idempotent)
  await srv.migrateV13();
  mem = await req('/api/members', {}, adminTok);
  check('দ্বিতীয়বার মার্জ চালালে কিছুই বদলায় না (৮৫ জনই)', mem.j.members.length === 85, 'got ' + mem.j.members.length);

  // ============ 2. মার্জ হবে না — বাংলা সারি আগেই দাবি করা থাকলে ============
  await srv.query(`INSERT INTO users (login_id, phone, name, role, pin_hash) VALUES ('01800000000','01800000000','Tahsan Ahmad Sohel','super_admin','x')`);
  await srv.migrateV13();
  mem = await req('/api/members', {}, adminTok);
  check('বাংলা সারি দাবি করা থাকলে মার্জ হয় না (Latin সারি থেকেই যায়)', mem.j.members.length === 86 && mem.j.members.some((m) => m.name === 'Tahsan Ahmad Sohel'), 'got ' + mem.j.members.length);
  const bnStill = mem.j.members.find((m) => m.name === 'তাহসান আহমেদ সোহেল');
  check('বাংলা সারির লগইন আগেরটাই আছে', bnStill && bnStill.login_id === '01966689599', JSON.stringify(bnStill));
  await srv.query(`DELETE FROM users WHERE login_id='01800000000'`);
  mem = await req('/api/members', {}, adminTok);
  check('পরীক্ষার Latin সারি মুছে ফেলার পর আবার ৮৫ জন', mem.j.members.length === 85, 'got ' + mem.j.members.length);

  // ============ 3. রেজিস্ট্রেশনে দাবি (claim) / প্রত্যাখ্যান ============
  const shaf = await registerUser('01712345679', 'শাফায়েত আলম', '01712345679', '3333');
  check('খালি সদস্যের নামে রেজিস্টার → সিড সারিই দাবি হয় (কমিটি)', shaf.user.role === 'committee' && shaf.user.category === 'কার্যনির্বাহী কমিটি', JSON.stringify(shaf.user));
  mem = await req('/api/members', {}, adminTok);
  check('দাবি করলে নতুন সারি হয় না (৮৫ জনই)', mem.j.members.length === 85, 'got ' + mem.j.members.length);
  check('শাফায়েত একটাই সারি', mem.j.members.filter((m) => m.name === 'শাফায়েত আলম').length === 1);
  const shafRow = mem.j.members.find((m) => m.name === 'শাফায়েত আলম');
  check('দাবি করলে পদ/মাসিক চাঁদা ফ্ল্যাগ থাকে', shafRow && shafRow.post === 'সাধারণ সম্পাদক' && shafRow.monthly_payer === true, JSON.stringify(shafRow));
  const dupName = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ login_id: '01799999999', name: 'শাফায়েত আলম', phone: '01799999999', pin: '4444' }) });
  check('দাবি করা নামে আবার রেজিস্টার হয় না (400)', dupName.status === 400 && /আগেই আছে/.test(dupName.j.error || ''), JSON.stringify(dupName.j));
  const hasan = await registerUser('01712345678', 'হাসান হায়দার', '01712345678', '2222');
  check('হাসান দাবি করে member হয়', hasan.user.role === 'member', JSON.stringify(hasan.user));
  const memTok = hasan.token;
  const comTok = shaf.token;
  const fresh = await registerUser('01700000001', 'নতুন লোক', '01700000001', '1111');
  check('তালিকার বাইরের নতুন নামে নতুন সারি হয় (member)', fresh.user.role === 'member', JSON.stringify(fresh.user));
  mem = await req('/api/members', {}, adminTok);
  check('নতুন লোকের পর সদস্য ৮৬ জন', mem.j.members.length === 86, 'got ' + mem.j.members.length);

  // ============ 4. প্রোফাইলের ভূমিকা (API + ফ্রন্টএন্ড) ============
  const meAdmin = await req('/api/me', {}, adminTok);
  check('Super Admin-এর /api/me role super_admin', meAdmin.j.user.role === 'super_admin', JSON.stringify(meAdmin.j.user));
  const hasanId = mem.j.members.find((m) => m.name === 'হাসান হায়দার').id;
  await req(`/api/admin/moderators/${hasanId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  const meMod = await req('/api/me', {}, memTok);
  check('মডারেটরের /api/me-তে is_moderator true', meMod.j.user.is_moderator === true, JSON.stringify(meMod.j.user));
  const meCom = await req('/api/me', {}, comTok);
  check('কমিটির /api/me role committee', meCom.j.user.role === 'committee' && meCom.j.user.is_moderator === false, JSON.stringify(meCom.j.user));
  const meNew = await req('/api/me', {}, fresh.token);
  check('সাধারণ সদস্যের /api/me role member', meNew.j.user.role === 'member', JSON.stringify(meNew.j.user));
  const appjs = await req('/app.js');
  check('app.js-এ একটাই roleLabel নিয়ম আছে', appjs.text.includes('function roleLabel') && appjs.text.includes("role === 'super_admin' ? 'Super Admin'"), 'roleLabel পাওয়া যায়নি');
  check('হেডার roleLabel ব্যবহার করে', appjs.text.includes('roleLabel(user)') && appjs.text.includes('roleLabel(me)'), 'হেডারে roleLabel নেই');
  check('প্রোফাইলে ভূমিকা লেখা দেখায় (ভূমিকা: ...)', appjs.text.includes('ভূমিকা:') && appjs.text.includes('roleLabel(me)'), 'প্রোফাইলে ভূমিকা নেই');
  await req(`/api/admin/moderators/${hasanId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: false }) }, adminTok);

  // ============ 5. ডাইনামিক সংখ্যা (৮৫/১৪ হার্ডকোড নয়) ============
  const home = await req('/');
  check('হোমে "সদস্যবৃন্দ (৮৫ জন)" হার্ডকোড নেই', !home.text.includes('সদস্যবৃন্দ (৮৫ জন)'), 'হার্ডকোড ৮৫ আছে');
  check('হোমে "চাঁদা দেয় ১৪ জন" হার্ডকোড নেই', !home.text.includes('চাঁদা দেয় ১৪ জন'), 'হার্ডকোড ১৪ আছে');
  check('হোমে membersTitle + duesPayerNote id আছে', home.text.includes('id="membersTitle"') && home.text.includes('id="duesPayerNote"'), 'id নেই');
  check('app.js সদস্য সংখ্যা members.length থেকে বসায়', appjs.text.includes("membersTitle').textContent = 'সদস্যবৃন্দ (' + members.length"), 'ডাইনামিক সংখ্যা নেই');
  check('app.js চাঁদার সংখ্যা payers.length থেকে বসায়', appjs.text.includes("duesPayerNote').textContent = 'প্রতি মাসে নিয়মিত চাঁদা দেয় ' + j.payers.length"), 'ডাইনামিক সংখ্যা নেই');
  const dues0 = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, adminTok);
  check('চাঁদার তালিকায় সিডের ১৪ জনই আছে', dues0.j.payers.length === 14, 'got ' + dues0.j.payers.length);
  const newId = mem.j.members.find((m) => m.name === 'নতুন লোক').id;
  await req(`/api/admin/payers/${newId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 100 }) }, adminTok);
  const dues1 = await req(`/api/dues?month=${NOW_M}&year=${NOW_Y}`, {}, adminTok);
  check('একজন যোগ করলে চাঁদার তালিকা ১৫ জন হয়', dues1.j.payers.length === 15, 'got ' + dues1.j.payers.length);
  const dash = await req('/api/dashboard', {}, adminTok);
  check('ড্যাশবোর্ডের payers_total-ও ১৫', dash.j.payers_total === 15, 'got ' + dash.j.payers_total);

  // ============ 6. লেজারের গ্লিচ (খাত ধরন মতো, ট্যাব রেস গার্ড) ============
  check('app.js-এ খাত ধরন মতো ফিল্টার হয় (renderLedCats)', appjs.text.includes('function renderLedCats') && appjs.text.includes('c.kind === kind'), 'renderLedCats নেই');
  check('ধরন বদলালে খাতের তালিকা বদলায় (onchange)', home.text.includes('onchange="renderLedCats()"'), 'onchange নেই');
  check('ledCat-এ আর সব খাত একসাথে বসানো হয় না', !appjs.text.includes("ledCat').innerHTML = categories.map"), 'পুরনো কোড আছে');
  check('ট্যাব রেস গার্ড আছে (ledSeq/duesSeq)', appjs.text.includes('ledSeq') && appjs.text.includes('duesSeq') && appjs.text.includes('if (my !== ledSeq) return'), 'গার্ড নেই');
  const cats = await req('/api/categories', {}, adminTok);
  const incCat = cats.j.categories.find((c) => c.kind === 'income' && c.name === 'ব্যক্তিগত অনুদান');
  const addInc = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: incCat.name, person_name: 'নতুন লোক', amount: 100, entry_date: '2026-12-01' }) }, adminTok);
  check('আয়ের খাত দিয়ে আয়ের এন্ট্রি হয়', addInc.status === 200, JSON.stringify(addInc.j));
  const ren = await req(`/api/categories/${incCat.id}`, { method: 'PUT', body: JSON.stringify({ name: 'ব্যক্তিগত দান', kind: incCat.kind }) }, adminTok);
  check('খাতের নাম বদলালে ধরন (আয়) বদলায় না', ren.status === 200 && ren.j.category.kind === 'income', JSON.stringify(ren.j));

  // ============ 7. রিগ্রেশন (v1.2) ============
  const nov = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const byName = Object.fromEntries(nov.j.payers.map((p) => [p.name, p]));
  check('নভেম্বর: শাফায়েত মাসে মোট ৫০০ (০০ নয়)', byName['শাফায়েত আলম'] && byName['শাফায়েত আলম'].month_total === 500, JSON.stringify(byName['শাফায়েত আলম']));
  check('সদস্য এখনো ৮৬ জন (মার্জ+নতুন লোক)', mem.j.members.length === 86, 'got ' + mem.j.members.length);
  const lm = await req('/api/last-month', {}, adminTok);
  const prevM = NOW_M === 1 ? 12 : NOW_M - 1;
  check('গত মাসের হিসাব লগইন লাগে (v1.10)', lm.status === 200 && lm.j.month === prevM, JSON.stringify(lm.j));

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
