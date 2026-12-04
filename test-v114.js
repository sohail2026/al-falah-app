// v1.14 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v114.js
// মালিকের v1.14 তালিকা (২০২৬-১২-০৪, মালিক নিজে নিশ্চিত করেছেন):
//  1. ডাউনলোডের নিয়ম — সাধারণ সদস্য আয়/ব্যয়/চাঁদা কিছুই ডাউনলোড করতে
//     পারবে না; মডারেটর পারবে, কিন্তু প্যাডের তারিখ বদলাতে পারবে না —
//     তার ডাউনলোডে ডাউনলোডের সময়ের তারিখ ও সময় অটো লেখা থাকবে; শুধু
//     Super Admin তারিখ বদলাতে পারবেন। ব্যাকআপ/এক্সপোর্ট আগের মতোই
//     শুধু Super Admin-এর (বদলায়নি)।
//  2. চাঁদার পেজ থেকে নকল কন্ট্রোল বাদ — সারির নিচের আলাদা [ইডিট] বোতাম
//     আর "মাসিক অংক: [৫০০] [অংক বদলান]" তুলে দেওয়া (ওগুলো এডমিন
//     প্যানেলেই আছে); জমার লাইনের পাশের ইনলাইন [ইডিট][মুছুন] (v1.13)
//     আগের মতোই আছে। চাঁদার নিয়ম/মোট একটুও বদলায়নি।
// প্যাড ডাউনলোড শুধু ক্লায়েন্টের প্রিন্ট ভিউ (সার্ভারে কোনো PDF
// এন্ডপয়েন্ট নেই) — তাই সদস্য/মডারেটরের গেটিং ক্লায়েন্টের সোর্স
// চেকেই যাচাই করা হয়; সার্ভারের একমাত্র ডাউনলোড এন্ডপয়েন্ট
// /api/admin/export (adminOnly) সরাসরি পরীক্ষা করা হয়।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');

const PORT = 3468;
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
  const normal = await registerUser('01710000114', 'ভি১১৪ সদস্য', '01710000114', '1111');
  const normalTok = normal.token;
  const mod = await registerUser('01710000115', 'ভি১১৪ মডারেটর', '01710000115', '2222');
  const modId = mod.user.id;
  const mkMod = await req(`/api/admin/moderators/${modId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // সিড থেকে শাফায়েতের id
  const members = await req('/api/members', {}, adminTok);
  const shaf = (members.j.members || []).find((m) => m.name === 'শাফায়েত আলম');
  check('সিডে শাফায়েত আলম আছেন', !!shaf, JSON.stringify((members.j.members || []).slice(0, 3)));
  const shafId = shaf && shaf.id;

  // ============ 2. ব্যাকআপ/এক্সপোর্ট — সার্ভারের একমাত্র ডাউনলোড এন্ডপয়েন্ট ============
  const expMember = await req('/api/admin/export?format=csv', {}, normalTok);
  check('সাধারণ সদস্য ব্যাকআপ ডাউনলোড করতে পারে না (৪০৩)', expMember.status === 403, 'got ' + expMember.status);
  const expMod = await req('/api/admin/export?format=csv', {}, modTok);
  check('মডারেটরও ব্যাকআপ ডাউনলোড করতে পারে না — শুধু Super Admin (৪০৩)', expMod.status === 403, 'got ' + expMod.status);
  const expAdmin = await req('/api/admin/export?format=csv', {}, adminTok);
  check('Super Admin ব্যাকআপ ডাউনলোড করতে পারেন (২০০, CSV)', expAdmin.status === 200 && expAdmin.text.includes('আল-ফালাহ'), 'got ' + expAdmin.status);
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  check('সার্ভারে ব্যাকআপ রুট adminOnly', srvSrc.includes("app.get('/api/admin/export', needDb, auth, adminOnly"), '');
  check('সার্ভারে আর কোনো ডাউনলোড এন্ডপয়েন্ট নেই', !srvSrc.includes('/api/download') && !srvSrc.includes('/api/admin/download'), '');

  // ============ 3. প্যাড ডাউনলোডের গেটিং — সোর্স চেক ============
  const htmlSrc = fs.readFileSync('./public/index.html', 'utf8');
  const appjsSrc = fs.readFileSync('./public/app.js', 'utf8');
  // ডাউনলোডের সারি দুটো আছে, ডিফল্টে লুকানো (লগইন ছাড়া/সদস্যের প্রথম দেখায় চোখে পড়ে না)
  check('চাঁদার ডাউনলোড সারিতে id আছে ও ডিফল্টে লুকানো', htmlSrc.includes('id="duesDlRow"') && htmlSrc.includes('class="flex hidden" id="duesDlRow"'), '');
  check('আয়-ব্যয়ের ডাউনলোড সারিতে id আছে ও ডিফল্টে লুকানো', htmlSrc.includes('id="ledDlRow"') && htmlSrc.includes('class="flex hidden" id="ledDlRow"'), '');
  check('তারিখের ঘরের আলাদা id আছে (মডারেটরের জন্য লুকাতে)', htmlSrc.includes('id="duesDlDateWrap"') && htmlSrc.includes('id="ledDlDateWrap"'), '');
  // loadDues/loadLedger-এ রোল অনুযায়ী দেখানো/লুকানো
  const duesFn = appjsSrc.slice(appjsSrc.indexOf('async function loadDues'), appjsSrc.indexOf('async function submitPay'));
  check('চাঁদার ডাউনলোড সারি শুধু এডমিন+মডারেটর দেখেন', duesFn.includes("$('duesDlRow').classList.toggle('hidden', !(isAdmin || isMod))"), '');
  check('চাঁদার প্যাডের তারিখের ঘর শুধু এডমিন দেখেন', duesFn.includes("$('duesDlDateWrap').classList.toggle('hidden', !isAdmin)"), '');
  const ledFn = appjsSrc.slice(appjsSrc.indexOf('async function loadLedger'), appjsSrc.indexOf('async function addLedger'));
  check('আয়-ব্যয়ের ডাউনলোড সারি শুধু এডমিন+মডারেটর দেখেন', ledFn.includes("$('ledDlRow').classList.toggle('hidden', !(isAdmin || isMod))"), '');
  check('আয়-ব্যয়ের প্যাডের তারিখের ঘর শুধু এডমিন দেখেন', ledFn.includes("$('ledDlDateWrap').classList.toggle('hidden', !isAdmin)"), '');
  // ডাউনলোড বোতামগুলো এখনো আছে (শুধু গেটিং বদলেছে)
  check('তিনটি প্যাড ডাউনলোড বোতাম এখনো আছে', htmlSrc.includes('চাঁদার হিসাব ডাউনলোড') && htmlSrc.includes('আয়ের হিসাব ডাউনলোড') && htmlSrc.includes('ব্যয়ের হিসাব ডাউনলোড'), '');

  // ============ 4. মডারেটরের তারিখ+সময় (v1.14) বনাম এডমিনের বদলানো যায় এমন তারিখ ============
  check('মডারেটর চেনার হেল্পার আছে (isModOnly)', appjsSrc.includes('const isModOnly = () => me && me.is_moderator && me.role !== \'super_admin\''), '');
  // v1.15: সময় এখন ১২-ঘণ্টা ফরম্যাটে, ইংরেজি সংখ্যায় ("10:20 am") — আগের
  // ২৪-ঘণ্টা বাংলা সংখ্যার nowTimeBn বদলে nowTime12 হয়েছে।
  check('এখনকার সময় ১২-ঘণ্টা ফরম্যাটে বানানোর হেল্পার আছে (nowTime12)', appjsSrc.includes('const nowTime12 = () =>') && !appjsSrc.includes('nowTimeBn'), '');
  check('padHTML-এ সময়ের প্যারামিটার আছে', appjsSrc.includes('function padHTML({ title, dateISO, body, timeBn })'), '');
  check('প্যাডে সময় থাকলে "সময়:" দেখায়', appjsSrc.includes('সময়: ${esc(timeBn)}'), '');
  check('openPad সময়ের প্যারামিটার প্যাডে পাঠায়', appjsSrc.includes('function openPad(title, dateISO, body, timeBn)') && appjsSrc.includes('padHTML({ title, dateISO, body, timeBn })'), '');
  const dlDues = appjsSrc.slice(appjsSrc.indexOf('async function downloadDues'), appjsSrc.indexOf('async function downloadLedger'));
  check('চাঁদার ডাউনলোডে মডারেটরের তারিখ আজকেরটাই (ইনপুট থেকে নয়)', dlDues.includes("modOnly ? new Date().toISOString().slice(0, 10) : ($('duesDlDate').value"), '');
  check('চাঁদার ডাউনলোডে মডারেটরকে এখনকার সময় দেওয়া হয়', dlDues.includes('modOnly ? nowTime12() : null'), '');
  check('চাঁদার ডাউনলোডে এডমিনের তারিখ ইনপুট থেকেই আসে', dlDues.includes("$('duesDlDate').value"), '');
  const dlLed = appjsSrc.slice(appjsSrc.indexOf('async function downloadLedger'), appjsSrc.indexOf('async function deleteLedger', appjsSrc.indexOf('async function downloadLedger')));
  check('আয়-ব্যয়ের ডাউনলোডে মডারেটরের তারিখ আজকেরটাই (ইনপুট থেকে নয়)', dlLed.includes("modOnly ? new Date().toISOString().slice(0, 10) : ($('ledDlDate').value"), '');
  check('আয়-ব্যয়ের ডাউনলোডে মডারেটরকে এখনকার সময় দেওয়া হয়', dlLed.includes('modOnly ? nowTime12() : null'), '');
  check('আয়-ব্যয়ের ডাউনলোডে এডমিনের তারিখ ইনপুট থেকেই আসে', dlLed.includes("$('ledDlDate').value"), '');

  // ============ 5. চাঁদার পেজ থেকে নকল কন্ট্রোল বাদ (v1.14) ============
  check('চাঁদার সারিতে মাসিক অংকের ইনপুট নেই (dueAmt- নেই)', !duesFn.includes('dueAmt-'), '');
  check('চাঁদার সারিতে "অংক বদলান" বোতাম নেই', !duesFn.includes('>অংক বদলান</button>'), '');
  check('saveDuesAmount ফাংশন আর নেই', !appjsSrc.includes('function saveDuesAmount') && !appjsSrc.includes('saveDuesAmount('), '');
  check('চাঁদার সারিতে আলাদা [ইডিট] বোতামের div নেই', !duesFn.includes('<div style="margin-top:4px"><button class="btn sm" onclick="openDuesEdit'), '');
  // ইনলাইন [ইডিট][মুছুন] (v1.13) আগের মতোই আছে
  const payLine = duesFn.slice(duesFn.indexOf('p.payments.map((x) =>'), duesFn.indexOf(").join('')", duesFn.indexOf('p.payments.map((x) =>')));
  check('চাঁদার জমার লাইনে ইনলাইন [ইডিট] এখনো আছে', payLine.includes('openDuesEdit(${p.user_id})'), '');
  check('চাঁদার জমার লাইনে [মুছুন] এখনো আছে', payLine.includes('deletePay(${x.id})'), '');
  const ledLine = duesFn.slice(duesFn.indexOf('(p.ledger_entries || []).map((r) =>'));
  check('লেজার লাইনে ইনলাইন [ইডিট] এখনো আছে', ledLine.includes('editDuesLedgerEntry(${r.id}, ${p.user_id})'), '');
  check('লেজার লাইনে ইনলাইন [মুছুন] এখনো আছে', ledLine.includes('deleteDuesLedgerEntry(${r.id}, ${p.user_id})'), '');
  check('ইডিট প্যানেল (openDuesEdit) এখনো আছে — ইনলাইন বোতাম থেকে খোলে', appjsSrc.includes('function openDuesEdit(userId)'), '');
  // মাসিক অংক বদলানো এডমিন প্যানেলেই আছে
  check('এডমিন প্যানেলে মাসিক অংক বদলানো আছে (savePayer + editAmount)', appjsSrc.includes('function savePayer') && htmlSrc.includes('id="editAmount"') && htmlSrc.includes('মাসিক অংক (৳)'), '');

  // ============ 6. চাঁদার নিয়ম একই আছে — এডমিন প্যানেলের পথে অংক বদলানো যায় ============
  const amtBefore = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafBefore = (amtBefore.j.payers || []).find((p) => p.user_id === shafId);
  // সিডে মাসিক অংক বসানো থাকে না (লাইভ অ্যাপে এডমিন বসিয়েছেন) — pg-mem-এ null-ই ঠিক
  check('শাফায়েত চাঁদার তালিকায় আছেন (সিডে অংক null)', !!shafBefore && shafBefore.monthly_amount == null, JSON.stringify(shafBefore && shafBefore.monthly_amount));
  const amtSet = await req(`/api/admin/payers/${shafId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 600 }) }, adminTok);
  check('এডমিন প্যানেলের পথে মাসিক অংক ৬০০ করা যায়', amtSet.status === 200, JSON.stringify(amtSet.j));
  const amtAfter = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafAfter = (amtAfter.j.payers || []).find((p) => p.user_id === shafId);
  check('চাঁদার পাতায় অংক এখন ৬০০ দেখায়', !!shafAfter && Number(shafAfter.monthly_amount) === 600, JSON.stringify(shafAfter && shafAfter.monthly_amount));
  const amtBack = await req(`/api/admin/payers/${shafId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 500 }) }, adminTok);
  check('অংক আবার ৫০০-তে ফেরানো হয়েছে', amtBack.status === 200, JSON.stringify(amtBack.j));
  // চাঁদার জমা + মোটের হিসাব আগের মতোই
  const payDec = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: shafId, month: 12, year: 2026, amount: 500, method: 'বিকাশ', trxid: 'V114A', entry_date: '2026-12-03' }) }, adminTok);
  check('ডিসেম্বরে শাফায়েতের চাঁদার জমা হয় (এডমিন, TrxID-সহ)', payDec.status === 200 && payDec.j.payment && payDec.j.payment.id, JSON.stringify(payDec.j));
  const decMix = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec = (decMix.j.payers || []).find((p) => p.user_id === shafId);
  check('ডিসেম্বরে মোট ৫০০ (চাঁদার নিয়ম একই)', !!shafDec && Number(shafDec.month_total) === 500, JSON.stringify(shafDec && shafDec.month_total));
  await req(`/api/dues/${payDec.j.payment.id}`, { method: 'DELETE' }, adminTok);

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
