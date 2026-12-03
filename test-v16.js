// v1.6 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v16.js
// মালিক নিশ্চিত করেছেন: কমিটির "মোঃ নাঈর মিয়া"-র আসল নাম "মেহেদী হাসান নাঈম",
// আর সদস্য "শরীফ মিয়া"-র আসল নাম "শরিফুল ইসলাম"। তালিকায় এই দুই নাম
// দেখাতে হবে; লেজারের English নাম ("Mahadi Hasan Naeem", "Shofiqul Islam")
// যেমন আছে তেমনই থাকবে, শুধু DONOR_MAP-এর লক্ষ্য বদলাবে।
// ঠিক (v1.6): সিডে নতুন নাম; migrateV16() লাইভ DB-তে পুরনো নামের সারি
// খুঁজে শুধু নাম বদলে দেয় (id/seq/পদ/role/মাসিক চাঁদা আগের মতো); নতুন নাম
// আগে থেকে থাকলে কিছুই করে না; দ্বিতীয়বার চালালে no-op।
process.env.USE_PGMEM = 'true';
const fs = require('fs');
const srv = require('./server.js');

const PORT = 3462;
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
async function userRow(name) {
  const r = await srv.query(`SELECT id, name, category, post, role, monthly_payer, seq FROM users WHERE name=$1`, [name]);
  return r.rows[0] || null;
}

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin (বাংলা সিড সারি দাবি করেন)
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;

  // ============ 2. নতুন সিড: নতুন নাম, পুরনো নাম নেই ============
  const exp = await req('/api/admin/export?format=json', {}, adminTok);
  const members = exp.j.members || [];
  const names = members.map((m) => m.name);
  const mehedi = members.find((m) => m.name === 'মেহেদী হাসান নাঈম');
  const shariful = members.find((m) => m.name === 'শরিফুল ইসলাম');
  check('মেহেদী হাসান নাঈম তালিকায় আছেন (সিনিয়র সহ-সভাপতি)', !!mehedi && mehedi.post === 'সিনিয়র সহ-সভাপতি' && mehedi.category === 'কার্যনির্বাহী কমিটি', JSON.stringify(mehedi));
  check('শরিফুল ইসলাম তালিকায় আছেন (সাধারণ সদস্য)', !!shariful && shariful.category === 'সাধারণ সদস্য', JSON.stringify(shariful));
  check('শরিফুল ইসলাম মাসিক চাঁদা দেন (পতাকা ঠিক আছে)', !!shariful && shariful.monthly_payer === true, JSON.stringify(shariful));
  check('তালিকায় "মোঃ নাঈর মিয়া" আর নেই', !names.includes('মোঃ নাঈর মিয়া'));
  check('তালিকায় "শরীফ মিয়া" আর নেই', !names.includes('শরীফ মিয়া'));
  check('তালিকায় "শফিকুল ইসলাম" / "মাহাদি হাসান নাঈম" নামে কেউ নেই', !names.includes('শফিকুল ইসলাম') && !names.includes('মাহাদি হাসান নাঈম'));
  check('সদস্য ৮৫ জন', members.length === 85, 'got ' + members.length);

  // ============ 3. অনুদান এখন নতুন নামের মোটে, অন্যান্য দাতায় নেই ============
  check('মেহেদী হাসান নাঈমের মোট ৳২০০ (Mahadi Hasan Naeem-এর নভেম্বর অনুদান)', mehedi && Number(mehedi.total_given) === 200, JSON.stringify(mehedi && mehedi.total_given));
  check('শরিফুল ইসলামের মোট ৳৫০ (Shofiqul Islam-এর নভেম্বর অনুদান)', shariful && Number(shariful.total_given) === 50, JSON.stringify(shariful && shariful.total_given));
  const duesNov = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const donorNames = (duesNov.j.donors || []).map((d) => d.name);
  check('নভেম্বরের অন্যান্য দাতায় Mahadi Hasan Naeem নেই', !donorNames.includes('Mahadi Hasan Naeem'), JSON.stringify(donorNames));
  check('নভেম্বরের অন্যান্য দাতায় Shofiqul Islam নেই', !donorNames.includes('Shofiqul Islam'), JSON.stringify(donorNames));

  // ============ 4. মাইগ্রেশন: পুরনো নামের সারি ফিরিয়ে এনে বদলানো ============
  const mehediBefore = await userRow('মেহেদী হাসান নাঈম');
  const sharifulBefore = await userRow('শরিফুল ইসলাম');
  await srv.query(`UPDATE users SET name='মোঃ নাঈর মিয়া' WHERE name='মেহেদী হাসান নাঈম'`);
  await srv.query(`UPDATE users SET name='শরীফ মিয়া' WHERE name='শরিফুল ইসলাম'`);
  check('পরীক্ষার জন্য পুরনো নাম ফিরিয়ে আনা হয়েছে', !!(await userRow('মোঃ নাঈর মিয়া')) && !!(await userRow('শরীফ মিয়া')));
  await srv.migrateV16();
  const mehediAfter = await userRow('মেহেদী হাসান নাঈম');
  const sharifulAfter = await userRow('শরিফুল ইসলাম');
  check('migrateV16: মোঃ নাঈর মিয়া → মেহেদী হাসান নাঈম', !!mehediAfter, JSON.stringify(mehediAfter));
  check('migrateV16: শরীফ মিয়া → শরিফুল ইসলাম', !!sharifulAfter, JSON.stringify(sharifulAfter));
  check('মেহেদীর id/seq/পদ আগের মতোই আছে', mehediAfter && mehediAfter.id === mehediBefore.id && mehediAfter.seq === mehediBefore.seq && mehediAfter.post === mehediBefore.post, JSON.stringify({ before: mehediBefore, after: mehediAfter }));
  check('শরিফুলের id/seq/মাসিক চাঁদা আগের মতোই আছে', sharifulAfter && sharifulAfter.id === sharifulBefore.id && sharifulAfter.seq === sharifulBefore.seq && sharifulAfter.monthly_payer === true, JSON.stringify({ before: sharifulBefore, after: sharifulAfter }));
  check('বদলের পর পুরনো নাম দুটো আর নেই', !(await userRow('মোঃ নাঈর মিয়া')) && !(await userRow('শরীফ মিয়া')));
  const exp2 = await req('/api/admin/export?format=json', {}, adminTok);
  check('বদলের পরও সদস্য ৮৫ জন', (exp2.j.members || []).length === 85, 'got ' + (exp2.j.members || []).length);
  await srv.migrateV16();
  const exp3 = await req('/api/admin/export?format=json', {}, adminTok);
  check('migrateV16 দ্বিতীয়বার চালালে কিছুই বদলায় না', (exp3.j.members || []).length === 85 && (exp3.j.members || []).some((m) => m.name === 'মেহেদী হাসান নাঈম') && (exp3.j.members || []).some((m) => m.name === 'শরিফুল ইসলাম'));

  // ============ 5. গার্ড: নতুন নাম আগে থেকে থাকলে পুরনো নাম ছোঁয়া হয় না ============
  await srv.query(`INSERT INTO users (name, category, post, role) VALUES ('মোঃ নাঈর মিয়া', 'কার্যনির্বাহী কমিটি', '', 'member')`);
  await srv.migrateV16();
  const guardOld = await srv.query(`SELECT COUNT(*) c FROM users WHERE name='মোঃ নাঈর মিয়া'`);
  const guardNew = await userRow('মেহেদী হাসান নাঈম');
  check('নতুন নাম থাকলে পুরনো নামের সারি বদলানো হয় না', Number(guardOld.rows[0].c) === 1 && !!guardNew, JSON.stringify({ oldCount: guardOld.rows[0].c, newRow: guardNew }));
  await srv.query(`DELETE FROM users WHERE name='মোঃ নাঈর মিয়া'`);
  const exp4 = await req('/api/admin/export?format=json', {}, adminTok);
  check('গার্ড পরীক্ষার সারি মুছে দেওয়ার পর আবার ৮৫ জন', (exp4.j.members || []).length === 85, 'got ' + (exp4.j.members || []).length);

  // ============ 6. DONOR_MAP সোর্সে ঠিক আছে, Shofiqul Akondo অপরিবর্তিত ============
  const src = fs.readFileSync('./server.js', 'utf8');
  check("DONOR_MAP-এ 'Mahadi Hasan Naeem' → 'মেহেদী হাসান নাঈম'", src.includes("'Mahadi Hasan Naeem': 'মেহেদী হাসান নাঈম'"));
  check("DONOR_MAP-এ 'Shofiqul Islam' → 'শরিফুল ইসলাম'", src.includes("'Shofiqul Islam': 'শরিফুল ইসলাম'"));
  check("DONOR_MAP-এ পুরনো লক্ষ্য ('মোঃ নাঈর মিয়া' / 'শফিকুল ইসলাম') আর নেই", !src.includes("'Mahadi Hasan Naeem': 'মোঃ নাঈর মিয়া'") && !src.includes("'Shofiqul Islam': 'শফিকুল ইসলাম'"));
  check("DONOR_MAP-এ 'Shofiqul Akondo' → 'শরীফ আকন্দ' অপরিবর্তিত", src.includes("'Shofiqul Akondo': 'শরীফ আকন্দ'"));
  check('সিডে নতুন নাম দুটো আছে, পুরনো নাম নেই', src.includes("'মেহেদী হাসান নাঈম', 'কার্যনির্বাহী কমিটি'") && src.includes("'শরিফুল ইসলাম', 'সাধারণ সদস্য'"));

  // ============ 7. রিগ্রেশন ============
  const lm = await req('/api/last-month', {}, adminTok);
  check('গত মাসের হিসাব লগইন লাগে (আয় ৩৩০০, ব্যয় ৩৫৫০)', lm.status === 200 && lm.j.income === 3300 && lm.j.expense === 3550, JSON.stringify(lm.j));
  await srv.migrateV13();
  const mem = await req('/api/members', {}, adminTok);
  check('মার্জ মাইগ্রেশন আবার চালালে কিছুই বদলায় না', mem.j.members.length === 85, 'got ' + mem.j.members.length);
  const byName = Object.fromEntries(duesNov.j.payers.map((p) => [p.name, p]));
  check('নভেম্বর: শাফায়েত মাসে মোট ৫০০ (০০ নয়)', byName['শাফায়েত আলম'] && byName['শাফায়েত আলম'].month_total === 500, JSON.stringify(byName['শাফায়েত আলম']));
  check('নভেম্বর: শরিফুল ইসলাম মাসিক চাঁদার তালিকায় আছেন', !!byName['শরিফুল ইসলাম'], JSON.stringify(Object.keys(byName)));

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
