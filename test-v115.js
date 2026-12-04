// v1.15 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v115.js
// মালিকের v1.15 তালিকা (২০২৬-১২-০৪, "ok kro" — মালিক নিশ্চিত করেছেন):
//  1. আইপিএস তহবিল ডাউনলোড — ১ মাস বা সব ১২ মাস বেছে নেওয়া যায়;
//     কে কবে কত দিয়েছে তার তালিকা প্যাডে আসে (প্রতি পেজে ৩০ লাইন,
//     প্রতি পেজের নিচে সাইনের জায়গা)। নিয়ম অন্য ডাউনলোডের মতোই —
//     সদস্য পারবে না, মডারেটর পারবে (তারিখ আজকের + লাইভ সময়),
//     এডমিন তারিখ বদলাতে পারবে।
//  2. চাঁদার ডাউনলোডে প্রতি পেজে ৩০টা নাম; প্রতি পেজের নিচে গতকালকের
//     মতো সাইনের জায়গা (নাম ছাপা + খালি লাইন, হাতে সাইন)।
//     অটো সাইন, PAID স্ট্যাম্প, ইলেকট্রনিক লাইন — কিছুই বসবে না।
//  3. মডারেটরের ডাউনলোডে সময় "10:20 am" ফরম্যাটে (১২-ঘণ্টা, am/pm,
//     ইংরেজি সংখ্যা) — ডাউনলোডের মুহূর্তের লাইভ সময়; "10:20 am"
//     শুধু ফরম্যাটের উদাহরণ, নির্দিষ্ট সময় নয়।
//  4. প্যাডের উপরে — নীতিবাক্য একেবারে উপরের লাইনে (ঈমান, ঐক্য, শিক্ষা
//     বামে / সেবা, উন্নয়ন ডানে), তার নিচে বিসমিল্লাহ আলাদা লাইনে,
//     তারপর লোগো + নাম; সবকিছু একেবারে উপর থেকে শুরু (প্যাডিং ৫মিমি)।
//  5. লোগোর চারপাশে সাদা থাকবে না — transparent logo (public/logo.png)।
//  6. টেবিলের নিচের মোটের আলাদা লাইন থাকবে না — মোট/আদায়/বাকি শুধু
//     টেবিলের মোট সারিতেই থাকবে (সব ডাউনলোডে)।
//  7. সাইনের লাইনের উপরে ফাঁকা জায়গা (১০মিমি) যাতে হাতে সাইন করা যায়;
//     টেবিল ৯pt যাতে ৩০ সারি এক পেজে ধরে।
// প্যাড ডাউনলোড শুধু ক্লায়েন্টের প্রিন্ট ভিউ (সার্ভারে কোনো PDF
// এন্ডপয়েন্ট নেই) — তাই ডাউনলোডের গেটিং/ডিজাইন ক্লায়েন্টের সোর্স
// চেকেই যাচাই করা হয়; আইপিএসের ১২ মাসের ডেটা সার্ভারে সরাসরি
// পরীক্ষা করা হয়।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');

const PORT = 3469;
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

  // 1. Sohel Super Admin + সাধারণ সদস্য + মডারেটর
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const normal = await registerUser('01710000116', 'ভি১১৫ সদস্য', '01710000116', '1111');
  const normalTok = normal.token;
  const mod = await registerUser('01710000117', 'ভি১১৫ মডারেটর', '01710000117', '2222');
  const mkMod = await req(`/api/admin/moderators/${mod.user.id}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // ============ 2. আইপিএস ১২ মাসের ডেটা (সার্ভার) ============
  const noTok = await req('/api/ips-fund?year=2026&all=1');
  check('আইপিএস ডেটা লগইন ছাড়া পাওয়া যায় না (৪০১)', noTok.status === 401, 'got ' + noTok.status);
  const dashBefore = await req('/api/dashboard', {}, adminTok);
  const e1 = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'শাফায়েত আলম', amount: 1000, month: 6, year: 2026, entry_date: '2026-06-10', note: 'আইপিএসের জন্য' }) }, adminTok);
  check('জুনে আইপিএস জমা ১০০০ লেখা যায় (এডমিন)', e1.status === 200 && e1.j.entry && e1.j.entry.id, JSON.stringify(e1.j));
  const e2 = await req('/api/admin/ips-fund', { method: 'POST', body: JSON.stringify({ person_name: 'হারুন মিয়া', amount: 500, month: 8, year: 2026, entry_date: '2026-08-15', note: '' }) }, adminTok);
  check('আগস্টে আইপিএস জমা ৫০০ লেখা যায় (এডমিন)', e2.status === 200 && e2.j.entry && e2.j.entry.id, JSON.stringify(e2.j));
  const jun = await req('/api/ips-fund?month=6&year=2026', {}, adminTok);
  check('১ মাসের কোয়েরিতে শুধু ওই মাসের জমা আসে', jun.status === 200 && jun.j.entries.length === 1 && Number(jun.j.month_total) === 1000, JSON.stringify(jun.j));
  const all12 = await req('/api/ips-fund?year=2026&all=1', {}, adminTok);
  check('১২ মাসের কোয়েরিতে দুই মাসের জমাই আসে', all12.status === 200 && all12.j.entries.length === 2, JSON.stringify(all12.j.entries && all12.j.entries.length));
  check('১২ মাসের জমা মাসের ক্রমে আসে (জুন আগে, আগস্ট পরে)', all12.j.entries[0].month === 6 && all12.j.entries[1].month === 8, JSON.stringify(all12.j.entries.map((x) => x.month)));
  check('১২ মাসের মোট ১৫০০', Number(all12.j.month_total) === 1500, JSON.stringify(all12.j.month_total));
  const modAll = await req('/api/ips-fund?year=2026&all=1', {}, modTok);
  check('মডারেটরও ১২ মাসের ডেটা দেখতে পারেন (ডাউনলোডের জন্য)', modAll.status === 200 && modAll.j.entries.length === 2, 'got ' + modAll.status);
  const dashAfter = await req('/api/dashboard', {}, adminTok);
  check('আইপিএস জমা মোট আয়ে যোগ হয় না (আলাদা তহবিল)', dashAfter.j.income === dashBefore.j.income && dashAfter.j.expense === dashBefore.j.expense, JSON.stringify({ before: dashBefore.j, after: dashAfter.j }));
  await req(`/api/admin/ips-fund/${e1.j.entry.id}`, { method: 'DELETE' }, adminTok);
  await req(`/api/admin/ips-fund/${e2.j.entry.id}`, { method: 'DELETE' }, adminTok);

  // ============ 3. আইপিএস ডাউনলোডের UI + গেটিং (সোর্স চেক) ============
  const htmlSrc = fs.readFileSync('./public/index.html', 'utf8');
  const appjsSrc = fs.readFileSync('./public/app.js', 'utf8');
  check('আইপিএস ডাউনলোড সারিতে id আছে ও ডিফল্টে লুকানো', htmlSrc.includes('id="ipsDlRow"') && htmlSrc.includes('class="flex hidden" id="ipsDlRow"'), '');
  check('আইপিএস ডাউনলোড বোতাম আছে', htmlSrc.includes('আইপিএস তহবিল ডাউনলোড') && htmlSrc.includes('onclick="downloadIps()"'), '');
  check('১ মাস / সব ১২ মাস বাছাই আছে', htmlSrc.includes('id="ipsDlScope"') && htmlSrc.includes('value="month">এই মাস') && htmlSrc.includes('value="year">সব ১২ মাস'), '');
  check('আইপিএস প্যাডের তারিখের ঘরের আলাদা id আছে', htmlSrc.includes('id="ipsDlDateWrap"') && htmlSrc.includes('id="ipsDlDate"'), '');
  const ipsFn = appjsSrc.slice(appjsSrc.indexOf('async function loadIps'), appjsSrc.indexOf('async function saveIps'));
  check('আইপিএস ডাউনলোড সারি শুধু এডমিন+মডারেটর দেখেন', ipsFn.includes("$('ipsDlRow').classList.toggle('hidden', !(isAdmin || isMod))"), '');
  check('আইপিএস প্যাডের তারিখের ঘর শুধু এডমিন দেখেন', ipsFn.includes("$('ipsDlDateWrap').classList.toggle('hidden', !isAdmin)"), '');
  check('downloadIps ফাংশন আছে', appjsSrc.includes('async function downloadIps()'), '');
  const dlIps = appjsSrc.slice(appjsSrc.indexOf('async function downloadIps'), appjsSrc.indexOf('async function downloadIps') + 3000);
  check('১২ মাস বাছাই করলে all=1 দিয়ে ডেটা আনে', dlIps.includes("`/api/ips-fund?year=${y}&all=1`"), '');
  check('১ মাস বাছাই করলে মাসের ডেটা আনে', dlIps.includes("`/api/ips-fund?month=${m}&year=${y}`"), '');
  check('আইপিএস ডাউনলোডে মডারেটরের তারিখ আজকেরটাই', dlIps.includes("modOnly ? new Date().toISOString().slice(0, 10) : ($('ipsDlDate').value"), '');
  check('আইপিএস ডাউনলোডে মডারেটরকে লাইভ সময় দেওয়া হয় (nowTime12)', dlIps.includes('modOnly ? nowTime12() : null'), '');
  check('আইপিএস ডাউনলোডে মাল্টি-পেজ প্যাড খোলে', dlIps.includes('openPadPages('), '');
  check('আইপিএস ১২ মাসের টেবিলে মাসের কলাম আছে', dlIps.includes('<th>মাস</th>') && dlIps.includes('MONTHS[Number(r.month) - 1]'), '');

  // ============ 4. সময়ের ফরম্যাট — ১২-ঘণ্টা, am/pm, ইংরেজি সংখ্যা ============
  const m12 = appjsSrc.match(/const nowTime12 = \(\) => \{[^}]*\};/);
  check('nowTime12 হেল্পার আছে', !!m12, '');
  if (m12) {
    const fn = eval(m12[0].replace(/^const nowTime12 = /, '').replace(/;$/, ''));
    const out = fn();
    check('nowTime12 "H:MM am/pm" ফরম্যাটে সময় দেয়', /^(1[0-2]|[1-9]):[0-5][0-9] (am|pm)$/.test(out), 'got ' + out);
    check('সময়ে বাংলা সংখ্যা নেই', !/[০-৯]/.test(out), 'got ' + out);
    check('nowTime12 ১২-ঘণ্টায় বদলায় (h % 12)', m12[0].includes('h % 12 || 12') && m12[0].includes("'pm'") && m12[0].includes("'am'"), '');
  }
  check('পুরনো ২৪-ঘণ্টা বাংলা সময়ের হেল্পার (nowTimeBn) আর নেই', !appjsSrc.includes('nowTimeBn'), '');

  // ============ 5. প্যাডের হেডার + লেআউট (ডেমোর মতো) ============
  check('প্যাডের উপরের লাইনে নীতিবাক্য দুই পাশে', appjsSrc.includes('<td>ঈমান, ঐক্য, শিক্ষা</td><td class="r">সেবা, উন্নয়ন</td>'), '');
  check('বিসমিল্লাহ আলাদা লাইনে, নীতিবাক্যের নিচে', appjsSrc.includes('<div class="bismillah">বিসমিল্লাহির রহমানির রহিম</div>'), '');
  check('পেজের উপরের প্যাডিং ৫মিমি', appjsSrc.includes('padding: 5mm 13mm 12mm 13mm'), '');
  check('টেবিল ৯pt (৩০ সারি এক পেজে)', appjsSrc.includes('table.data { width: 100%; border-collapse: collapse; font-size: 9pt; }'), '');
  check('সাইনের লাইনের উপরে ১০মিমি ফাঁকা জায়গা', appjsSrc.includes('.sign { width: 100%; margin-top: 10mm;'), '');
  check('লোগো ২৪মিমি (ডেমোর মতো)', appjsSrc.includes('.head img.logo { width: 24mm; height: 24mm;'), '');
  check('সময় .time ক্লাসে দেখায় (ডেমোর মতো)', appjsSrc.includes('class="time"') && appjsSrc.includes('.time { font-family: "Noto Sans", sans-serif;'), '');

  // ============ 6. পেজিনেশন — ৩০ লাইন/পেজ, প্রতি পেজে সাইন ============
  check('প্রতি পেজে ৩০ লাইনের ধ্রুবক আছে', appjsSrc.includes('const PAD_PER_PAGE = 30;'), '');
  check('chunkRows হেল্পার আছে', appjsSrc.includes('const chunkRows = (rows, n = PAD_PER_PAGE)'), '');
  check('মাল্টি-পেজ প্যাড ফাংশন আছে (openPadPages + padPageHTML)', appjsSrc.includes('function openPadPages(title, dateISO, bodies, timeBn)') && appjsSrc.includes('function padPageHTML({ title, dateISO, body, timeBn })'), '');
  check('প্রতি পেজের পর পেজ-ব্রেক আছে', appjsSrc.includes('page-break-after: always'), '');
  const dlDues = appjsSrc.slice(appjsSrc.indexOf('async function downloadDues'), appjsSrc.indexOf('async function downloadLedger'));
  check('চাঁদার ডাউনলোড ৩০ করে ভাগ করে', dlDues.includes('chunkRows(lastDues.payers)') && dlDues.includes('openPadPages('), '');
  check('চাঁদার টেবিলে ক্রমিক নম্বর আছে', dlDues.includes('<th class="c">ক্রমিক</th>') && dlDues.includes('toBn(start + i + 1)'), '');
  check('চাঁদার মোট সারি শুধু শেষ পেজে (মোট/আদায়/বাকি)', dlDues.includes('isLast ? `<tr class="total">') && dlDues.includes('বাকি ${tkBn(dueTotal)}'), '');
  const dlLed = appjsSrc.slice(appjsSrc.indexOf('async function downloadLedger'), appjsSrc.indexOf('async function downloadIps'));
  check('আয়-ব্যয়ের ডাউনলোডও ৩০ করে ভাগ করে', dlLed.includes('chunkRows(rows)') && dlLed.includes('openPadPages('), '');
  check('সাইনের জায়গা প্রতি পেজে আসে (padPageHTML-এ)', appjsSrc.slice(appjsSrc.indexOf('function padPageHTML')).includes('তাহসান আহমেদ সোহেল') && appjsSrc.slice(appjsSrc.indexOf('function padPageHTML')).includes('হারুন মিয়া'), '');

  // ============ 7. যা বসবে না — অটো সাইন / PAID স্ট্যাম্প / ইলেকট্রনিক লাইন / মোটের লাইন ============
  check('অটো সাইনের ছবি কোথাও নেই', !appjsSrc.includes('signature-sohel') && !appjsSrc.includes('autosign'), '');
  check('PAID স্ট্যাম্প কোথাও নেই', !appjsSrc.includes('PAID') && !appjsSrc.includes('THANK YOU'), '');
  check('"ইলেকট্রনিকভাবে তৈরি" লাইন কোথাও নেই', !appjsSrc.includes('ইলেকট্রনিকভাবে'), '');
  check('মোটের আলাদা লাইন (মোট মাসিক চাঁদা) কোথাও নেই', !appjsSrc.includes('মোট মাসিক চাঁদা') && !appjsSrc.includes('class="summary"'), '');
  check('সাইনের জায়গায় গতকালকের মতো নাম + খালি লাইন আছে', appjsSrc.includes('তাহসান আহমেদ সোহেল<br><span class="muted">সভাপতি</span>') && appjsSrc.includes('হারুন মিয়া<br><span class="muted">কোষাধ্যক্ষ</span>'), '');

  // ============ 8. transparent লোগো ============
  const logoBuf = fs.readFileSync('./public/logo.png');
  const padLogoBuf = fs.readFileSync('/home/hatch/workspace/al-falah/pad/logo.png');
  check('public/logo.png প্যাডের transparent লোগোই (বাইট একই)', logoBuf.equals(padLogoBuf), '');
  check('public/logo.png-তে আলফা চ্যানেল আছে (PNG color type 6 = RGBA)', logoBuf.length > 25 && logoBuf[25] === 6, 'color type ' + (logoBuf.length > 25 ? logoBuf[25] : 'n/a'));
  check('সাইনের ছবি অ্যাপে কপি করা হয়নি (শুধু ডেমোর ফাইল)', !fs.existsSync('./public/signature-sohel.png'), '');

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
