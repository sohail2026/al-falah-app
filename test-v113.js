// v1.13 test — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v113.js
// মালিকের v1.13 তালিকা (২০২৬-১২-০৪, মালিক নিজে নিশ্চিত করেছেন):
//  1. গ্যালারি পুরোপুরি তুলে দেওয়া — হোমের কার্ড + এডমিন প্যানেলের ফরম +
//     সার্ভার এন্ডপয়েন্ট + gallery টেবিল (Neon-এ পুরনো টেবিলটা থাকবে,
//     শুধু আর পৌঁছানো যাবে না — DROP TABLE করা হয়নি)।
//  2. চাঁদার সারিতেই ইনলাইন ইডিট/মুছুন — পরিশোধ হওয়া প্রত্যেক টাকার পাশে
//     (নভেম্বর হোক বা ডিসেম্বর, চাঁদার জমা হোক বা লেজারের আয়), ঠিক
//     তাহসানের ডিসেম্বরের "হাতে ক্যাশ ৳৫০০ মুছুন"-এর মতো। চাঁদার নিয়ম
//     (অংক, অবস্থা, কে দিতে পারে, মাস/সাল, TrxID, মোটের হিসাব) একটুও বদলায়নি।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');
const fs = require('fs');
const path = require('path');

const PORT = 3467;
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
  const normal = await registerUser('01710000112', 'ভি১১৩ সদস্য', '01710000112', '1111');
  const normalTok = normal.token;
  const mod = await registerUser('01710000113', 'ভি১১৩ মডারেটর', '01710000113', '2222');
  const modId = mod.user.id;
  const mkMod = await req(`/api/admin/moderators/${modId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // সিড থেকে শাফায়েতের id (নভেম্বরের সিড জমা 'Safaeat Alam' নামে আছে)
  const members = await req('/api/members', {}, adminTok);
  const shaf = (members.j.members || []).find((m) => m.name === 'শাফায়েত আলম');
  check('সিডে শাফায়েত আলম আছেন', !!shaf, JSON.stringify((members.j.members || []).slice(0, 3)));
  const shafId = shaf && shaf.id;

  // ============ 2. গ্যালারি পুরোপুরি নেই — এন্ডপয়েন্ট ৪০৪/ফলব্যাক ============
  // (GET-এর জন্য সার্ভারে SPA ফলব্যাক আছে — মিলছে না এমন যেকোনো GET-এ
  // হোম পেজের HTML আসে; তাই GET /api/gallery-তে গ্যালারির JSON নয়, HTML আসে।)
  const galGet = await req('/api/gallery');
  check('GET /api/gallery আর নেই (গ্যালারি JSON নয়, হোম পেজের HTML আসে)', galGet.status === 200 && galGet.text.includes('<!DOCTYPE html>') && !('items' in galGet.j), 'got ' + galGet.status);
  const galPost = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'x', photo_data: 'data:image/png;base64,AAA' }) }, adminTok);
  check('POST /api/admin/gallery আর নেই (৪০৪)', galPost.status === 404, 'got ' + galPost.status);
  const galUp = await req('/api/admin/gallery/upload-video', { method: 'POST', body: JSON.stringify({}) }, adminTok);
  check('POST /api/admin/gallery/upload-video আর নেই (৪০৪)', galUp.status === 404, 'got ' + galUp.status);
  const galDel = await req('/api/admin/gallery/1', { method: 'DELETE' }, adminTok);
  check('DELETE /api/admin/gallery/:id আর নেই (৪০৪)', galDel.status === 404, 'got ' + galDel.status);

  // ============ 3. গ্যালারি পুরোপুরি নেই — সোর্স চেক ============
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  const htmlSrc = fs.readFileSync('./public/index.html', 'utf8');
  const appjsSrc = fs.readFileSync('./public/app.js', 'utf8');
  const cssSrc = fs.readFileSync('./public/style.css', 'utf8');
  check('সার্ভারে গ্যালারির কিছু নেই (টেবিল/এন্ডপয়েন্ট/uploadVideo)', !/gallery/i.test(srvSrc) && !srvSrc.includes('uploadVideo') && !srvSrc.includes('/api/gallery'), '');
  check('হোম/এডমিন প্যানেলে গ্যালারির কার্ড নেই', !htmlSrc.includes('গ্যালারি') && !htmlSrc.includes('galleryGrid') && !htmlSrc.includes('galFile') && !htmlSrc.includes('galleryAdminList') && !htmlSrc.includes('addGalleryItem'), '');
  check('ক্লায়েন্টে গ্যালারি ফাংশন নেই', !appjsSrc.includes('function loadGallery') && !appjsSrc.includes('function loadGalleryAdmin') && !appjsSrc.includes('function addGalleryItem') && !appjsSrc.includes('function deleteGalleryItem') && !appjsSrc.includes('function videoDuration') && !appjsSrc.includes('galleryVideoGone'), '');
  check('ক্লায়েন্টে গ্যালারির ডাক নেই (loadGallery কল নেই)', !appjsSrc.includes('loadGallery(') && !appjsSrc.includes('loadGalleryAdmin('), '');
  check('স্টাইলে গ্যালারি ভিডিওর CSS নেই', !cssSrc.includes('.doc video'), '');

  // ============ 4. নভেম্বর: লেজার জমা — ইনলাইন মুছুনের পথ (DELETE /api/ledger) ============
  const novBefore = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov = (novBefore.j.payers || []).find((p) => p.user_id === shafId);
  const seedLed = (shafNov && shafNov.ledger_entries || []).find((r) => r.person_name === 'Safaeat Alam' && Number(r.amount) === 500);
  check('নভেম্বরে শাফায়েতের সিড লেজার জমা ৳৫০০ ledger_entries-এ আসে', !!seedLed && Number(shafNov.month_total) === 500, JSON.stringify(shafNov && shafNov.ledger_entries));
  // মডারেটর/সদস্য মুছতে পারে না — শুধু এডমিন (ইনলাইন মুছুন বোতামও শুধু এডমিনের)
  const delMod = await req(`/api/ledger/${seedLed.id}`, { method: 'DELETE' }, modTok);
  check('মডারেটর লেজার জমা মুছতে পারে না (৪০৩)', delMod.status === 403, 'got ' + delMod.status);
  const delMember = await req(`/api/ledger/${seedLed.id}`, { method: 'DELETE' }, normalTok);
  check('সাধারণ সদস্য লেজার জমা মুছতে পারে না (৪০৩)', delMember.status === 403, 'got ' + delMember.status);
  const delOk = await req(`/api/ledger/${seedLed.id}`, { method: 'DELETE' }, adminTok);
  check('এডমিন লেজার জমা মুছতে পারেন', delOk.status === 200 && delOk.j.ok === true, JSON.stringify(delOk.j));
  const novAfterDel = await req('/api/dues?month=11&year=2026', {}, adminTok);
  const shafNov2 = (novAfterDel.j.payers || []).find((p) => p.user_id === shafId);
  check('মোছার পর নভেম্বরে শাফায়েতের মোট ০, ledger_entries খালি', !!shafNov2 && Number(shafNov2.month_total) === 0 && (shafNov2.ledger_entries || []).length === 0, JSON.stringify(shafNov2 && shafNov2.month_total));

  // ============ 5. ডিসেম্বর (নাঈমের মতো কেস): লেজার জমা — ইনলাইন ইডিটের পথ ============
  const ledDec = await req('/api/ledger', { method: 'POST', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'শাফায়েত আলম', amount: 200, entry_date: '2026-12-05', note: 'v113' }) }, adminTok);
  check('ডিসেম্বরে শাফায়েতের লেজার জমা ৳২০০ দেওয়া যায়', ledDec.status === 200 && ledDec.j.entry && ledDec.j.entry.id, JSON.stringify(ledDec.j));
  const ledDecId = ledDec.j.entry && ledDec.j.entry.id;
  const decBefore = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec = (decBefore.j.payers || []).find((p) => p.user_id === shafId);
  check('ডিসেম্বরে শাফায়েতের ৳২০০ ledger_entries-এ আসে (নাঈমের কেস)', !!shafDec && (shafDec.ledger_entries || []).some((r) => r.id === ledDecId && Number(r.amount) === 200) && Number(shafDec.month_total) === 200, JSON.stringify(shafDec && shafDec.ledger_entries));
  // ইনলাইন ইডিটের পথ (prompt-এ অংক বদলানো → PUT /api/ledger/:id)
  const ledPut = await req(`/api/ledger/${ledDecId}`, { method: 'PUT', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'শাফায়েত আলম', amount: 250, entry_date: '2026-12-05', note: 'v113' }) }, adminTok);
  check('লেজার জমার অংক বদলানো যায় (২০০ → ২৫০)', ledPut.status === 200 && ledPut.j.entry && Number(ledPut.j.entry.amount) === 250, JSON.stringify(ledPut.j));
  const decAfter = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec2 = (decAfter.j.payers || []).find((p) => p.user_id === shafId);
  check('ইডিটের পর ডিসেম্বরের মোট ২৫০', !!shafDec2 && Number(shafDec2.month_total) === 250, JSON.stringify(shafDec2 && shafDec2.month_total));
  const ledPutMod = await req(`/api/ledger/${ledDecId}`, { method: 'PUT', body: JSON.stringify({ kind: 'income', category: 'ব্যক্তিগত অনুদান', person_name: 'শাফায়েত আলম', amount: 999, entry_date: '2026-12-05', note: 'v113' }) }, modTok);
  check('মডারেটর লেজার জমা বদলাতে পারে না (৪০৩)', ledPutMod.status === 403, 'got ' + ledPutMod.status);

  // ============ 6. চাঁদার নিয়ম একই আছে — dues জমা + মোটের হিসাব ============
  const payDec = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: shafId, month: 12, year: 2026, amount: 500, method: 'বিকাশ', trxid: 'V113A', entry_date: '2026-12-03' }) }, adminTok);
  check('ডিসেম্বরে শাফায়েতের চাঁদার জমা হয় (এডমিন, TrxID-সহ)', payDec.status === 200 && payDec.j.payment && payDec.j.payment.id, JSON.stringify(payDec.j));
  const payId = payDec.j.payment && payDec.j.payment.id;
  const decMix = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec3 = (decMix.j.payers || []).find((p) => p.user_id === shafId);
  check('ডিসেম্বরে মোট = চাঁদা ৫০০ + লেজার ২৫০ = ৭৫০', !!shafDec3 && Number(shafDec3.month_total) === 750 && (shafDec3.payments || []).length === 1 && (shafDec3.ledger_entries || []).length === 1, JSON.stringify(shafDec3 && { mt: shafDec3.month_total, pay: shafDec3.payments, led: shafDec3.ledger_entries }));
  const payNoTrx = await req('/api/dues/pay', { method: 'POST', body: JSON.stringify({ user_id: shafId, month: 12, year: 2026, amount: 100, method: 'বিকাশ', trxid: '', entry_date: '2026-12-03' }) }, adminTok);
  check('বিকাশে TrxID ছাড়া জমা হয় না (নিয়ম একই)', payNoTrx.status === 400, 'got ' + payNoTrx.status);
  const delPay = await req(`/api/dues/${payId}`, { method: 'DELETE' }, adminTok);
  check('চাঁদার জমা মুছে ফেলা যায় (আগের নিয়ম)', delPay.status === 200 && delPay.j.ok === true, JSON.stringify(delPay.j));
  const decAfterPayDel = await req('/api/dues?month=12&year=2026', {}, adminTok);
  const shafDec4 = (decAfterPayDel.j.payers || []).find((p) => p.user_id === shafId);
  check('চাঁদার জমা মোছার পর মোট আবার ২৫০ (শুধু লেজার)', !!shafDec4 && Number(shafDec4.month_total) === 250, JSON.stringify(shafDec4 && shafDec4.month_total));
  // পরিষ্কার — পরীক্ষার লেজার জমাটা মুছে দেওয়া
  await req(`/api/ledger/${ledDecId}`, { method: 'DELETE' }, adminTok);

  // ============ 7. ইনলাইন ইডিট/মুছুন — সোর্স চেক ============
  const duesRender = appjsSrc.slice(appjsSrc.indexOf('async function loadDues'), appjsSrc.indexOf('async function submitPay'));
  check('চাঁদার সারিতে লেজার জমার লাইন রেন্ডার হয়', duesRender.includes('(p.ledger_entries || []).map((r) =>'), '');
  const ledLine = duesRender.slice(duesRender.indexOf('(p.ledger_entries || []).map((r) =>'));
  check('লেজার লাইনে ইনলাইন [ইডিট] আছে', ledLine.includes('editDuesLedgerEntry(${r.id}, ${p.user_id})'), '');
  check('লেজার লাইনে ইনলাইন [মুছুন] আছে', ledLine.includes('deleteDuesLedgerEntry(${r.id}, ${p.user_id})'), '');
  check('লেজার লাইনের বোতাম শুধু এডমিনের (isAdmin শর্ত)', ledLine.includes('isAdmin ?'), '');
  const payLine = duesRender.slice(duesRender.indexOf('p.payments.map((x) =>'), duesRender.indexOf(").join('')", duesRender.indexOf('p.payments.map((x) =>')));
  check('চাঁদার জমার লাইনে ইনলাইন [ইডিট] আছে', payLine.includes('openDuesEdit(${p.user_id})'), '');
  check('চাঁদার জমার লাইনে [মুছুন] আগের মতোই আছে', payLine.includes('deletePay(${x.id})'), '');
  const panelSrc = appjsSrc.slice(appjsSrc.indexOf('function openDuesEdit'), appjsSrc.indexOf('function closeDuesEdit'));
  check('ইডিট প্যানেলের লেজার সারিতেও [মুছুন] আছে', panelSrc.includes('deleteDuesLedgerEntry(${r.id}, ${userId})'), '');
  check('deleteDuesLedgerEntry ফাংশন আছে (DELETE /api/ledger + তালিকা রিফ্রেশ)', appjsSrc.includes('function deleteDuesLedgerEntry') && appjsSrc.includes("api('/api/ledger/' + id, { method: 'DELETE' })") && appjsSrc.includes('loadDues()'), '');
  check('মাসিক অংক বদলানো এডমিন প্যানেলেই আছে (চাঁদার পেজ থেকে বাদ, v1.14)', appjsSrc.includes('function savePayer') && htmlSrc.includes('id="editAmount"') && htmlSrc.includes('মাসিক অংক (৳)'), '');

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
