// ============================================================
// আল-ফালাহ ইসলামী সমাজ উন্নয়ন পরিষদ
// Al-Falah Islamic Social Development Council
// দিউপাড়া পূর্বপাড়া, পূর্বধলা, নেত্রকোণা | প্রতিষ্ঠিত ২০২৬
// Stack: Node.js + Express + PostgreSQL (Neon / hosted Postgres)
// Auth: ফোন নম্বর বা Gmail + OTP (প্রথমবার) + ৪ সংখ্যার PIN (পরের বার থেকে PIN-ই লগইন)
// v1.1: সিরিয়াল অর্ডার, মোট হিসাব, PIN লগইন, আয়/ব্যয় আলাদা, মাসের সীমা, ব্যাকআপ
// Roles: super_admin / committee / member
// প্রথম রেজিস্টার করা ব্যবহারকারী স্বয়ংক্রিয়ভাবে Super Admin হয়।
//
// সৎ সীমাবদ্ধতা (README.md-তেও আছে):
//  - আসল SMS OTP-র জন্য পেইড বাংলাদেশি SMS গেটওয়ে লাগবে।
//    গেটওয়ে ছাড়া DEV_OTP=true থাকলে OTP স্ক্রিনে দেখায়
//    (স্পষ্টভাবে "টেস্ট মোড" লেখা থাকে)।
//  - DATABASE_URL ছাড়া সার্ভার চালু হয় কিন্তু API 503 দেয় —
//    ডাটা কখনোই লোকাল ফাইলে (SQLite) যায় না, তাই Render-এ
//    ডাটা হারানোর ঝুঁকি নেই।
//  - uploads/ ফোল্ডারের ফাইল Render ফ্রি টিয়ারে রিস্টার্টে মুছে
//    যেতে পারে; প্রোফাইল ছবি ডাটাবেজে (base64) রাখা হয়।
// ============================================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const PORT = process.env.PORT || 3000;
const DEV_OTP = process.env.DEV_OTP === 'true';
const USE_PGMEM = process.env.USE_PGMEM === 'true';
const SESSION_DAYS = 30;
const OTP_TTL_MIN = 5;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_WRONG = 5;
const OTP_LOCK_MIN = 15;
const REG_TOKEN_TTL_MIN = 30;
const MIN_DATE = '2026-06-03'; // হিসাব শুরু: ৩ জুন ২০২৬

const ORG = {
  name: 'আল-ফালাহ ইসলামী সমাজ উন্নয়ন পরিষদ',
  name_en: 'Al-Falah Islamic Social Development Council',
  address: 'দিউপাড়া পূর্বপাড়া, পূর্বধলা, নেত্রকোণা',
  motto: 'ঈমান, ঐক্য, শিক্ষা | সেবা, উন্নয়ন',
  est: '২০২৬',
};

// ---------------- Database ----------------
let pool = null;
let dbReady = false;
let dbErrorMsg = '';
if (USE_PGMEM) {
  const { newDb } = require('pg-mem');
  const db = newDb();
  pool = db.adapters.createPg().Pool ? new (db.adapters.createPg().Pool)() : null;
  console.log('[db] pg-mem in-memory Postgres (TEST MODE ONLY)');
} else if (process.env.DATABASE_URL) {
  const { Pool, types } = require('pg');
  types.setTypeParser(1700, (v) => parseFloat(v)); // NUMERIC
  types.setTypeParser(20, (v) => parseInt(v, 10)); // BIGINT
  const dbUrl = new URL(process.env.DATABASE_URL);
  const isLocalDb = ['localhost', '127.0.0.1', '::1'].includes(dbUrl.hostname);
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: isLocalDb ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', (err) => console.error('Unexpected pool error:', err));
} else {
  dbErrorMsg = 'DATABASE_URL সেট করা হয়নি। Neon-এ ডাটাবেজ বানিয়ে Render-এ DATABASE_URL এনভায়রনমেন্ট ভেরিয়েবল হিসেবে বসান।';
  console.error('ERROR: ' + dbErrorMsg);
}
const q = (text, params) => pool.query(text, params);

// ---------------- Seed data: ৮৫ জন সদস্য ----------------
// category: কার্যনির্বাহী কমিটি / সাধারণ সদস্য / উপদেষ্টা / অভিভাবক
// role: committee (কার্যনির্বাহী ১৬ জন) / member (বাকি ৬৯ জন)
const SEED_MEMBERS = [
  // কার্যনির্বাহী কমিটি — ১৬ জন
  ['তাহসান আহমেদ সোহেল', 'কার্যনির্বাহী কমিটি', 'সভাপতি', 'committee'],
  ['মোঃ নাঈর মিয়া', 'কার্যনির্বাহী কমিটি', 'সিনিয়র সহ-সভাপতি', 'committee'],
  ['মোঃ আলম আকন্দ', 'কার্যনির্বাহী কমিটি', 'সহ-সভাপতি', 'committee'],
  ['শাফায়েত আলম', 'কার্যনির্বাহী কমিটি', 'সাধারণ সম্পাদক', 'committee'],
  ['মোঃ শামীম মিয়া', 'কার্যনির্বাহী কমিটি', 'সাংগঠনিক সম্পাদক', 'committee'],
  ['এমদাদুল মিয়া', 'কার্যনির্বাহী কমিটি', 'সহ-সাংগঠনিক সম্পাদক', 'committee'],
  ['আল-মাসুদ আকন্দ', 'কার্যনির্বাহী কমিটি', 'বৈদেশিক অর্থ সম্পাদক', 'committee'],
  ['হারুন মিয়া', 'কার্যনির্বাহী কমিটি', 'কোষাধ্যক্ষ', 'committee'],
  ['শরীফ আকন্দ', 'কার্যনির্বাহী কমিটি', 'সহকারী কোষাধ্যক্ষ', 'committee'],
  ['জুয়েল মিয়া', 'কার্যনির্বাহী কমিটি', 'সহ অর্থ ও তহবিল সংগ্রহ সম্পাদক', 'committee'],
  ['মোঃ শাহাদত হোসেন', 'কার্যনির্বাহী কমিটি', 'দাওয়া ও শিক্ষা সম্পাদক', 'committee'],
  ['মোঃ মুরসালিন মিয়া', 'কার্যনির্বাহী কমিটি', 'সমাজসেবা ও ক্রীড়া সম্পাদক', 'committee'],
  ['মাহবুব আলম কামরুল', 'কার্যনির্বাহী কমিটি', 'প্রচার সম্পাদক', 'committee'],
  ['মোঃ হান্নান মিয়া', 'কার্যনির্বাহী কমিটি', 'যুব বিষয়ক সম্পাদক', 'committee'],
  ['মোঃ খাইরুল আকন্দ', 'কার্যনির্বাহী কমিটি', 'সংস্কৃতি বিষয়ক সম্পাদক', 'committee'],
  ['সাখাওয়াত হোসেন আকন্দ', 'কার্যনির্বাহী কমিটি', 'স্বাস্থ্য ও রক্তদান বিষয়ক সম্পাদক', 'committee'],
  // সাধারণ সদস্য — ৩৬ জন
  ['তানভীর আহমেদ রিফাত', 'সাধারণ সদস্য', '', 'member'],
  ['হাসান হায়দার', 'সাধারণ সদস্য', '', 'member'],
  ['আরাফাত আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['রাকিব আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['আরিফ আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['জুনাইদ আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['সাইমন আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['আনারুল আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['মাজহারুল আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['ইমন আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['শাওন মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['আকাইদ আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['নাজমুল আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['আজাহার হায়দার', 'সাধারণ সদস্য', '', 'member'],
  ['হাদিস আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['রফিক আকন্দ বাবু', 'সাধারণ সদস্য', '', 'member'],
  ['আল-আমিন আকন্দ', 'সাধারণ সদস্য', '', 'member'],
  ['আরফান মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['রাকিব মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['জামাল মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['নাঈম মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['ফারুক মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['ইয়াসিন মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['তোফায়েল মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['ইমন মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['শরীফ মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['জুনায়ীদ মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['বায়েজিদ মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['মুন্তাকিম মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['মুনতাসির মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['সাখাওয়াত মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['কালাম মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['ইবাদুল মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['আরিফ মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['আশিক মিয়া', 'সাধারণ সদস্য', '', 'member'],
  ['ইব্রাহিম মিয়া', 'সাধারণ সদস্য', '', 'member'],
  // উপদেষ্টা — ৭ জন
  ['মোঃ সাইদুল ইসলাম (মরহুম)', 'উপদেষ্টা', '', 'member'],
  ['মোঃ কদ্দুস আকন্দ', 'উপদেষ্টা', '', 'member'],
  ['মোঃ হেকিম আকন্দ', 'উপদেষ্টা', '', 'member'],
  ['মোঃ হালিম আকন্দ', 'উপদেষ্টা', '', 'member'],
  ['মোঃ হামিদ মিয়া', 'উপদেষ্টা', '', 'member'],
  ['মোঃ আবু কাউসার', 'উপদেষ্টা', '', 'member'],
  ['মোঃ বাশার মিয়া', 'উপদেষ্টা', '', 'member'],
  // অভিভাবক — ২৬ জন
  ['মোঃ রাশিদ মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ মোজাম্মেল আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ সুমন আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ মামুন মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ মাসুদ রানা', 'অভিভাবক', '', 'member'],
  ['মোঃ নূর জামাল', 'অভিভাবক', '', 'member'],
  ['মোঃ রুবেল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ সোহেল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ রবিকুল আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ নুরুল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ শাহিন মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ মঞ্জুল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ সাইকুল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ রূপচাঁদ মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ আবু হানিফা', 'অভিভাবক', '', 'member'],
  ['মোঃ আসাদ মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ হক মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ জামাল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ আজিজুল মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ নাজিম উদ্দিন আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ কালাম আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ আজু রহমান', 'অভিভাবক', '', 'member'],
  ['মোঃ মালেক মিয়া', 'অভিভাবক', '', 'member'],
  ['মোঃ ফারুক আকন্দ', 'অভিভাবক', '', 'member'],
  ['মোঃ সিরাজুল ইসলাম', 'অভিভাবক', '', 'member'],
  ['মোঃ ইদ্রিস আকন্দ', 'অভিভাবক', '', 'member'],
];

// প্রতি মাসে নিয়মিত চাঁদা দেয় — ১৪ জন (নাম দিয়ে মেলানো হয়)
const MONTHLY_PAYERS = [
  'তাহসান আহমেদ সোহেল', 'শাফায়েত আলম', 'হারুন মিয়া', 'শরীফ আকন্দ',
  'এমদাদুল মিয়া', 'মোঃ শামীম মিয়া', 'মোঃ খাইরুল আকন্দ', 'ফারুক মিয়া',
  'শরীফ মিয়া', 'জুয়েল মিয়া', 'জুনায়ীদ মিয়া', 'মাহবুব আলম কামরুল',
  'আল-মাসুদ আকন্দ', 'হাসান হায়দার',
];

// নভেম্বর ২০২৬-এর হিসাব (১২/১১/২০২৬-এর কাগজ থেকে, ঠিক যেমন লেখা)
// মোট অ্যাপ নিজে হিসাব করবে — কাগজের মোট (২,১০০ / ৩,৪০০) বসানো হয়নি,
// কারণ কাগজের যোগফলে গরমিল আছে (১০টি অনুদানের যোগ ১,৯০০, ২,১০০ নয়)।
const NOV_INCOME = [
  ['Safaeat Alam', 500, 'ব্যক্তিগত অনুদান'],
  ['Tahsan Ahmad Sohel', 500, 'ব্যক্তিগত অনুদান'],
  ['HM Shamim Hasan', 200, 'ব্যক্তিগত অনুদান'],
  ['Amdadul Hok', 100, 'ব্যক্তিগত অনুদান'],
  ['Shofiqul Islam', 50, 'ব্যক্তিগত অনুদান'],
  ['Khairul Islam', 50, 'ব্যক্তিগত অনুদান'],
  ['Harun Akondo', 100, 'ব্যক্তিগত অনুদান'],
  ['Shofiqul Akondo', 100, 'ব্যক্তিগত অনুদান'],
  ['F A Faruk', 100, 'ব্যক্তিগত অনুদান'],
  ['Mahadi Hasan Naeem', 200, 'ব্যক্তিগত অনুদান'],
  ['চাউল কালেকশন', 1400, 'চাউল কালেকশন'],
];
const NOV_EXPENSE = [
  ['ইমাম সাহেবের বেতন', 3000, 'ইমাম সাহেবের বেতন'],
  ['বিদ্যুৎ বিল', 550, 'বিদ্যুৎ বিল'],
];

// ---------------- Schema ----------------
const SCHEMA = [
`CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  login_id TEXT UNIQUE,
  phone TEXT,
  email TEXT,
  name TEXT NOT NULL,
  photo TEXT,
  category TEXT NOT NULL DEFAULT 'সাধারণ সদস্য',
  post TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member',
  monthly_payer BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_amount NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS otps (
  id SERIAL PRIMARY KEY,
  login_id TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS reg_tokens (
  token TEXT PRIMARY KEY,
  login_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
)`,
`CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'expense',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS ledger (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  entry_date DATE NOT NULL,
  category TEXT NOT NULL,
  person_name TEXT NOT NULL DEFAULT '',
  amount NUMERIC NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS dues (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  member_name TEXT NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  amount NUMERIC NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  trxid TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'যাচাই বাকি',
  entry_date DATE NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  doc_date DATE NOT NULL,
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
];

// ---------------- v1.1 migration (লাইভ DB-তে নিরাপদ, idempotent) ----------------
// লেজারের ইংরেজি দাতার নাম → তালিকার বাংলা নাম (নভেম্বর ২০২৬-এর অনুদান মেলাতে)
const DONOR_MAP = {
  'Safaeat Alam': 'শাফায়েত আলম',
  'Tahsan Ahmad Sohel': 'তাহসান আহমেদ সোহেল',
  'HM Shamim Hasan': 'মোঃ শামীম মিয়া',
  'Amdadul Hok': 'এমদাদুল মিয়া',
  'Shofiqul Islam': 'শফিকুল ইসলাম',
  'Khairul Islam': 'মোঃ খাইরুল আকন্দ',
  'Harun Akondo': 'হারুন মিয়া',
  'Shofiqul Akondo': 'শরীফ আকন্দ',
  'F A Faruk': 'ফারুক মিয়া',
  'Mahadi Hasan Naeem': 'মাহাদি হাসান নাঈম',
};
// চাউল কালেকশনের মতো সমষ্টিগত এন্ট্রি কোনো ব্যক্তির দান নয় — মেলানো যাবে না
const NON_PERSON_ENTRIES = new Set(['চাউল কালেকশন', 'মহল্লা থেকে চাঁদা কালেকশন', 'মহল্লা চাঁদা কালেকশন']);

async function addColumn(table, column, type) {
  try { await q(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`); }
  catch (e) { try { await q(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`); } catch (_) {} }
}

async function migrateV11() {
  await addColumn('users', 'seq', 'INTEGER');
  await addColumn('users', 'pin_hash', 'TEXT');
  // পোস্টারের সিরিয়াল নম্বর (আগের ডাটায় seq বসানো)
  for (let i = 0; i < SEED_MEMBERS.length; i++) {
    await q(`UPDATE users SET seq=$2 WHERE name=$1 AND (seq IS NULL OR seq <> $2)`, [SEED_MEMBERS[i][0], i + 1]).catch(() => {});
  }
  // "মহল্লা থেকে চাঁদা কালেকশন" → "চাউল কালেকশন" (আগের সারি ঠিক করা, ডুপ্লিকেট নয়)
  await q(`UPDATE categories SET name='চাউল কালেকশন' WHERE name='মহল্লা চাঁদা কালেকশন'`).catch(() => {});
  await q(`UPDATE ledger SET category='চাউল কালেকশন' WHERE category='মহল্লা চাঁদা কালেকশন'`).catch(() => {});
  await q(`UPDATE ledger SET person_name='চাউল কালেকশন' WHERE person_name='মহল্লা থেকে চাঁদা কালেকশন'`).catch(() => {});
}

// একজন সদস্য সব মিলিয়ে কত দিয়েছেন (পরিশোধ হওয়া চাঁদা + লেজারের আয়, নাম মিলিয়ে)
// ড্যাশবোর্ডের মোটে এর কোনো প্রভাব নেই — ড্যাশবোর্ড শুধু লেজারের যোগফল দেখায় (একবারই গোনা হয়)।
async function computeTotals() {
  const dues = await q(`SELECT user_id, member_name, COALESCE(SUM(amount),0) s FROM dues WHERE status='পরিশোধ' GROUP BY user_id, member_name`);
  const led = await q(`SELECT person_name, COALESCE(SUM(amount),0) s FROM ledger WHERE kind='income' GROUP BY person_name`);
  const users = await q(`SELECT id, name FROM users`);
  const byName = new Map(users.rows.map((u) => [u.name, u.id]));
  const byId = new Map();
  const unattributed = [];
  for (const r of dues.rows) {
    const id = r.user_id || byName.get(r.member_name);
    if (id) byId.set(id, (byId.get(id) || 0) + Number(r.s));
  }
  for (const r of led.rows) {
    if (!r.person_name || NON_PERSON_ENTRIES.has(r.person_name)) continue;
    const amt = Number(r.s);
    const id = byName.get(DONOR_MAP[r.person_name] || r.person_name);
    if (id) byId.set(id, (byId.get(id) || 0) + amt);
    else unattributed.push({ name: r.person_name, total: amt });
  }
  return { byId, unattributed };
}

// কোনো মাসে একজন কত দিয়েছেন (চাঁদা + ওই মাসের লেজার আয়)
async function monthTotals(month, year) {
  const dues = await q(`SELECT user_id, member_name, COALESCE(SUM(amount),0) s FROM dues WHERE month=$1 AND year=$2 AND status='পরিশোধ' GROUP BY user_id, member_name`, [month, year]);
  const led = await q(`SELECT person_name, COALESCE(SUM(amount),0) s FROM ledger WHERE kind='income' AND month=$1 AND year=$2 GROUP BY person_name`, [month, year]);
  const users = await q(`SELECT id, name FROM users`);
  const byName = new Map(users.rows.map((u) => [u.name, u.id]));
  const byId = new Map();
  const donors = new Map();
  for (const r of dues.rows) {
    const id = r.user_id || byName.get(r.member_name);
    if (id) byId.set(id, (byId.get(id) || 0) + Number(r.s));
  }
  for (const r of led.rows) {
    if (!r.person_name || NON_PERSON_ENTRIES.has(r.person_name)) continue;
    const amt = Number(r.s);
    const id = byName.get(DONOR_MAP[r.person_name] || r.person_name);
    if (id) byId.set(id, (byId.get(id) || 0) + amt);
    else donors.set(r.person_name, (donors.get(r.person_name) || 0) + amt);
  }
  return { byId, donors: [...donors.entries()].map(([name, total]) => ({ name, total })) };
}

// সদস্য কি সব মাস দেখতে পারবে? (শুধু Super Admin ও কমিটি = মডারেটর)
const canViewAll = (u) => u.role === 'super_admin' || u.role === 'committee';
function forcedMonth(req) {
  const now = new Date();
  if (canViewAll(req.user)) {
    const m = parseInt(req.query.month, 10), y = parseInt(req.query.year, 10);
    if (m >= 1 && m <= 12 && y >= 2026) return { month: m, year: y };
    return { month: now.getMonth() + 1, year: now.getFullYear() };
  }
  // সাধারণ সদস্য: শুধু চলতি মাস (সার্ভারেই জোর করা)
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

async function seed() {
  const flag = await q(`SELECT value FROM settings WHERE key='seeded_v1'`).catch(() => ({ rows: [] }));
  if (flag.rows.length) return;
  // ৮৫ জন সদস্য (login_id NULL = এখনো রেজিস্টার করেনি), পোস্টারের সিরিয়াল (seq) সহ
  for (let i = 0; i < SEED_MEMBERS.length; i++) {
    const [name, category, post, role] = SEED_MEMBERS[i];
    await q(
      `INSERT INTO users (name, category, post, role, monthly_payer, seq)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (name) DO NOTHING`,
      [name, category, post, role, MONTHLY_PAYERS.includes(name), i + 1]
    ).catch(async () => {
      // pg-mem-এ UNIQUE(name) না থাকলে নাম ধরে ডুপ্লিকেট রোধ করি
      const ex = await q(`SELECT id FROM users WHERE name=$1`, [name]);
      if (!ex.rows.length) {
        await q(`INSERT INTO users (name, category, post, role, monthly_payer, seq) VALUES ($1,$2,$3,$4,$5,$6)`,
          [name, category, post, role, MONTHLY_PAYERS.includes(name), i + 1]);
      }
    });
  }
  // monthly_payer ফ্ল্যাগ নিশ্চিত করি (নাম মিলিয়ে)
  for (const n of MONTHLY_PAYERS) {
    await q(`UPDATE users SET monthly_payer=TRUE WHERE name=$1`, [n]);
  }
  // সেটিংস
  const settings = [
    ['payment_number', '01886689597'],
    ['payment_note', 'বিকাশ / নগদ / রকেট — এই একই নম্বরে টাকা পাঠান'],
    ['org_name', ORG.name],
    ['org_address', ORG.address],
    ['org_motto', ORG.motto],
  ];
  for (const [k, v] of settings) {
    await q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING`, [k, v])
      .catch(() => q(`INSERT INTO settings (key, value) VALUES ($1,$2)`, [k, v]).catch(() => {}));
  }
  // খরচ/আয়ের খাত
  const cats = [
    ['ইমাম সাহেবের বেতন', 'expense'], ['বিদ্যুৎ বিল', 'expense'], ['আইপিএস কেনা', 'expense'],
    ['ব্যক্তিগত অনুদান', 'income'], ['চাউল কালেকশন', 'income'], ['মাসিক চাঁদা', 'income'],
  ];
  for (const [name, kind] of cats) {
    await q(`INSERT INTO categories (name, kind) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING`, [name, kind])
      .catch(async () => {
        const ex = await q(`SELECT id FROM categories WHERE name=$1`, [name]);
        if (!ex.rows.length) await q(`INSERT INTO categories (name, kind) VALUES ($1,$2)`, [name, kind]);
      });
  }
  // নভেম্বর ২০২৬-এর হিসাব (১২/১১/২০২৬) — আলাদা এন্ট্রি, মোট অটো হিসাব হবে
  for (const [person, amount, cat] of NOV_INCOME) {
    await q(`INSERT INTO ledger (kind, month, year, entry_date, category, person_name, amount, note)
             VALUES ('income', 11, 2026, '2026-11-12', $1, $2, $3, 'নভেম্বর ২০২৬-এর হিসাবের কাগজ থেকে')`,
      [cat, person, amount]);
  }
  for (const [cat, amount] of NOV_EXPENSE) {
    await q(`INSERT INTO ledger (kind, month, year, entry_date, category, person_name, amount, note)
             VALUES ('expense', 11, 2026, '2026-11-12', $1, '', $2, 'নভেম্বর ২০২৬-এর হিসাবের কাগজ থেকে')`,
      [cat, amount]);
  }
  // ডকুমেন্ট: আইপিএস ও ব্যাটারি উপহারের ছবি (১৫/০৮/২০২৬)
  await q(`INSERT INTO documents (title, doc_date, file_url, file_name)
           VALUES ($1, '2026-08-15', '/docs/ips-battery.jpg', 'ips-battery.jpg')`,
    ['মসজিদের জন্য ব্যাটারি ও আইপিএস উপহার — Luminous Evo D 1050']);
  await q(`INSERT INTO settings (key, value) VALUES ('seeded_v1','1') ON CONFLICT (key) DO NOTHING`)
    .catch(() => q(`INSERT INTO settings (key, value) VALUES ('seeded_v1','1')`).catch(() => {}));
  console.log('[seed] 85 members, categories, Nov 2026 ledger, IPS document seeded');
}

async function initDb() {
  if (!pool) return;
  try {
    for (const s of SCHEMA) await q(s);
    await migrateV11();
    await seed();
    dbReady = true;
    console.log('[db] ready');
  } catch (e) {
    dbErrorMsg = 'ডাটাবেজে সংযোগ করা যায়নি: ' + e.message;
    console.error('[db] init failed:', e.message);
  }
}

// ---------------- App ----------------
const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, 'public', 'uploads')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const needDb = (req, res, next) => {
  if (!dbReady) return res.status(503).json({ error: dbErrorMsg || 'ডাটাবেজ এখনো তৈরি হয়নি। DATABASE_URL সেট করে সার্ভার রিস্টার্ট করুন।' });
  next();
};
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const isPhone = (v) => /^01[3-9]\d{8}$/.test(String(v).trim());
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());
const normLogin = (v) => isEmail(v) ? String(v).trim().toLowerCase() : String(v).trim();
const bn = (n) => '৳' + Number(n || 0).toLocaleString('en-US');

async function getUserFromToken(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  const s = await q(`SELECT user_id, expires_at FROM sessions WHERE token=$1`, [t]);
  if (!s.rows.length || new Date(s.rows[0].expires_at) < new Date()) return null;
  const u = await q(`SELECT * FROM users WHERE id=$1`, [s.rows[0].user_id]);
  return u.rows[0] || null;
}
const auth = async (req, res, next) => {
  req.user = await getUserFromToken(req).catch(() => null);
  if (!req.user) return res.status(401).json({ error: 'লগইন করুন' });
  next();
};
const adminOnly = (req, res, next) => {
  if (req.user.role !== 'super_admin') return res.status(403).json({ error: 'শুধু সুপার এডমিন এটা করতে পারবেন' });
  next();
};
function publicMember(u, isAdmin) {
  // v1 নিয়ম বহাল: ফোন নম্বর শুধু Super Admin দেখেন; অন্যরা শুধু নাম ও প্রোফাইল ছবি দেখেন।
  const o = { id: u.id, name: u.name, photo: u.photo, category: u.category, post: u.post, role: u.role, monthly_payer: u.monthly_payer, monthly_amount: u.monthly_amount };
  if (isAdmin) { o.phone = u.phone; o.email = u.email; o.login_id = u.login_id; }
  return o;
}

// ---------------- Public / health ----------------
app.get('/api/health', (req, res) => res.json({
  ok: true, org: ORG.name, db_ready: dbReady, dev_otp: DEV_OTP,
  error: dbReady ? null : dbErrorMsg,
}));
app.get('/api/org', (req, res) => res.json({ org: ORG, dev_otp: DEV_OTP }));

// ---------------- Auth: OTP ----------------
app.post('/api/auth/request-otp', needDb, async (req, res) => {
  try {
    const login_id = normLogin(req.body.login_id || '');
    if (!isPhone(login_id) && !isEmail(login_id)) {
      return res.status(400).json({ error: 'সঠিক মোবাইল নম্বর (01XXXXXXXXX) বা Gmail দিন' });
    }
    const lock = await q(`SELECT locked_until FROM otps WHERE login_id=$1 AND locked_until > NOW() ORDER BY id DESC LIMIT 1`, [login_id]);
    if (lock.rows.length) return res.status(429).json({ error: 'অনেকবার ভুল হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' });
    const cnt = await q(`SELECT COUNT(*) c FROM otps WHERE login_id=$1 AND created_at > NOW() - INTERVAL '1 hour'`, [login_id]);
    if (Number(cnt.rows[0].c) >= OTP_MAX_PER_HOUR) return res.status(429).json({ error: 'এক ঘণ্টায় অনেক OTP চাওয়া হয়েছে। পরে চেষ্টা করুন।' });
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    await q(`INSERT INTO otps (login_id, otp_hash, expires_at) VALUES ($1,$2, NOW() + INTERVAL '5 minutes')`,
      [login_id, hash(otp)]);
    // আসল SMS গেটওয়ে এখনো নেই — DEV_OTP=true থাকলে OTP স্ক্রিনে দেখানো হয় (টেস্ট মোড)।
    res.json({ ok: true, test_mode: DEV_OTP, otp: DEV_OTP ? otp : undefined,
      message: DEV_OTP ? 'টেস্ট মোড: আসল SMS এখনো চালু হয়নি, তাই OTP এখানেই দেখানো হচ্ছে।' : 'OTP পাঠানো হয়েছে।' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/verify-otp', needDb, async (req, res) => {
  try {
    const login_id = normLogin(req.body.login_id || '');
    const otp = String(req.body.otp || '').trim();
    const row = await q(`SELECT * FROM otps WHERE login_id=$1 AND used=FALSE AND expires_at > NOW() ORDER BY id DESC LIMIT 1`, [login_id]);
    if (!row.rows.length) return res.status(400).json({ error: 'OTP পাওয়া যায়নি বা মেয়াদ শেষ। আবার OTP নিন।' });
    const o = row.rows[0];
    if (o.attempts >= OTP_MAX_WRONG) {
      await q(`UPDATE otps SET locked_until = NOW() + INTERVAL '15 minutes' WHERE id=$1`, [o.id]);
      return res.status(429).json({ error: 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।' });
    }
    if (hash(otp) !== o.otp_hash) {
      await q(`UPDATE otps SET attempts = attempts + 1 WHERE id=$1`, [o.id]);
      return res.status(400).json({ error: 'OTP ভুল হয়েছে। আবার চেষ্টা করুন।' });
    }
    await q(`UPDATE otps SET used=TRUE WHERE id=$1`, [o.id]);
    const existing = await q(`SELECT * FROM users WHERE login_id=$1`, [login_id]);
    if (existing.rows.length) {
      const user = existing.rows[0];
      // v1.1: পিন সেট না থাকলে (v1-এ রেজিস্টার করা ব্যবহারকারী) — OTP-তে একবার যাচাই করে পিন সেট করতে হবে
      if (!user.pin_hash) {
        const token = crypto.randomBytes(32).toString('hex');
        await q(`INSERT INTO reg_tokens (token, login_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 minutes')`,
          [token, login_id]);
        return res.json({ ok: true, registered: true, needs_pin: true, reg_token: token });
      }
      const token = crypto.randomBytes(32).toString('hex');
      await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
        [token, user.id]);
      return res.json({ ok: true, registered: true, token, user: publicMember(user, user.role === 'super_admin') });
    }
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO reg_tokens (token, login_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 minutes')`,
      [token, login_id]);
    res.json({ ok: true, registered: false, reg_token: token });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/register', needDb, async (req, res) => {
  try {
    const { reg_token, name, phone, photo, pin } = req.body;
    if (!/^\d{4}$/.test(String(pin || '').trim())) {
      return res.status(400).json({ error: '৪ সংখ্যার পিন দিন — পরের বার এই পিন দিয়েই লগইন করবেন, OTP লাগবে না।' });
    }
    const cleanName = String(name || '').trim();
    if (cleanName.length < 3) return res.status(400).json({ error: 'সঠিক নাম দিন' });
    const rt = await q(`SELECT * FROM reg_tokens WHERE token=$1 AND used=FALSE AND expires_at > NOW()`, [reg_token]);
    if (!rt.rows.length) return res.status(400).json({ error: 'সেশন শেষ। আবার OTP নিন।' });
    const login_id = rt.rows[0].login_id;
    const cleanPhone = String(phone || '').trim();
    if (!isPhone(cleanPhone) && !isEmail(cleanPhone)) return res.status(400).json({ error: 'সঠিক ফোন নম্বর দিন' });
    if (photo && String(photo).length > 400000) return res.status(400).json({ error: 'ছবি অনেক বড়। ছোট ছবি দিন।' });
    const claimed = await q(`SELECT COUNT(*) c FROM users WHERE login_id IS NOT NULL`, []);
    const isFirst = Number(claimed.rows[0].c) === 0;
    // তালিকার নামের সাথে মিললে সেই সদস্যের পদ/ক্যাটাগরি/রোলই থাকবে
    const match = await q(`SELECT * FROM users WHERE name=$1 AND login_id IS NULL`, [cleanName]);
    let user;
    if (match.rows.length) {
      const m = match.rows[0];
      const role = isFirst ? 'super_admin' : m.role;
      const upd = await q(`UPDATE users SET login_id=$1, phone=$2, email=$3, photo=$4, role=$5, pin_hash=$6 WHERE id=$7 RETURNING *`,
        [login_id, isPhone(cleanPhone) ? cleanPhone : null, isEmail(cleanPhone) ? cleanPhone : (isEmail(login_id) ? login_id : null),
         photo || m.photo, role, hash(String(pin).trim()), m.id]);
      user = upd.rows[0];
    } else {
      const ins = await q(`INSERT INTO users (login_id, phone, email, name, photo, category, role, pin_hash)
        VALUES ($1,$2,$3,$4,$5,'সাধারণ সদস্য',$6,$7) RETURNING *`,
        [login_id, isPhone(cleanPhone) ? cleanPhone : null, isEmail(login_id) ? login_id : (isEmail(cleanPhone) ? cleanPhone : null),
         cleanName, photo || null, isFirst ? 'super_admin' : 'member', hash(String(pin).trim())]);
      user = ins.rows[0];
    }
    await q(`UPDATE reg_tokens SET used=TRUE WHERE token=$1`, [reg_token]);
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
      [token, user.id]);
    res.json({ ok: true, token, user: publicMember(user, user.role === 'super_admin'), is_first_admin: isFirst });
  } catch (e) {
    if (String(e.message).includes('duplicate')) return res.status(400).json({ error: 'এই নম্বর/ইমেইল দিয়ে আগেই অ্যাকাউন্ট আছে। লগইন করুন।' });
    res.status(500).json({ error: e.message });
  }
});

// ---------------- Auth: ৪ সংখ্যার PIN (v1.1) ----------------
// প্রথমবার OTP দিয়ে সাইনআপ/যাচাই, তারপর থেকে শুধু ফোন/Gmail + PIN — আর OTP লাগে না।
app.post('/api/auth/login-pin', needDb, async (req, res) => {
  try {
    const login_id = normLogin(req.body.login_id || '');
    const pin = String(req.body.pin || '').trim();
    if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: '৪ সংখ্যার পিন দিন' });
    const u = await q(`SELECT * FROM users WHERE login_id=$1`, [login_id]);
    if (!u.rows.length) return res.status(404).json({ error: 'এই নম্বর/ইমেইলে অ্যাকাউন্ট নেই। আগে OTP দিয়ে সাইনআপ করুন।' });
    const user = u.rows[0];
    if (!user.pin_hash) {
      return res.json({ ok: false, needs_pin: true, message: 'পিন সেট করা হয়নি। OTP দিয়ে একবার যাচাই করে পিন সেট করুন।' });
    }
    if (hash(pin) !== user.pin_hash) return res.status(400).json({ error: 'পিন ভুল হয়েছে।' });
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
      [token, user.id]);
    res.json({ ok: true, token, user: publicMember(user, user.role === 'super_admin') });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// OTP যাচাইয়ের পর (প্রথমবার বা পিন রিসেটের পর) পিন সেট করা
app.post('/api/auth/set-pin', needDb, async (req, res) => {
  try {
    const { reg_token, pin } = req.body;
    if (!/^\d{4}$/.test(String(pin || '').trim())) return res.status(400).json({ error: '৪ সংখ্যার পিন দিন' });
    const rt = await q(`SELECT * FROM reg_tokens WHERE token=$1 AND used=FALSE AND expires_at > NOW()`, [reg_token]);
    if (!rt.rows.length) return res.status(400).json({ error: 'সেশন শেষ। আবার OTP নিন।' });
    const login_id = rt.rows[0].login_id;
    const u = await q(`SELECT * FROM users WHERE login_id=$1`, [login_id]);
    if (!u.rows.length) return res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি' });
    await q(`UPDATE users SET pin_hash=$1 WHERE id=$2`, [hash(String(pin).trim()), u.rows[0].id]);
    await q(`UPDATE reg_tokens SET used=TRUE WHERE token=$1`, [reg_token]);
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
      [token, u.rows[0].id]);
    const upd = await q(`SELECT * FROM users WHERE id=$1`, [u.rows[0].id]);
    res.json({ ok: true, token, user: publicMember(upd.rows[0], upd.rows[0].role === 'super_admin') });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// নিজের পিন বদলানো (লগইন থাকা অবস্থায়)
app.post('/api/auth/change-pin', needDb, auth, async (req, res) => {
  try {
    const { old_pin, new_pin } = req.body;
    if (!/^\d{4}$/.test(String(new_pin || '').trim())) return res.status(400).json({ error: 'নতুন পিন ৪ সংখ্যার হতে হবে' });
    if (req.user.pin_hash && hash(String(old_pin || '').trim()) !== req.user.pin_hash) {
      return res.status(400).json({ error: 'পুরনো পিন ভুল হয়েছে' });
    }
    await q(`UPDATE users SET pin_hash=$1 WHERE id=$2`, [hash(String(new_pin).trim()), req.user.id]);
    res.json({ ok: true, message: 'পিন বদলানো হয়েছে।' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// এডমিন কারো পিন রিসেট করতে পারবেন (পিন মুছে দিলে ব্যবহারকারী OTP দিয়ে নতুন পিন সেট করবেন)
app.post('/api/admin/reset-pin/:id', needDb, auth, adminOnly, async (req, res) => {
  const upd = await q(`UPDATE users SET pin_hash=NULL WHERE id=$1 RETURNING id, name`, [req.params.id]);
  if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  res.json({ ok: true, message: 'পিন রিসেট হয়েছে। ব্যবহারকারী OTP দিয়ে নতুন পিন সেট করবেন।' });
});

app.post('/api/auth/logout', needDb, async (req, res) => {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (t) await q(`DELETE FROM sessions WHERE token=$1`, [t]).catch(() => {});
  res.json({ ok: true });
});

// ---------------- Me / members ----------------
app.get('/api/me', needDb, auth, async (req, res) => {
  res.json({ user: publicMember(req.user, req.user.role === 'super_admin') });
});

app.put('/api/me', needDb, auth, async (req, res) => {
  try {
    const { name, phone, photo } = req.body;
    const cleanName = String(name || req.user.name).trim();
    const cleanPhone = String(phone || req.user.phone || '').trim();
    if (photo && String(photo).length > 400000) return res.status(400).json({ error: 'ছবি অনেক বড়।' });
    const upd = await q(`UPDATE users SET name=$1, phone=$2, photo=$3 WHERE id=$4 RETURNING *`,
      [cleanName, cleanPhone || null, photo !== undefined ? photo : req.user.photo, req.user.id]);
    res.json({ ok: true, user: publicMember(upd.rows[0], req.user.role === 'super_admin') });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/members', needDb, auth, async (req, res) => {
  const isAdmin = req.user.role === 'super_admin';
  // পোস্টারের সিরিয়াল: ক্যাটাগরি ক্রমে, তারপর seq (বর্ণমালা নয়)
  const r = await q(`SELECT * FROM users ORDER BY
    CASE category WHEN 'কার্যনির্বাহী কমিটি' THEN 1 WHEN 'উপদেষ্টা' THEN 2 WHEN 'অভিভাবক' THEN 3 ELSE 4 END, COALESCE(seq, 999999), id`);
  if (!isAdmin) {
    // সাধারণ সদস্য: শুধু নাম ও প্রোফাইল ছবি (ফোন নম্বর শুধু Super Admin দেখেন — v1 নিয়ম)
    return res.json({ members: r.rows.map((u) => publicMember(u, false)) });
  }
  res.json({ members: r.rows.map((u) => publicMember(u, true)) });
});

// ---------------- Settings ----------------
app.get('/api/settings', needDb, async (req, res) => {
  const r = await q(`SELECT key, value FROM settings`);
  const out = {};
  r.rows.forEach((x) => { out[x.key] = x.value; });
  res.json({ settings: out });
});
app.put('/api/admin/settings', needDb, auth, adminOnly, async (req, res) => {
  const { payment_number, payment_note, org_name, org_address } = req.body;
  const pairs = { payment_number, payment_note, org_name, org_address };
  for (const [k, v] of Object.entries(pairs)) {
    if (v === undefined) continue;
    await q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [k, String(v)])
      .catch(async () => {
        const ex = await q(`SELECT key FROM settings WHERE key=$1`, [k]);
        if (ex.rows.length) await q(`UPDATE settings SET value=$2 WHERE key=$1`, [k, String(v)]);
        else await q(`INSERT INTO settings (key, value) VALUES ($1,$2)`, [k, String(v)]);
      });
  }
  res.json({ ok: true });
});

// ---------------- Dashboard ----------------
app.get('/api/dashboard', needDb, auth, async (req, res) => {
  const now = new Date();
  const m = now.getMonth() + 1, y = now.getFullYear();
  const all = canViewAll(req.user);
  const tot = await q(`SELECT kind, COALESCE(SUM(amount),0) s FROM ledger GROUP BY kind`);
  let income = 0, expense = 0;
  tot.rows.forEach((r) => { if (r.kind === 'income') income = Number(r.s); else expense = Number(r.s); });
  const tm = await q(`SELECT kind, COALESCE(SUM(amount),0) s FROM ledger WHERE month=$1 AND year=$2 GROUP BY kind`, [m, y]);
  let mi = 0, me = 0;
  tm.rows.forEach((r) => { if (r.kind === 'income') mi = Number(r.s); else me = Number(r.s); });
  const payers = await q(`SELECT COUNT(*) c FROM users WHERE monthly_payer=TRUE`);
  const paid = await q(`SELECT COUNT(DISTINCT user_id) c FROM dues WHERE month=$1 AND year=$2 AND status='পরিশোধ'`, [m, y]);
  const coll = await q(`SELECT COALESCE(SUM(amount),0) s FROM dues WHERE month=$1 AND year=$2 AND status='পরিশোধ'`, [m, y]);
  // আয় ও ব্যয় আলাদা আলাদা তালিকা (মিশিয়ে নয়)। সদস্য: শুধু চলতি মাসের।
  const recent_income = await q(
    all ? `SELECT * FROM ledger WHERE kind='income' ORDER BY entry_date DESC, id DESC LIMIT 5`
        : `SELECT * FROM ledger WHERE kind='income' AND month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC LIMIT 5`, all ? [] : [m, y]);
  const recent_expense = await q(
    all ? `SELECT * FROM ledger WHERE kind='expense' ORDER BY entry_date DESC, id DESC LIMIT 5`
        : `SELECT * FROM ledger WHERE kind='expense' AND month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC LIMIT 5`, all ? [] : [m, y]);
  res.json({
    scope: all ? 'all' : 'month', can_view_all: all,
    total_income: all ? income : mi, total_expense: all ? expense : me, balance: all ? income - expense : mi - me,
    month_income: mi, month_expense: me, month: m, year: y,
    payers_total: Number(payers.rows[0].c), payers_paid: Number(paid.rows[0].c),
    month_collected: Number(coll.rows[0].s),
    recent_income: recent_income.rows, recent_expense: recent_expense.rows,
  });
});

// ---------------- Ledger (আয়-ব্যয়) ----------------
app.get('/api/ledger', needDb, auth, async (req, res) => {
  // সাধারণ সদস্য: শুধু চলতি মাস (সার্ভারেই জোর করা হয়); এডমিন/কমিটি: যেকোনো মাস
  const { month, year } = forcedMonth(req);
  const kind = req.query.kind;
  let rows;
  if (req.query.all === '1' && canViewAll(req.user)) {
    rows = await q(`SELECT * FROM ledger ${kind ? `WHERE kind='${kind === 'income' ? 'income' : 'expense'}'` : ''} ORDER BY entry_date DESC, id DESC LIMIT 100`);
  } else {
    rows = await q(`SELECT * FROM ledger WHERE month=$1 AND year=$2 ${kind ? `AND kind='${kind === 'income' ? 'income' : 'expense'}'` : ''} ORDER BY entry_date DESC, id DESC`, [month, year]);
  }
  res.json({ ledger: rows.rows, month, year, can_view_all: canViewAll(req.user) });
});

function validEntryDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return false;
  return String(d) >= MIN_DATE; // ০৩.০৬.২০২৬ থেকে হিসাব
}
app.post('/api/ledger', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { kind, category, person_name, amount, entry_date, note } = req.body;
    if (!['income', 'expense'].includes(kind)) return res.status(400).json({ error: 'ধরন ঠিক নয়' });
    if (!String(category || '').trim()) return res.status(400).json({ error: 'খাতের নাম দিন' });
    if (!(Number(amount) > 0)) return res.status(400).json({ error: 'সঠিক টাকার অংক দিন' });
    if (!validEntryDate(entry_date)) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    const dt = new Date(entry_date + 'T00:00:00');
    const ins = await q(`INSERT INTO ledger (kind, month, year, entry_date, category, person_name, amount, note, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [kind, dt.getMonth() + 1, dt.getFullYear(), entry_date, String(category).trim(),
       String(person_name || '').trim(), Number(amount), String(note || '').trim(), req.user.id]);
    res.json({ ok: true, entry: ins.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.put('/api/ledger/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { kind, category, person_name, amount, entry_date, note } = req.body;
    if (!validEntryDate(entry_date)) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    if (!(Number(amount) > 0)) return res.status(400).json({ error: 'সঠিক টাকার অংক দিন' });
    const dt = new Date(entry_date + 'T00:00:00');
    const upd = await q(`UPDATE ledger SET kind=$1, month=$2, year=$3, entry_date=$4, category=$5, person_name=$6, amount=$7, note=$8 WHERE id=$9 RETURNING *`,
      [kind, dt.getMonth() + 1, dt.getFullYear(), entry_date, String(category).trim(),
       String(person_name || '').trim(), Number(amount), String(note || '').trim(), req.params.id]);
    if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    res.json({ ok: true, entry: upd.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/ledger/:id', needDb, auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM ledger WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------------- Categories (খাত) ----------------
app.get('/api/categories', needDb, auth, async (req, res) => {
  const r = await q(`SELECT * FROM categories ORDER BY kind, name`);
  res.json({ categories: r.rows });
});
app.post('/api/categories', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { name, kind } = req.body;
    if (!String(name || '').trim()) return res.status(400).json({ error: 'খাতের নাম দিন' });
    const ins = await q(`INSERT INTO categories (name, kind) VALUES ($1,$2) RETURNING *`,
      [String(name).trim(), kind === 'income' ? 'income' : 'expense']);
    res.json({ ok: true, category: ins.rows[0] });
  } catch (e) { res.status(400).json({ error: 'এই নামে খাত আগেই আছে' }); }
});
app.put('/api/categories/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const upd = await q(`UPDATE categories SET name=$1, kind=$2 WHERE id=$3 RETURNING *`,
      [String(req.body.name || '').trim(), req.body.kind === 'income' ? 'income' : 'expense', req.params.id]);
    if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    res.json({ ok: true, category: upd.rows[0] });
  } catch (e) { res.status(400).json({ error: 'এই নামে খাত আগেই আছে' }); }
});
app.delete('/api/categories/:id', needDb, auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM categories WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------------- Dues (মাসিক চাঁদা) ----------------
app.get('/api/dues', needDb, auth, async (req, res) => {
  // সাধারণ সদস্য: শুধু চলতি মাস (সার্ভারেই জোর করা হয়); এডমিন/কমিটি: যেকোনো মাস
  const { month, year } = forcedMonth(req);
  const payers = await q(`SELECT id, name, photo, category, post, monthly_amount FROM users WHERE monthly_payer=TRUE ORDER BY COALESCE(seq, 999999), id`);
  const rows = await q(`SELECT * FROM dues WHERE month=$1 AND year=$2 ORDER BY id`, [month, year]);
  const byUser = {};
  rows.rows.forEach((r) => {
    const k = r.user_id || ('n:' + r.member_name);
    (byUser[k] = byUser[k] || []).push(r);
  });
  const mt = await monthTotals(month, year);
  const { byId: totals } = await computeTotals();
  const list = payers.rows.map((p) => {
    const ds = byUser[p.id] || [];
    const paid = ds.filter((d) => d.status === 'পরিশোধ').reduce((s, d) => s + Number(d.amount), 0);
    const donated = (mt.byId.get(p.id) || 0) - paid; // এই মাসে লেজার থেকে (অনুদান ইত্যাদি)
    const monthTotal = mt.byId.get(p.id) || 0; // এই মাসে মোট দিয়েছেন (চাঁদা + অনুদান)
    const pending = ds.filter((d) => d.status === 'যাচাই বাকি');
    const due = p.monthly_amount == null ? null : Number(p.monthly_amount);
    let status;
    if (due != null && monthTotal >= due) status = 'পরিশোধ';
    else if (monthTotal > 0) status = 'আংশিক';
    else if (pending.length) status = 'যাচাই বাকি';
    else status = 'বাকি';
    return { user_id: p.id, name: p.name, photo: p.photo, category: p.category, post: p.post,
      monthly_amount: due, paid, donated, month_total: monthTotal,
      total_given: totals.get(p.id) || 0, status, payments: ds };
  });
  // যেসব জমা মাসিক তালিকার বাইরের নামে আছে, সেগুলোও দেখাই
  const payerIds = new Set(payers.rows.map((p) => p.id));
  const extra = rows.rows.filter((r) => r.user_id && !payerIds.has(r.user_id));
  // ওই মাসের দাতা যারা ৮৫ জনের তালিকায় নেই (যেমন নভেম্বরের শফিকুল ইসলাম, মাহাদি হাসান নাঈম)
  const donors = mt.donors;
  res.json({ month, year, can_view_all: canViewAll(req.user), payers: list, extra_payments: extra, all_payments: rows.rows, donors });
});

app.post('/api/dues/pay', needDb, auth, async (req, res) => {
  try {
    const { user_id, month, year, amount, method, trxid, entry_date } = req.body;
    const m = parseInt(month, 10), y = parseInt(year, 10);
    if (!m || m < 1 || m > 12 || !y) return res.status(400).json({ error: 'মাস ও সাল ঠিক করে সিলেক্ট করুন' });
    if (!(Number(amount) > 0)) return res.status(400).json({ error: 'সঠিক টাকার অংক দিন' });
    if (!['বিকাশ', 'নগদ', 'রকেট'].includes(method)) return res.status(400).json({ error: 'বিকাশ / নগদ / রকেট সিলেক্ট করুন' });
    if (!validEntryDate(entry_date)) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    let target = req.user;
    let status = 'যাচাই বাকি';
    if (user_id && Number(user_id) !== req.user.id) {
      if (req.user.role !== 'super_admin') return res.status(403).json({ error: 'অন্যের নামে জমা শুধু এডমিন দিতে পারবেন' });
      const t = await q(`SELECT * FROM users WHERE id=$1`, [user_id]);
      if (!t.rows.length) return res.status(404).json({ error: 'সদস্য পাওয়া যায়নি' });
      target = t.rows[0];
    }
    if (req.user.role === 'super_admin') status = 'পরিশোধ'; // এডমিন নিজে লিখলে সরাসরি পরিশোধ
    const ins = await q(`INSERT INTO dues (user_id, member_name, month, year, amount, method, trxid, status, entry_date, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [target.id, target.name, m, y, Number(amount), method, String(trxid || '').trim(), status, entry_date, req.user.id]);
    res.json({ ok: true, payment: ins.rows[0], message: status === 'পরিশোধ' ? 'জমা হয়েছে।' : 'জমা দেওয়া হয়েছে। এডমিন যাচাই করে পরিশোধ করবেন।' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/dues/:id/confirm', needDb, auth, adminOnly, async (req, res) => {
  const upd = await q(`UPDATE dues SET status='পরিশোধ' WHERE id=$1 RETURNING *`, [req.params.id]);
  if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  res.json({ ok: true, payment: upd.rows[0] });
});
app.put('/api/dues/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { amount, method, trxid, status, entry_date } = req.body;
    if (!validEntryDate(entry_date)) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    const upd = await q(`UPDATE dues SET amount=$1, method=$2, trxid=$3, status=$4, entry_date=$5 WHERE id=$6 RETURNING *`,
      [Number(amount), method, String(trxid || '').trim(), status, entry_date, req.params.id]);
    if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    res.json({ ok: true, payment: upd.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/dues/:id', needDb, auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM dues WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// মাসিক চাঁদার তালিকায় সদস্য যোগ/বাদ + মাসিক অংক বসানো (শুধু এডমিন)
app.put('/api/admin/payers/:id', needDb, auth, adminOnly, async (req, res) => {
  const { monthly_payer, monthly_amount } = req.body;
  const upd = await q(`UPDATE users SET monthly_payer=$1, monthly_amount=$2 WHERE id=$3 RETURNING *`,
    [monthly_payer === true || monthly_payer === 'true',
     monthly_amount === null || monthly_amount === '' ? null : Number(monthly_amount), req.params.id]);
  if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  res.json({ ok: true, user: publicMember(upd.rows[0], true) });
});

// ---------------- Backup / Export (v1.1, শুধু এডমিন) ----------------
app.get('/api/admin/export', needDb, auth, adminOnly, async (req, res) => {
  const members = await q(`SELECT id, name, phone, email, category, post, role, monthly_payer, monthly_amount FROM users ORDER BY COALESCE(seq, 999999), id`);
  const dues = await q(`SELECT * FROM dues ORDER BY year, month, id`);
  const ledger = await q(`SELECT * FROM ledger ORDER BY entry_date, id`);
  const categories = await q(`SELECT * FROM categories ORDER BY kind, name`);
  const { byId } = await computeTotals();
  const stamp = new Date().toISOString().slice(0, 10);
  if (req.query.format === 'json') {
    return res.json({ exported_at: stamp, org: ORG.name,
      members: members.rows.map((u) => ({ ...u, total_given: byId.get(u.id) || 0 })),
      dues: dues.rows, ledger: ledger.rows, categories: categories.rows });
  }
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [];
  lines.push('আল-ফালাহ ইসলামী সমাজ উন্নয়ন পরিষদ — হিসাব ব্যাকআপ');
  lines.push('তারিখ,' + stamp);
  lines.push('');
  lines.push('সদস্য (নাম,ফোন,ক্যাটাগরি,পদ,মাসিক চাঁদা দেয়,মাসিক অংক,মোট দিয়েছেন)');
  lines.push(['নাম', 'ফোন', 'ক্যাটাগরি', 'পদ', 'মাসিক চাঁদা', 'মাসিক অংক', 'মোট দিয়েছেন'].map(escCsv).join(','));
  members.rows.forEach((u) => lines.push([u.name, u.phone, u.category, u.post, u.monthly_payer ? 'হ্যাঁ' : 'না', u.monthly_amount ?? '', byId.get(u.id) || 0].map(escCsv).join(',')));
  lines.push('');
  lines.push('চাঁদা (সদস্য,মাস,সাল,টাকা,মাধ্যম,TrxID,অবস্থা,তারিখ)');
  lines.push(['সদস্য', 'মাস', 'সাল', 'টাকা', 'মাধ্যম', 'TrxID', 'অবস্থা', 'তারিখ'].map(escCsv).join(','));
  dues.rows.forEach((d) => lines.push([d.member_name, d.month, d.year, d.amount, d.method, d.trxid, d.status, String(d.entry_date).slice(0, 10)].map(escCsv).join(',')));
  lines.push('');
  lines.push('আয়-ব্যয় (ধরন,মাস,সাল,তারিখ,খাত,নাম,টাকা,মন্তব্য)');
  lines.push(['ধরন', 'মাস', 'সাল', 'তারিখ', 'খাত', 'নাম', 'টাকা', 'মন্তব্য'].map(escCsv).join(','));
  ledger.rows.forEach((l) => lines.push([l.kind === 'income' ? 'আয়' : 'ব্যয়', l.month, l.year, String(l.entry_date).slice(0, 10), l.category, l.person_name, l.amount, l.note].map(escCsv).join(',')));
  lines.push('');
  lines.push('খাত (নাম,ধরন)');
  categories.rows.forEach((c) => lines.push([c.name, c.kind === 'income' ? 'আয়' : 'ব্যয়'].map(escCsv).join(',')));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="al-falah-backup-${stamp}.csv"`);
  res.send('\uFEFF' + lines.join('\n'));
});

// ---------------- Documents ----------------
app.get('/api/documents', needDb, auth, async (req, res) => {
  const r = await q(`SELECT * FROM documents ORDER BY doc_date DESC, id DESC`);
  res.json({ documents: r.rows });
});
app.post('/api/documents', needDb, auth, adminOnly, upload.single('file'), async (req, res) => {
  try {
    const { title, doc_date } = req.body;
    if (!req.file) return res.status(400).json({ error: 'ফাইল দিন' });
    if (!String(title || '').trim()) return res.status(400).json({ error: 'শিরোনাম দিন' });
    if (!validEntryDate(doc_date) && doc_date) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    const ins = await q(`INSERT INTO documents (title, doc_date, file_url, file_name, created_by)
      VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [String(title).trim(), doc_date || new Date().toISOString().slice(0, 10),
       '/uploads/' + req.file.filename, req.file.originalname, req.user.id]);
    res.json({ ok: true, document: ins.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/documents/:id', needDb, auth, adminOnly, async (req, res) => {
  const r = await q(`SELECT * FROM documents WHERE id=$1`, [req.params.id]);
  if (r.rows.length && r.rows[0].file_url.startsWith('/uploads/')) {
    fs.unlink(path.join(__dirname, 'public', r.rows[0].file_url), () => {});
  }
  await q(`DELETE FROM documents WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------------- Start ----------------
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
initDb();
app.listen(PORT, () => {
  console.log(`আল-ফালাহ অ্যাপ চলছে: http://localhost:${PORT}`);
  if (!pool) console.log('সতর্কতা: DATABASE_URL নেই — হোম পেজ খুলবে, কিন্তু API 503 দেবে।');
});
