// v1.8 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v18.js
// মালিকের ২টি কাজ (২০২৬-১২-০২, "Hya, dui-tai kore dao"):
//  ১. TrxID বাধ্যতামূলক — বিকাশ/নগদ/রকেটে TrxID ছাড়া জমা হয় না (ক্যাশে লাগে না)।
//     কারণ: শামীমের যাচাই বাকি বিকাশ ৳২০০ জমায় TrxID ছিলো না — TrxID-র ঘর optional
//     ছিলো বলে সে খালি রেখে জমা দিয়েছিলো, এডমিনের মিলানোর কিছু ছিলো না।
//  ২. চাঁদার মাস ফর্ম থেকে আসে — জমা দেওয়ার ফর্মের ভিতরেই "কোন মাসের চাঁদা" বাছাই
//     থাকে; তারিখ বদলালে ফর্মের মাস সেই তারিখের মাসে মিলে যায়; জমা দেওয়ার পর ওই
//     মাসের তালিকাটাই দেখায়। আগে মাস আসতো উপরের দেখার dropdown থেকে (ডিসেম্বর),
//     তাই অক্টোবরের হিসাব ডিসেম্বরে উঠতো।
//  ৩. হোম ব্যানার — এডমিন (শুধু Super Admin) হোম পেজের উপরের ব্যানার বদলাতে পারেন:
//     ছবি (দলগত ছবি, ডিফল্ট) / ইউটিউব ভিডিও (লিংক দিলেই হয়, ফাইল আপলোড নয় —
//     Render free ডিস্ক ephemeral) / নোটিশ (শিরোনাম+লেখা)। সবাই লগইন ছাড়াও দেখতে পারেন।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');

const PORT = 3464;
const BASE = `http://127.0.0.1:${PORT}`;
const NOW_M = new Date().getMonth() + 1;
const NOW_Y = new Date().getFullYear();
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
  const r = await srv.query(`SELECT id, name, phone, login_id, category, post, role, is_moderator, monthly_payer, monthly_amount FROM users WHERE name=$1`, [name]);
  return r.rows[0] || null;
}
async function payerRow(token, month, year, name) {
  const d = await req(`/api/dues?month=${month}&year=${year}`, {}, token);
  return (d.j.payers || []).find((p) => p.name === name) || null;
}

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin + সাধারণ সদস্য + মডারেটর
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const normal = await registerUser('01710000011', 'পরীক্ষা সদস্য', '01710000011', '1111');
  const normalTok = normal.token;
  const normalId = normal.user.id;
  const mod = await registerUser('01710000012', 'মডারেটর পরীক্ষা', '01710000012', '2222');
  const modId = mod.user.id;
  const mkMod = await req(`/api/admin/moderators/${modId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // ============ 2. TrxID বাধ্যতামূলক (সার্ভার) — নিজের জমা ============
  const noTrxBkash = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', entry_date: '2026-12-02' }) }, normalTok);
  check('সদস্য বিকাশে TrxID ছাড়া জমা দিতে পারে না (৪০০)', noTrxBkash.status === 400 && String(noTrxBkash.j.error || '').includes('TrxID'), 'got ' + noTrxBkash.status + ' ' + JSON.stringify(noTrxBkash.j));
  const noTrxNagad = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'নগদ', trxid: '   ', entry_date: '2026-12-02' }) }, normalTok);
  check('শুধু ফাঁকা TrxID দিলেও হয় না (৪০০)', noTrxNagad.status === 400, 'got ' + noTrxNagad.status);
  const noTrxRocket = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'রকেট', entry_date: '2026-12-02' }) }, normalTok);
  check('রকেটে TrxID ছাড়া জমা হয় না (৪০০)', noTrxRocket.status === 400, 'got ' + noTrxRocket.status);
  const withTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', trxid: 'TRXV18A', entry_date: '2026-12-02' }) }, normalTok);
  check('বিকাশে TrxID দিলে জমা হয় (যাচাই বাকি)', withTrx.status === 200 && withTrx.j.payment.status === 'যাচাই বাকি' && withTrx.j.payment.trxid === 'TRXV18A', JSON.stringify(withTrx.j));
  const cashNoTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'হাতে ক্যাশ', entry_date: '2026-12-02' }) }, normalTok);
  check('হাতে ক্যাশে TrxID ছাড়া জমা হয়', cashNoTrx.status === 200 && cashNoTrx.j.payment.status === 'যাচাই বাকি', JSON.stringify(cashNoTrx.j));

  // ============ 3. TrxID বাধ্যতামূলক — এডমিন অন্যের নামে + মডারেটর ============
  const adminNoTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: normalId, month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', entry_date: '2026-12-02' }) }, adminTok);
  check('এডমিন অন্যের নামে বিকাশে TrxID ছাড়া লিখতে পারেন না (৪০০)', adminNoTrx.status === 400, 'got ' + adminNoTrx.status);
  const adminWithTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: normalId, month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', trxid: 'TRXV18B', entry_date: '2026-12-02' }) }, adminTok);
  check('এডমিন অন্যের নামে TrxID দিয়ে লিখতে পারেন (পরিশোধ)', adminWithTrx.status === 200 && adminWithTrx.j.payment.status === 'পরিশোধ' && adminWithTrx.j.payment.trxid === 'TRXV18B', JSON.stringify(adminWithTrx.j));
  const modNoTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', entry_date: '2026-12-02' }) }, modTok);
  check('মডারেটর নিজের বিকাশ জমায় TrxID ছাড়া পারে না (৪০০)', modNoTrx.status === 400, 'got ' + modNoTrx.status);
  const modWithTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ month: NOW_M, year: NOW_Y, amount: 100, method: 'নগদ', trxid: 'TRXV18C', entry_date: '2026-12-02' }) }, modTok);
  check('মডারেটর নিজের জমায় TrxID দিলে হয় (যাচাই বাকি)', modWithTrx.status === 200 && modWithTrx.j.payment.status === 'যাচাই বাকি', JSON.stringify(modWithTrx.j));
  const modOther = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: normalId, month: NOW_M, year: NOW_Y, amount: 100, method: 'বিকাশ', trxid: 'TRXV18D', entry_date: '2026-12-02' }) }, modTok);
  check('মডারেটর TrxID দিলেও অন্যের নামে জমা দিতে পারে না (৪০৩)', modOther.status === 403, 'got ' + modOther.status);

  // ============ 4. TrxID বাধ্যতামূলক — চাঁদা এডিট (PUT /api/dues/:id) ============
  const cashPay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: normalId, month: NOW_M, year: NOW_Y, amount: 50, method: 'হাতে ক্যাশ', entry_date: '2026-12-02' }) }, adminTok);
  check('এডিট পরীক্ষার জন্য ক্যাশ জমা লেখা হয়েছে', cashPay.status === 200, JSON.stringify(cashPay.j));
  const payId = cashPay.j.payment.id;
  const putNoTrx = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 50, method: 'বিকাশ', trxid: '', status: 'পরিশোধ', entry_date: '2026-12-02' }) }, adminTok);
  check('চাঁদা এডিটে বিকাশে TrxID ছাড়া হয় না (৪০০)', putNoTrx.status === 400, 'got ' + putNoTrx.status);
  const putWithTrx = await req(`/api/dues/${payId}`, { method: 'PUT', body: JSON.stringify({ amount: 50, method: 'বিকাশ', trxid: 'TRXV18PUT', status: 'পরিশোধ', entry_date: '2026-12-02' }) }, adminTok);
  check('চাঁদা এডিটে TrxID দিলে হয়', putWithTrx.status === 200 && putWithTrx.j.payment.trxid === 'TRXV18PUT', JSON.stringify(putWithTrx.j));

  // ============ 5. চাঁদার মাস ফর্ম থেকে আসে (সার্ভার) ============
  const oct = await registerUser('01710000013', 'মাস পরীক্ষা', '01710000013', '3333');
  const octId = oct.user.id;
  await req(`/api/admin/payers/${octId}`, { method: 'PUT', body: JSON.stringify({ monthly_payer: true, monthly_amount: 100 }) }, adminTok);
  // অক্টোবরের চাঁদা, তারিখ ডিসেম্বরের — মাস ১০-এই উঠতে হবে, ১২-তে নয়
  const octPay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: octId, month: 10, year: 2026, amount: 100, method: 'হাতে ক্যাশ', entry_date: '2026-12-02' }) }, adminTok);
  check('অক্টোবরের চাঁদা (তারিখ ডিসেম্বর) লেখা হয়েছে', octPay.status === 200 && octPay.j.payment.month === 10 && octPay.j.payment.year === 2026, JSON.stringify(octPay.j));
  const octRow = await payerRow(adminTok, 10, 2026, 'মাস পরীক্ষা');
  check('অক্টোবরের তালিকায় মাস পরীক্ষার মাসের মোট ৳১০০', octRow && octRow.month_total === 100 && (octRow.payments || []).some((x) => x.id === octPay.j.payment.id), JSON.stringify(octRow));
  const decRow = await payerRow(adminTok, 12, 2026, 'মাস পরীক্ষা');
  check('ডিসেম্বরের তালিকায় অক্টোবরের জমা নেই (মাসের মোট ৳০)', decRow && decRow.month_total === 0 && !(decRow.payments || []).some((x) => x.id === octPay.j.payment.id), JSON.stringify(decRow));
  // শুধু অক্টোবর নয় — যেকোনো মাস (যেমন আগস্ট ২০২৬): তারিখ ডিসেম্বর হলেও মাস ৮-এই উঠবে
  const augPay = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: octId, month: 8, year: 2026, amount: 50, method: 'হাতে ক্যাশ', entry_date: '2026-12-02' }) }, adminTok);
  check('আগস্টের চাঁদাও (তারিখ ডিসেম্বর) লেখা হয়েছে', augPay.status === 200 && augPay.j.payment.month === 8 && augPay.j.payment.year === 2026, JSON.stringify(augPay.j));
  const augRow = await payerRow(adminTok, 8, 2026, 'মাস পরীক্ষা');
  check('আগস্টের তালিকায় মাস পরীক্ষার মাসের মোট ৳৫০', augRow && augRow.month_total === 50 && (augRow.payments || []).some((x) => x.id === augPay.j.payment.id), JSON.stringify(augRow));
  const decRow2 = await payerRow(adminTok, 12, 2026, 'মাস পরীক্ষা');
  check('ডিসেম্বরের তালিকায় আগস্টের জমাও নেই (মাসের মোট এখনো ৳০)', decRow2 && decRow2.month_total === 0 && !(decRow2.payments || []).some((x) => x.id === augPay.j.payment.id), JSON.stringify(decRow2));

  // ============ 7. হোম ব্যানার (v1.8) ============
  const bannerDefault = await req('/api/home-banner');
  check('ব্যানার ডিফল্ট ছবি (লগইন ছাড়া)', bannerDefault.status === 200 && bannerDefault.j.type === 'photo', JSON.stringify(bannerDefault.j));
  const bannerBad = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'https://example.com/not-youtube' }) }, adminTok);
  check('ইউটিউব নয় এমন ভিডিও লিংক দিলে ৪০০', bannerBad.status === 400, 'got ' + bannerBad.status);
  const bannerBad2 = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'hello' }) }, adminTok);
  check('অকার্যকর লিংক দিলে ৪০০', bannerBad2.status === 400, 'got ' + bannerBad2.status);
  const bannerBadType = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'gif', video_url: '' }) }, adminTok);
  check('ভুল ধরন দিলে ৪০০', bannerBadType.status === 400, 'got ' + bannerBadType.status);
  const bannerNonAdmin = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, normalTok);
  check('সাধারণ সদস্য ব্যানার বদলাতে পারে না (৪০৩)', bannerNonAdmin.status === 403, 'got ' + bannerNonAdmin.status);
  const bannerMod = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, modTok);
  check('মডারেটর ব্যানার বদলাতে পারে না (৪০৩)', bannerMod.status === 403, 'got ' + bannerMod.status);
  const bannerVideo = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, adminTok);
  check('এডমিন ইউটিউব ভিডিও বসাতে পারেন (video_id বের হয়েছে)', bannerVideo.status === 200 && bannerVideo.j.banner.type === 'video' && bannerVideo.j.banner.video_id === 'dQw4w9WgXcQ', JSON.stringify(bannerVideo.j));
  const bannerVideoRead = await req('/api/home-banner');
  check('লগইন ছাড়া ভিডিও ব্যানার দেখা যায় (video_id সহ)', bannerVideoRead.j.type === 'video' && bannerVideoRead.j.video_id === 'dQw4w9WgXcQ', JSON.stringify(bannerVideoRead.j));
  const bannerShort = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'video', video_url: 'https://youtu.be/dQw4w9WgXcQ' }) }, adminTok);
  check('youtu.be ছোট লিংকও চলে', bannerShort.status === 200 && bannerShort.j.banner.video_id === 'dQw4w9WgXcQ', JSON.stringify(bannerShort.j));
  const bannerNotice = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'notice', notice_title: 'জরুরি নোটিশ', notice_text: 'আগামী শুক্রবার সভা হবে।' }) }, adminTok);
  check('এডমিন নোটিশ বসাতে পারেন', bannerNotice.status === 200 && bannerNotice.j.banner.type === 'notice' && bannerNotice.j.banner.notice_title === 'জরুরি নোটিশ' && bannerNotice.j.banner.notice_text === 'আগামী শুক্রবার সভা হবে।', JSON.stringify(bannerNotice.j));
  const bannerNoticeRead = await req('/api/home-banner');
  check('লগইন ছাড়া নোটিশ ব্যানার দেখা যায়', bannerNoticeRead.j.type === 'notice' && bannerNoticeRead.j.notice_title === 'জরুরি নোটিশ', JSON.stringify(bannerNoticeRead.j));
  const bannerClear = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'notice', notice_title: '', notice_text: '' }) }, adminTok);
  check('নোটিশ খালি করে সেভ করলে ছবিতে ফিরে যায়', bannerClear.status === 200 && bannerClear.j.banner.type === 'photo', JSON.stringify(bannerClear.j));
  const bannerPhoto = await req('/api/admin/home-banner', { method: 'PUT', body: JSON.stringify({ type: 'photo' }) }, adminTok);
  check('ছবি বাছাই করলে ব্যানার ছবি হয়', bannerPhoto.status === 200 && bannerPhoto.j.banner.type === 'photo', JSON.stringify(bannerPhoto.j));

  // ============ 6. ক্লায়েন্ট সোর্স যাচাই ============
  const htmlSrc = require('fs').readFileSync('./public/index.html', 'utf8');
  check('ফর্মে "কোন মাসের চাঁদা" বাছাই আছে (নিজের ফর্ম)', htmlSrc.includes('payFormMonth') && htmlSrc.includes('কোন মাসের চাঁদা'));
  check('ফর্মে "কোন মাসের চাঁদা" বাছাই আছে (এডমিন ফর্ম)', htmlSrc.includes('adminFormMonth'));
  check('তারিখ বদলালে ফর্মের মাস মেলায় (নিজের ফর্ম)', htmlSrc.includes("syncFormMonth('payDate','payFormMonth','payFormYear')"));
  check('তারিখ বদলালে ফর্মের মাস মেলায় (এডমিন ফর্ম)', htmlSrc.includes("syncFormMonth('adminPayDate','adminFormMonth','adminFormYear')"));
  const appjsSrc = require('fs').readFileSync('./public/app.js', 'utf8');
  check('submitPay ফর্মের মাস পাঠায় (দেখার মাস নয়)', appjsSrc.includes("$('payFormMonth').value") && appjsSrc.includes("$('payFormYear').value"));
  check('adminRecordPay ফর্মের মাস পাঠায় (দেখার মাস নয়)', appjsSrc.includes("$('adminFormMonth').value") && appjsSrc.includes("$('adminFormYear').value"));
  check('জমা দেওয়ার বডিতে আর দেখার মাস (duesMonth) নেই', !appjsSrc.includes("month: $('duesMonth').value"));
  check('syncFormMonth ফাংশন আছে', appjsSrc.includes('function syncFormMonth'));
  check('syncFormMonth শুধু এডমিন/মডারেটরের জন্য কাজ করে', appjsSrc.includes("me.role === 'super_admin' || me.is_moderator") && appjsSrc.includes('function syncFormMonth'));
  check('ফর্মের মাস বাছাই শুধু সব মাস দেখতে পারলে দেখায়', appjsSrc.includes("$('payFormMonthRow').classList.toggle('hidden', !j.can_view_all)"));
  check('ফর্মের মাস বাছাইয়ে পুরো ১২ মাস + সাল (অক্টোবর শুধু নয়)', appjsSrc.includes("for (const id of ['duesMonth', 'ledMonth', 'payFormMonth', 'adminFormMonth', 'ipsMonth', 'ipsFormMonth'])") && appjsSrc.includes("for (const id of ['duesYear', 'ledYear', 'payFormYear', 'adminFormYear', 'ipsYear', 'ipsFormYear'])"));
  check('জমা দেওয়ার পর ওই মাসের তালিকা দেখায়', appjsSrc.includes("$('duesMonth').value = m;"));
  check('ক্লায়েন্টে TrxID ছাড়া জমা আটকায়', appjsSrc.includes("TrxID দিন"));
  const srvSrc = require('fs').readFileSync('./server.js', 'utf8');
  check('সার্ভারে TrxID বাধ্যতামূলক (বিকাশ/নগদ/রকেট)', srvSrc.includes("['বিকাশ', 'নগদ', 'রকেট'].includes(method)") && srvSrc.includes("TrxID দিন"));
  check('সার্ভারে হোম ব্যানার এন্ডপয়েন্ট আছে', srvSrc.includes("'/api/home-banner'") && srvSrc.includes("'/api/admin/home-banner'") && srvSrc.includes('function youtubeId'));
  check('হোম পেজে ব্যানার কন্টেইনার আছে', htmlSrc.includes('id="homeBanner"'));
  check('এডমিন প্যানেলে হোম ব্যানার সেকশন আছে', htmlSrc.includes('হোম ব্যানার') && htmlSrc.includes('bannerType') && htmlSrc.includes('bannerVideoUrl') && htmlSrc.includes('bannerNoticeTitle'));
  check('ক্লায়েন্ট ব্যানার লোড করে (লগইন ছাড়াও)', appjsSrc.includes('function loadBanner') && appjsSrc.includes("fetch('/api/home-banner')"));
  check('ভিডিও ব্যানার ইউটিউব embed হিসেবে দেখায়', appjsSrc.includes('youtube.com/embed/'));
  check('ব্যানার ভিডিও/নোটিশের CSS আছে', require('fs').readFileSync('./public/style.css', 'utf8').includes('.banner-video'));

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
