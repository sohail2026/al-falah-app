// v1.9 test (gallery) — Al-Falah app (pg-mem, কোনো আসল DB লাগে না)
// চালানো: node test-v19.js
// মালিকের v1.9 তালিকার ২ নম্বর (২০২৬-১২-০৩): হোমে বিভিন্ন ছবি ও ভিডিও
//  দেওয়ার অপশন — "গ্যালারি" সেকশন (v1.10: ৩০ সেকেন্ডের সীমা নেই — ভিডিও
//  ১০ মিনিট পর্যন্ত সরাসরি আপলোড অথবা ইউটিউব লিংক; ছবি ও ভিডিও এক ফর্মে):
//  - নতুন টেবিল gallery (photo/video, শিরোনাম, ছবির ডেটা / ইউটিউব লিংক+ID)।
//  - GET /api/gallery পাবলিক (লগইন ছাড়াও সবাই দেখতে পারেন), নতুন আগে (id DESC)।
//  - POST / DELETE শুধু Super Admin (adminOnly) — সাধারণ সদস্য ও মডারেটর ৪০৩।
//  - ছবি ডাটাবেজে থাকে (রিস্টার্টে মুছে না), ১ MB-এর বেশি হলে ৪০০; ভিডিও
//    সরাসরি আপলোড (v1.10) অথবা ইউটিউব লিংক; ভুল লিংকে ৪০০ "সঠিক ইউটিউব লিংক দিন"।
process.env.USE_PGMEM = 'true';
const srv = require('./server.js');

const PORT = 3465;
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
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  // 0. health + seed
  const h = await req('/api/health');
  check('health: db_ready', h.j.db_ready === true, JSON.stringify(h.j));

  // 1. Sohel Super Admin + সাধারণ সদস্য + মডারেটর
  const sohel = await registerUser('01966689599', 'তাহসান আহমেদ সোহেল', '01966689599', '6633');
  check('Sohel Super Admin', sohel.user.role === 'super_admin', JSON.stringify(sohel.user));
  const adminTok = sohel.token;
  const normal = await registerUser('01710000021', 'গ্যালারি সদস্য', '01710000021', '1111');
  const normalTok = normal.token;
  const mod = await registerUser('01710000022', 'গ্যালারি মডারেটর', '01710000022', '2222');
  const modId = mod.user.id;
  const mkMod = await req(`/api/admin/moderators/${modId}`, { method: 'PUT', body: JSON.stringify({ is_moderator: true }) }, adminTok);
  check('মডারেটর বানানো হয়েছে', mkMod.status === 200 && mkMod.j.user.is_moderator === true, JSON.stringify(mkMod.j));
  const modTok = mod.token;

  // ============ 2. GET /api/gallery পাবলিক — শুরুতে খালি ============
  const empty = await req('/api/gallery');
  check('গ্যালারি লগইন ছাড়া দেখা যায় (খালি)', empty.status === 200 && Array.isArray(empty.j.items) && empty.j.items.length === 0, JSON.stringify(empty.j));

  // ============ 3. POST — শুধু Super Admin ============
  const noTok = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'x', photo_data: TINY_PNG }) });
  check('টোকেন ছাড়া গ্যালারিতে যোগ করা যায় না (৪০১)', noTok.status === 401, 'got ' + noTok.status);
  const normalPost = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'x', photo_data: TINY_PNG }) }, normalTok);
  check('সাধারণ সদস্য গ্যালারিতে যোগ করতে পারে না (৪০৩)', normalPost.status === 403, 'got ' + normalPost.status);
  const modPost = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'x', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, modTok);
  check('মডারেটর গ্যালারিতে যোগ করতে পারে না (৪০৩)', modPost.status === 403, 'got ' + modPost.status);

  // ============ 4. POST — ভ্যালিডেশন ============
  const badType = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'audio', title: 'x' }) }, adminTok);
  check('ভুল ধরন দিলে হয় না (৪০০)', badType.status === 400, 'got ' + badType.status);
  const noPhoto = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'ছবি ছাড়া' }) }, adminTok);
  check('ছবি না দিলে হয় না (৪০০)', noPhoto.status === 400, 'got ' + noPhoto.status);
  const notImage = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'x', photo_data: 'data:text/plain;base64,abcd' }) }, adminTok);
  check('ছবি নয় এমন ডেটা দিলে হয় না (৪০০)', notImage.status === 400, 'got ' + notImage.status);
  const bigPhoto = 'data:image/png;base64,' + 'A'.repeat(1400000);
  const tooBig = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'বড় ছবি', photo_data: bigPhoto }) }, adminTok);
  check('১ MB-এর বড় ছবি দিলে হয় না (৪০০)', tooBig.status === 400 && String(tooBig.j.error || '').includes('বড়'), 'got ' + tooBig.status + ' ' + JSON.stringify(tooBig.j));
  const badLink = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'x', video_url: 'https://example.com/video.mp4' }) }, adminTok);
  check('ইউটিউব নয় এমন লিংকে হয় না (৪০০)', badLink.status === 400 && String(badLink.j.error || '').includes('সঠিক ইউটিউব লিংক দিন'), 'got ' + badLink.status + ' ' + JSON.stringify(badLink.j));
  const emptyLink = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'x', video_url: '' }) }, adminTok);
  check('খালি ভিডিও লিংকে হয় না (৪০০)', emptyLink.status === 400, 'got ' + emptyLink.status);

  // ============ 5. POST — ছবি ও ভিডিও যোগ হয় ============
  const photo = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'photo', title: 'মসজিদের সামনে', photo_data: TINY_PNG }) }, adminTok);
  check('ছবি যোগ হয় (শিরোনামসহ)', photo.status === 200 && photo.j.item && photo.j.item.type === 'photo' && photo.j.item.title === 'মসজিদের সামনে' && photo.j.item.photo_data === TINY_PNG, JSON.stringify(photo.j));
  const photoId = photo.j.item && photo.j.item.id;
  const vidWatch = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'মাহফিল', video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) }, adminTok);
  check('watch লিংকের ভিডিও যোগ হয় (video_id বের হয়)', vidWatch.status === 200 && vidWatch.j.item && vidWatch.j.item.type === 'video' && vidWatch.j.item.video_id === 'dQw4w9WgXcQ', JSON.stringify(vidWatch.j));
  const vidShort = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'ছোট লিংক', video_url: 'https://youtu.be/dQw4w9WgXcQ' }) }, adminTok);
  check('youtu.be লিংকের ভিডিও যোগ হয়', vidShort.status === 200 && vidShort.j.item && vidShort.j.item.video_id === 'dQw4w9WgXcQ', JSON.stringify(vidShort.j));
  const vidShorts = await req('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ type: 'video', title: 'শর্টস', video_url: 'https://www.youtube.com/shorts/AbCdEfGhIjK' }) }, adminTok);
  check('shorts লিংকের ভিডিও যোগ হয়', vidShorts.status === 200 && vidShorts.j.item && vidShorts.j.item.video_id === 'AbCdEfGhIjK', JSON.stringify(vidShorts.j));
  const vidShortsId = vidShorts.j.item && vidShorts.j.item.id;

  // ============ 6. GET — নতুন আগে, লগইন ছাড়াও ============
  const list = await req('/api/gallery');
  check('গ্যালারিতে ৪টি আইটেম আছে', list.status === 200 && (list.j.items || []).length === 4, JSON.stringify(list.j));
  check('নতুন আইটেম আগে আসে (id DESC)', (list.j.items || [])[0] && list.j.items[0].id === vidShortsId && list.j.items[0].type === 'video', JSON.stringify((list.j.items || []).map((x) => x.id)));
  check('ভিডিওর video_id জবাবে থাকে', (list.j.items || []).some((x) => x.type === 'video' && x.video_id === 'dQw4w9WgXcQ'), JSON.stringify(list.j));

  // ============ 7. DELETE — শুধু Super Admin ============
  const normalDel = await req(`/api/admin/gallery/${photoId}`, { method: 'DELETE' }, normalTok);
  check('সাধারণ সদস্য মুছতে পারে না (৪০৩)', normalDel.status === 403, 'got ' + normalDel.status);
  const modDel = await req(`/api/admin/gallery/${photoId}`, { method: 'DELETE' }, modTok);
  check('মডারেটর মুছতে পারে না (৪০৩)', modDel.status === 403, 'got ' + modDel.status);
  const adminDel = await req(`/api/admin/gallery/${photoId}`, { method: 'DELETE' }, adminTok);
  check('Super Admin ছবি মুছতে পারেন', adminDel.status === 200 && adminDel.j.ok === true, JSON.stringify(adminDel.j));
  const afterDel = await req('/api/gallery');
  check('মোছার পর ৩টি আইটেম থাকে', (afterDel.j.items || []).length === 3 && !(afterDel.j.items || []).some((x) => x.id === photoId), JSON.stringify(afterDel.j));
  const delMissing = await req('/api/admin/gallery/999999', { method: 'DELETE' }, adminTok);
  check('নেই এমন আইটেম মুছলেও ভুল হয় না (২০০)', delMissing.status === 200, 'got ' + delMissing.status);

  // ============ 8. ক্লায়েন্ট ও সোর্স চেক ============
  const fs = require('fs');
  const srvSrc = fs.readFileSync('./server.js', 'utf8');
  check('সার্ভারে gallery টেবিল ও এন্ডপয়েন্ট আছে', srvSrc.includes('CREATE TABLE IF NOT EXISTS gallery') && srvSrc.includes("'/api/gallery'") && srvSrc.includes("'/api/admin/gallery'") && srvSrc.includes("'/api/admin/gallery/:id'"), '');
  const htmlSrc = fs.readFileSync('./public/index.html', 'utf8');
  check('হোম পেজে গ্যালারি কার্ড আছে (stats-এর পরে)', htmlSrc.includes('গ্যালারি') && htmlSrc.includes('id="galleryGrid"'), '');
  check('এডমিন প্যানেলে গ্যালারি ফর্ম একটাই (ছবি+ভিডিও এক ফর্ম, v1.10)', htmlSrc.includes('galFile') && htmlSrc.includes('galTitle') && htmlSrc.includes('galYoutubeUrl') && htmlSrc.includes('addGalleryItem') && htmlSrc.includes('গ্যালারিতে যোগ করুন') && htmlSrc.includes('galleryAdminList') && !htmlSrc.includes('galPhotoFile') && !htmlSrc.includes('galVideoUrl'), '');
  check('গ্যালারি ফর্মে ৩০ সেকেন্ডের উল্লেখ নেই (v1.10 — ১০ মিনিট পর্যন্ত)', !htmlSrc.includes('৩০ সেকেন্ড') && htmlSrc.includes('১০ মিনিট পর্যন্ত'), '');
  const appjsSrc = fs.readFileSync('./public/app.js', 'utf8');
  check('ক্লায়েন্ট গ্যালারি লোড করে (লগইন ছাড়াও)', appjsSrc.includes('function loadGallery') && appjsSrc.includes("fetch('/api/gallery')"), '');
  check('ক্লায়েন্টে গ্যালারি যোগ/মোছার ফাংশন আছে (v1.10 এক ফর্ম)', appjsSrc.includes('function addGalleryItem') && appjsSrc.includes('function deleteGalleryItem') && appjsSrc.includes('function loadGalleryAdmin'), '');
  check('খালি গ্যালারির লেখা আছে', appjsSrc.includes('এখনো কোনো ছবি/ভিডিও নেই।'), '');
  check('ভিডিও ইউটিউব embed হিসেবে দেখায়', appjsSrc.includes('youtube.com/embed/'), '');
  check('ক্লায়েন্টে ১ MB-এর বেশি ছবি আটকায়', appjsSrc.includes('1024 * 1024') && appjsSrc.includes('১ MB-এর ছোট ছবি দিন'), '');
  check('গ্যালারি ভিডিওর CSS আছে', fs.readFileSync('./public/style.css', 'utf8').includes('.doc .banner-video'), '');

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
