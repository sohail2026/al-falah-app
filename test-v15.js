// v1.5 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v15.js
// বাগ: নভেম্বরের দাতা "Mahadi Hasan Naeem" আর কমিটির "মোঃ নাঈর মিয়া" একই ব্যক্তি,
// কিন্তু DONOR_MAP-এ লেখা ছিল 'Mahadi Hasan Naeem' → 'মাহাদি হাসান নাঈম' —
// এমন নামের সদস্য তালিকায় নেই বলে তাঁর ৳২০০ অনুদান কারো মোটে যোগ হয়নি,
// বদলে "অন্যান্য দাতা" তালিকায় পড়ে থাকতো।
// ঠিক (v1.5): DONOR_MAP-এ 'Mahadi Hasan Naeem' → 'মোঃ নাঈর মিয়া' করা হয়েছে;
// (v1.6-এ সদস্যের নাম "মোঃ নাঈর মিয়া" থেকে "মেহেদী হাসান নাঈম" হয়েছে,
// তাই এই পরীক্ষার নামগুলোও নতুন নামে আনা হয়েছে — মিলিয়ে দেওয়ার আচরণ একই আছে।)
process.env.USE_PGMEM = 'true';
const fs = require('fs');
const srv = require('./server.js');

const PORT = 3461;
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

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin (বাংলা সিড সারি দাবি করেন) — মার্জের no-op পরীক্ষার ভিত্তি
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;

  // ============ 2. মূল ঠিক: Mahadi-র ৳২০০ মেহেদী হাসান নাঈমের মোটে ============
  const exp = await req('/api/admin/export?format=json', {}, adminTok);
  const nair = (exp.j.members || []).find((m) => m.name === 'মেহেদী হাসান নাঈম');
  check('মেহেদী হাসান নাঈম সদস্য তালিকায় আছেন (সিনিয়র সহ-সভাপতি)', !!nair && nair.post === 'সিনিয়র সহ-সভাপতি', JSON.stringify(nair));
  check('মেহেদী হাসান নাঈমের মোট দিয়েছেন ৳২০০ (Mahadi Hasan Naeem-এর নভেম্বর অনুদান)', nair && Number(nair.total_given) === 200, JSON.stringify(nair && nair.total_given));
  check('তালিকায় "মাহাদি হাসান নাঈম" নামে আলাদা সদস্য নেই', !(exp.j.members || []).some((m) => m.name === 'মাহাদি হাসান নাঈম'));
  check('সদস্য ৮৫ জন (Sohel সিড সারি দাবি করেছেন, নতুন সারি হয়নি)', (exp.j.members || []).length === 85, 'got ' + (exp.j.members || []).length);

  // ============ 3. নভেম্বরের "অন্যান্য দাতা"-য় Mahadi আর নেই ============
  const duesNov = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const donorNames = (duesNov.j.donors || []).map((d) => d.name);
  check('নভেম্বরের অন্যান্য দাতায় Mahadi Hasan Naeem নেই', !donorNames.includes('Mahadi Hasan Naeem'), JSON.stringify(donorNames));
  // Shofiqul Islam-এর বিষয়ে মালিক v1.6-এ পরিষ্কার করেছেন — তিনি শরিফুল ইসলাম; দেখুন test-v16.js।

  // ============ 4. অন্য DONOR_MAP এন্ট্রি অপরিবর্তিত ============
  const src = fs.readFileSync('./server.js', 'utf8');
  check("DONOR_MAP-এ 'Shofiqul Islam' → 'শরিফুল ইসলাম' (v1.6)", src.includes("'Shofiqul Islam': 'শরিফুল ইসলাম'"));
  check("DONOR_MAP-এ 'Mahadi Hasan Naeem' → 'মেহেদী হাসান নাঈম' (v1.6)", src.includes("'Mahadi Hasan Naeem': 'মেহেদী হাসান নাঈম'"));

  // ============ 5. রিগ্রেশন ============
  const lm = await req('/api/last-month', {}, adminTok);
  check('গত মাসের হিসাব লগইন লাগে (আয় ৩৩০০, ব্যয় ৩৫৫০)', lm.status === 200 && lm.j.income === 3300 && lm.j.expense === 3550, JSON.stringify(lm.j));
  const mem = await req('/api/members', {}, adminTok);
  check('সদস্য ৮৫ জন (মার্জের আগে)', mem.j.members.length === 85, 'got ' + mem.j.members.length);
  await srv.migrateV13();
  const mem2 = await req('/api/members', {}, adminTok);
  check('মার্জ মাইগ্রেশন আবার চালালে কিছুই বদলায় না', mem2.j.members.length === 85, 'got ' + mem2.j.members.length);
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
