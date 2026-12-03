// ============================================================
// আল-ফালাহ ইসলামী সমাজ উন্নয়ন পরিষদ
// Al-Falah Islamic Social Development Council
// দিউপাড়া পূর্বপাড়া, পূর্বধলা, নেত্রকোণা | প্রতিষ্ঠিত ২০২৬
// Stack: Node.js + Express + PostgreSQL (Neon / hosted Postgres)
// Auth: ফোন নম্বর বা Gmail + ৪ সংখ্যার PIN (v1.2: OTP পুরোপুরি তুলে দেওয়া হয়েছে)
// v1.2: হাতে ক্যাশ পেমেন্ট, OTP নেই, কপি বাটন, গত মাসের সারাংশ, মডারেটর রোল,
//       ব্যয় যেকোনো মাসে সবাই দেখতে পারে, চলতি মাসের হিসাব কনফার্ম হওয়ার পরেই দেখায়
// v1.3: Latin নামে রেজিস্টার করা Super Admin-কে বাংলা সিড সদস্যের সাথে মার্জ করা,
//       রেজিস্ট্রেশনে খালি সদস্য দাবি (claim) করা / দাবি করা নামে রেজিস্টার আটকানো,
//       প্রোফাইলে আসল ভূমিকা, সংখ্যা ডাইনামিক (৮৫/১৪ হার্ডকোড নয়), খাত ধরন মতো দেখানো
// v1.4: সদস্যরা ব্যয়ের ট্যাবে যেকোনো মাস দেখতে পারেন (আগে kind ছাড়া অনুরোধে সার্ভার চলতি
//       মাসে আটকে দিতো বলে নভেম্বরের ব্যয় দেখা যেতো না); আয় আগের মতোই শুধু চলতি মাস।
// v1.7: এডমিন সদস্য বাদ দিতে পারেন (টাকার হিসাব থেকে যায়), ডুপ্লিকেট নাম এক করা
//       (মার্জ), যেকোনো সদস্যের প্রোফাইল এডিট; শামীম মার্জ — সিড "মোঃ শামীম মিয়া"
//       + রেজিস্টার করা "মোঃ শামীম হাসান" এক করে নাম "মোঃ শামীম হাসান"
// Roles: super_admin / committee / member; মডারেটর = আলাদা ফ্ল্যাগ (is_moderator),
//        এডমিন যাকে খুশি মডারেটর বানাতে পারেন — কমিটি মানেই মডারেটর নয়।
// প্রথম রেজিস্টার করা ব্যবহারকারী স্বয়ংক্রিয়ভাবে Super Admin হয়।
//
// সৎ সীমাবদ্ধতা (README.md-তেও আছে):
//  - OTP নেই — রেজিস্ট্রেশন/লগইন শুধু ফোন/Gmail + ৪ সংখ্যার PIN-এ হয়।
//    পিন ভুলে গেলে শুধু Super Admin নতুন পিন সেট করে দিতে পারেন।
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
const USE_PGMEM = process.env.USE_PGMEM === 'true';
const SESSION_DAYS = 30;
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
  ['মেহেদী হাসান নাঈম', 'কার্যনির্বাহী কমিটি', 'সিনিয়র সহ-সভাপতি', 'committee'],
  ['মোঃ আলম আকন্দ', 'কার্যনির্বাহী কমিটি', 'সহ-সভাপতি', 'committee'],
  ['শাফায়েত আলম', 'কার্যনির্বাহী কমিটি', 'সাধারণ সম্পাদক', 'committee'],
  ['মোঃ শামীম হাসান', 'কার্যনির্বাহী কমিটি', 'সাংগঠনিক সম্পাদক', 'committee'],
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
  ['শরিফুল ইসলাম', 'সাধারণ সদস্য', '', 'member'],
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
  'এমদাদুল মিয়া', 'মোঃ শামীম হাসান', 'মোঃ খাইরুল আকন্দ', 'ফারুক মিয়া',
  'শরিফুল ইসলাম', 'জুয়েল মিয়া', 'জুনায়ীদ মিয়া', 'মাহবুব আলম কামরুল',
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
`CREATE TABLE IF NOT EXISTS gallery (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('photo','video')),
  title TEXT NOT NULL DEFAULT '',
  photo_data TEXT,
  video_url TEXT NOT NULL DEFAULT '',
  video_id TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
`CREATE TABLE IF NOT EXISTS ips_fund (
  id SERIAL PRIMARY KEY,
  person_name TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  entry_date DATE NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
];

// ---------------- v1.1 migration (লাইভ DB-তে নিরাপদ, idempotent) ----------------
// লেজারের ইংরেজি দাতার নাম → তালিকার বাংলা নাম (নভেম্বর ২০২৬-এর অনুদান মেলাতে)
const DONOR_MAP = {
  'Safaeat Alam': 'শাফায়েত আলম',
  'Tahsan Ahmad Sohel': 'তাহসান আহমেদ সোহেল',
  'HM Shamim Hasan': 'মোঃ শামীম হাসান', // v1.7: সদস্যের নাম "মোঃ শামীম মিয়া" থেকে "মোঃ শামীম হাসান" হয়েছে (মালিকের কথা মতো); নভেম্বরের ৳২০০ অনুদান এখনো তাঁর নামেই যোগ হয়
  'Amdadul Hok': 'এমদাদুল মিয়া',
  'Shofiqul Islam': 'শরিফুল ইসলাম', // v1.6: মালিক নিশ্চিত করেছেন Shofiqul Islam আর সদস্য শরিফুল ইসলাম একই ব্যক্তি (আগে ভুল করে 'শফিকুল ইসলাম' লেখা ছিল, এমন সদস্য নেই)
  'Khairul Islam': 'মোঃ খাইরুল আকন্দ',
  'Harun Akondo': 'হারুন মিয়া',
  'Shofiqul Akondo': 'শরীফ আকন্দ',
  'F A Faruk': 'ফারুক মিয়া',
  'Mahadi Hasan Naeem': 'মেহেদী হাসান নাঈম', // v1.6: সদস্যের আসল নাম "মোঃ নাঈর মিয়া" থেকে "মেহেদী হাসান নাঈম" করা হয়েছে (মালিকের কথা মতো); লেজারের English নাম "Mahadi Hasan Naeem" যেমন আছে তেমনই আছে
};
// চাউল কালেকশনের মতো সমষ্টিগত এন্ট্রি কোনো ব্যক্তির দান নয় — মেলানো যাবে না
const NON_PERSON_ENTRIES = new Set(['চাউল কালেকশন', 'মহল্লা থেকে চাঁদা কালেকশন', 'মহল্লা চাঁদা কালেকশন']);

async function addColumn(table, column, type) {
  try { await q(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`); }
  catch (e) { try { await q(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`); } catch (_) {} }
}

async function migrateV12() {
  // মডারেটর ফ্ল্যাগ (v1.2) — লাইভ DB-তে নিরাপদ, idempotent
  await addColumn('users', 'is_moderator', 'BOOLEAN NOT NULL DEFAULT FALSE');
}

// একই কানেকশনে ট্রানজাকশন চালানো (মার্জের জন্য) — pg-mem-এও চলে;
// connect() না থাকলে ট্রানজাকশন ছাড়াই ক্রমান্বয়ে চালানো হয়।
async function withTransaction(fn) {
  let client = null;
  try { if (pool && typeof pool.connect === 'function') client = await pool.connect(); } catch (e) { client = null; }
  if (!client) { await fn(q); return; }
  try {
    await client.query('BEGIN');
    await fn((text, params) => client.query(text, params));
    await client.query('COMMIT');
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally { client.release(); }
}

// v1.3 মার্জ (একবারের, idempotent, ট্রানজাকশনে):
// Latin "Tahsan Ahmad Sohel" নামে রেজিস্টার করা Super Admin-কে বাংলা সিড
// "তাহসান আহমেদ সোহেল"-এর সাথে মার্জ করা — নতুন সারি নয়, সিড সারিটাই
// Super Admin হবে। কোনো সারি না থাকলে বা ইতিমধ্যে মার্জ হয়ে গেলে কিছুই হয় না।
const MERGE_LATIN_NAME = 'Tahsan Ahmad Sohel';
const MERGE_BN_NAME = 'তাহসান আহমেদ সোহেল';
async function migrateV13() {
  try {
    const admin = await q(`SELECT * FROM users WHERE name=$1 AND role='super_admin'`, [MERGE_LATIN_NAME]);
    if (!admin.rows.length) return; // মার্জ করার মতো Latin অ্যাকাউন্ট নেই
    const seed = await q(`SELECT * FROM users WHERE name=$1 AND login_id IS NULL AND phone IS NULL AND pin_hash IS NULL`, [MERGE_BN_NAME]);
    if (!seed.rows.length) { console.log('[migrateV13] বাংলা সিড সারিটি আর খালি নেই — মার্জ করা হয়নি'); return; }
    const a = admin.rows[0], s = seed.rows[0];
    if (a.id === s.id) return;
    await withTransaction(async (tq) => {
      // ১. Latin সারির সাথে জড়িত সব রেফারেন্স সিড সারিতে ঘুরিয়ে দেওয়া
      await tq(`UPDATE dues SET user_id=$1 WHERE user_id=$2`, [s.id, a.id]);
      await tq(`UPDATE dues SET created_by=$1 WHERE created_by=$2`, [s.id, a.id]);
      await tq(`UPDATE ledger SET created_by=$1 WHERE created_by=$2`, [s.id, a.id]);
      await tq(`UPDATE documents SET created_by=$1 WHERE created_by=$2`, [s.id, a.id]);
      await tq(`UPDATE sessions SET user_id=$1 WHERE user_id=$2`, [s.id, a.id]);
      // ২. Latin সারি মোছা — login_id UNIQUE বলে সিড সারিতে লগইন বসানোর আগেই মুছতে হবে,
      //    নাহলে একই লগইন দুই সারিতে থাকায় ডাটাবেজ আটকে দেবে (এমনকি ট্রানজাকশনের ভিতরেও)।
      await tq(`DELETE FROM users WHERE id=$1`, [a.id]);
      // ৩. সিড সারিতে এডমিনের লগইন/ফোন/ইমেইল/PIN/ছবি বসানো (ছবি: এডমিনের না থাকলে সিডেরটাই থাকে);
      //    সিড সারির ক্যাটাগরি/পদ/seq/মাসিক চাঁদা যেমন ছিল তেমনই থাকে।
      await tq(`UPDATE users SET login_id=$1, phone=$2, email=$3, pin_hash=$4, photo=COALESCE($5, photo), role='super_admin' WHERE id=$6`,
        [a.login_id, a.phone, a.email, a.pin_hash, a.photo, s.id]);
    });
    console.log(`[migrateV13] মার্জ হয়েছে: Latin Super Admin (id ${a.id}) → বাংলা সিড সদস্য (id ${s.id})`);
  } catch (e) {
    // মার্জ না হলে অ্যাপ বন্ধ হবে না — পরের রিস্টার্টে আবার চেষ্টা হবে (idempotent)
    console.error('[migrateV13] মার্জ হয়নি:', e.message);
  }
}

// v1.6 নাম ঠিক (একবারের, idempotent):
// "মোঃ নাঈর মিয়া" → "মেহেদী হাসান নাঈম", "শরীফ মিয়া" → "শরিফুল ইসলাম" —
// মালিক নিশ্চিত করেছেন এই দুটোই আসল নাম। শুধু নাম বদলায়; id/seq/পদ/role/
// মাসিক চাঁদা সব আগের মতোই থাকে। নতুন নামের সারি আগে থেকে থাকলে কিছুই হয় না।
const RENAME_V16 = [
  ['মোঃ নাঈর মিয়া', 'মেহেদী হাসান নাঈম'],
  ['শরীফ মিয়া', 'শরিফুল ইসলাম'],
];
async function migrateV16() {
  try {
    for (const [oldName, newName] of RENAME_V16) {
      const oldRow = await q(`SELECT id FROM users WHERE name=$1`, [oldName]);
      if (!oldRow.rows.length) continue; // পুরনো নামের সারি নেই — আগেই বদলে গেছে
      const newRow = await q(`SELECT id FROM users WHERE name=$1`, [newName]);
      if (newRow.rows.length) { console.log(`[migrateV16] ${newName} আগেই আছে — ${oldName} বদলানো হয়নি`); continue; }
      await q(`UPDATE users SET name=$1 WHERE name=$2`, [newName, oldName]);
      console.log(`[migrateV16] নাম বদলেছে: ${oldName} → ${newName}`);
    }
  } catch (e) {
    // নাম না বদলালে অ্যাপ বন্ধ হবে না — পরের রিস্টার্টে আবার চেষ্টা হবে (idempotent)
    console.error('[migrateV16] নাম বদল হয়নি:', e.message);
  }
}

// দুই সদস্য সারি এক করা (মার্জ) — ডুপ্লিকেট সারির সবকিছু রাখা সারিতে যায়,
// তারপর ডুপ্লিকেট সারি মোছা হয়। ট্রানজাকশনের ভিতরে চালাতে হয় (tq দিয়ে)।
// রাখা সারির ক্যাটাগরি/পদ/role/seq যেমন ছিল তেমনই থাকে; লগইন/ফোন/ইমেইল/PIN/ছবি
// শুধু রাখা সারিতে খালি থাকলে ডুপ্লিকেটেরটা বসে; মডারেটর ও মাসিক চাঁদা দুটোর
// যেকোনো একটায় থাকলেই থাকে; মাসিক অংক রাখা সারিরটা, না থাকলে ডুপ্লিকেটেরটা।
async function mergeMemberRows(tq, keep, dup) {
  // ১. ডুপ্লিকেটের সাথে জড়িত সব রেফারেন্স রাখা সারিতে ঘুরিয়ে দেওয়া
  await tq(`UPDATE dues SET user_id=$1 WHERE user_id=$2`, [keep.id, dup.id]);
  await tq(`UPDATE dues SET created_by=$1 WHERE created_by=$2`, [keep.id, dup.id]);
  await tq(`UPDATE dues SET member_name=$1 WHERE member_name=$2`, [keep.name, dup.name]);
  await tq(`UPDATE ledger SET created_by=$1 WHERE created_by=$2`, [keep.id, dup.id]);
  await tq(`UPDATE ledger SET person_name=$1 WHERE person_name=$2`, [keep.name, dup.name]);
  await tq(`UPDATE documents SET created_by=$1 WHERE created_by=$2`, [keep.id, dup.id]);
  await tq(`UPDATE sessions SET user_id=$1 WHERE user_id=$2`, [keep.id, dup.id]);
  // ২. ডুপ্লিকেট সারি মোছা — login_id UNIQUE বলে রাখা সারিতে লগইন বসানোর আগেই
  //    মুছতে হবে, নাহলে একই লগইন দুই সারিতে থাকায় ডাটাবেজ আটকে দেবে।
  await tq(`DELETE FROM users WHERE id=$1`, [dup.id]);
  // ৩. রাখা সারিতে ডুপ্লিকেটের লগইন/ফোন/ইমেইল/PIN/ছবি ও ফ্ল্যাগগুলো মেলানো
  const mod = !!(keep.is_moderator || dup.is_moderator);
  const payer = !!(keep.monthly_payer || dup.monthly_payer);
  const amt = keep.monthly_amount != null ? keep.monthly_amount : dup.monthly_amount;
  await tq(`UPDATE users SET login_id=COALESCE(login_id,$1), phone=COALESCE(phone,$2), email=COALESCE(email,$3), pin_hash=COALESCE(pin_hash,$4), photo=COALESCE(photo,$5), is_moderator=$6, monthly_payer=$7, monthly_amount=$8 WHERE id=$9`,
    [dup.login_id, dup.phone, dup.email, dup.pin_hash, dup.photo, mod, payer, amt, keep.id]);
}

// v1.7 শামীম মার্জ (একবারের, idempotent, ট্রানজাকশনে):
// সিড "মোঃ শামীম মিয়া" (সাংগঠনিক সম্পাদক, মডারেটর, মাসিক চাঁদা ৳২০০, ফোন নেই)
// আর রেজিস্টার করা "মোঃ শামীম হাসান" (সাধারণ সদস্য, ফোন 01920156473) — একই
// ব্যক্তি, দুই সারি। সিড সারিটাই থাকে, নাম হয় "মোঃ শামীম হাসান", ফোন ও লগইন
// ডুপ্লিকেট সারি থেকে আসে। কোনো সারি না থাকলে বা ইতিমধ্যে মার্জ হয়ে গেলে কিছুই হয় না।
const SHAMIM_KEEP_NAME = 'মোঃ শামীম মিয়া';
const SHAMIM_FINAL_NAME = 'মোঃ শামীম হাসান';
async function migrateV17() {
  try {
    const keep = await q(`SELECT * FROM users WHERE name=$1`, [SHAMIM_KEEP_NAME]);
    const dup = await q(`SELECT * FROM users WHERE name=$1`, [SHAMIM_FINAL_NAME]);
    if (keep.rows.length && dup.rows.length) {
      const k = keep.rows[0], d = dup.rows[0];
      if (k.id === d.id) return;
      await withTransaction(async (tq) => {
        // সিড সারির নাম আগে ঠিক করা হয়, যাতে চাঁদা/লেজারের নাম একবারেই নতুন নামে যায়
        await tq(`UPDATE users SET name=$1 WHERE id=$2`, [SHAMIM_FINAL_NAME, k.id]);
        await mergeMemberRows(tq, { ...k, name: SHAMIM_FINAL_NAME }, d);
      });
      console.log(`[migrateV17] মার্জ হয়েছে: ${SHAMIM_FINAL_NAME} (id ${d.id}) → সিড সদস্য (id ${k.id}), নাম এখন ${SHAMIM_FINAL_NAME}`);
    } else if (keep.rows.length && !dup.rows.length) {
      // ডুপ্লিকেট সারি আগেই নেই — শুধু সিড সারির নাম ঠিক করা (মালিকের কথা মতো নাম "মোঃ শামীম হাসান")
      await q(`UPDATE users SET name=$1 WHERE id=$2`, [SHAMIM_FINAL_NAME, keep.rows[0].id]);
      console.log(`[migrateV17] নাম ঠিক হয়েছে: ${SHAMIM_KEEP_NAME} → ${SHAMIM_FINAL_NAME}`);
    } else if (!keep.rows.length && dup.rows.length) {
      // সিড সারি নেই, ডুপ্লিকেট সারিই একমাত্র শামীম — নাম ইতিমধ্যে ঠিক আছে, কিছুই করার নেই
      console.log('[migrateV17] সিড সারি নেই — ডুপ্লিকেট সারিই একমাত্র শামীম, কিছু করা হয়নি');
    }
  } catch (e) {
    // মার্জ না হলে অ্যাপ বন্ধ হবে না — পরের রিস্টার্টে আবার চেষ্টা হবে (idempotent)
    console.error('[migrateV17] মার্জ হয়নি:', e.message);
  }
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

// সদস্য কি সব মাস দেখতে পারবে? (শুধু Super Admin ও মডারেটর — v1.2 থেকে কমিটি মানেই মডারেটর নয়)
const canViewAll = (u) => u.role === 'super_admin' || u.is_moderator === true;
// মডারেটর শুধু দেখতে পারেন — কোনো লেখা/বদল/মোছা/যাচাই করতে পারবেন না (সার্ভারেই আটকানো)
const modReadOnly = (req, res, next) => {
  if (req.user.is_moderator) return res.status(403).json({ error: 'মডারেটর শুধু দেখতে পারেন, কিছু বদলাতে পারবেন না' });
  next();
};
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
    await migrateV12();
    await migrateV13();
    await migrateV16();
    await migrateV17();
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
// আপলোড ফোল্ডার না থাকলে বানিয়ে নেওয়া — নাহলে multer ফাইল লিখতে পারে না।
// (গ্যালারি ভিডিও public/uploads/videos-এ থাকে; Render free ডিস্ক ephemeral,
// তাই রিস্টার্টে মুছে যেতে পারে — মালিক ঝুঁকি মেনে নিয়েছেন, v1.10।)
for (const d of ['uploads', path.join('uploads', 'videos')]) {
  try { fs.mkdirSync(path.join(__dirname, 'public', d), { recursive: true }); } catch (e) {}
}
// গ্যালারি ভিডিও সরাসরি আপলোড (v1.10) — ১০ মিনিট পর্যন্ত, ২০০ MB ক্যাপ।
const uploadVideo = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, 'public', 'uploads', 'videos')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')),
  }),
  limits: { fileSize: 200 * 1024 * 1024 },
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
  // v1 নিয়ম বহাল: ফোন নম্বর শুধু Super Admin ও মডারেটর দেখেন; অন্যরা শুধু নাম ও প্রোফাইল ছবি দেখেন।
  const o = { id: u.id, name: u.name, photo: u.photo, category: u.category, post: u.post, role: u.role, is_moderator: !!u.is_moderator, monthly_payer: u.monthly_payer, monthly_amount: u.monthly_amount };
  if (isAdmin) { o.phone = u.phone; o.email = u.email; o.login_id = u.login_id; }
  return o;
}

// ---------------- Public / health ----------------
app.get('/api/health', (req, res) => res.json({
  ok: true, org: ORG.name, db_ready: dbReady,
  error: dbReady ? null : dbErrorMsg,
}));
app.get('/api/org', (req, res) => res.json({ org: ORG }));

// ---------------- Auth: PIN (v1.2 — OTP পুরোপুরি তুলে দেওয়া হয়েছে) ----------------
// রেজিস্ট্রেশন: ফোন/Gmail + নাম + ফোন + ছবি + ৪ সংখ্যার PIN — কোনো OTP লাগে না।
// লগইন: ফোন/Gmail + PIN। পিন ভুলে গেলে শুধু Super Admin নতুন পিন সেট করে দিতে পারেন।
app.post('/api/auth/register', needDb, async (req, res) => {
  try {
    const { login_id, name, phone, photo, pin } = req.body;
    const lid = normLogin(login_id || '');
    if (!isPhone(lid) && !isEmail(lid)) {
      return res.status(400).json({ error: 'সঠিক মোবাইল নম্বর (01XXXXXXXXX) বা Gmail দিন' });
    }
    if (!/^\d{4}$/.test(String(pin || '').trim())) {
      return res.status(400).json({ error: '৪ সংখ্যার পিন দিন' });
    }
    const cleanName = String(name || '').trim();
    if (cleanName.length < 3) return res.status(400).json({ error: 'সঠিক নাম দিন' });
    const cleanPhone = String(phone || '').trim();
    if (!isPhone(cleanPhone) && !isEmail(cleanPhone)) return res.status(400).json({ error: 'সঠিক ফোন নম্বর দিন' });
    if (photo && String(photo).length > 400000) return res.status(400).json({ error: 'ছবি অনেক বড়। ছোট ছবি দিন।' });
    const dup = await q(`SELECT id FROM users WHERE login_id=$1`, [lid]);
    if (dup.rows.length) return res.status(400).json({ error: 'এই নম্বর/ইমেইল দিয়ে আগেই অ্যাকাউন্ট আছে। লগইন করুন।' });
    const claimed = await q(`SELECT COUNT(*) c FROM users WHERE login_id IS NOT NULL`, []);
    const isFirst = Number(claimed.rows[0].c) === 0;
    // তালিকার নামের সাথে মিললে সেই সদস্যের পদ/ক্যাটাগরি/রোলই থাকবে (v1.3 — দাবি/claim):
    // একই নামে খালি (ফোন/PIN/লগইন নেই) সদস্য থাকলে নতুন সারি না বানিয়ে সেই সারিটাই
    // দাবি করা হয়; নামটি আগেই দাবি করা থাকলে (ফোন/PIN আছে) রেজিস্টার হয় না।
    const sameName = await q(`SELECT * FROM users WHERE name=$1 ORDER BY id`, [cleanName]);
    const unclaimed = sameName.rows.find((r) => !r.login_id && !r.phone && !r.pin_hash);
    let user;
    if (unclaimed) {
      const m = unclaimed;
      const role = isFirst ? 'super_admin' : m.role;
      const upd = await q(`UPDATE users SET login_id=$1, phone=$2, email=$3, photo=$4, role=$5, pin_hash=$6 WHERE id=$7 RETURNING *`,
        [lid, isPhone(cleanPhone) ? cleanPhone : null, isEmail(cleanPhone) ? cleanPhone : (isEmail(lid) ? lid : null),
         photo || m.photo, role, hash(String(pin).trim()), m.id]);
      user = upd.rows[0];
    } else if (sameName.rows.length) {
      return res.status(400).json({ error: 'এই নামে অ্যাকাউন্ট আগেই আছে। নামটি আপনার হলে এডমিনের সাথে যোগাযোগ করুন।' });
    } else {
      const ins = await q(`INSERT INTO users (login_id, phone, email, name, photo, category, role, pin_hash)
        VALUES ($1,$2,$3,$4,$5,'সাধারণ সদস্য',$6,$7) RETURNING *`,
        [lid, isPhone(cleanPhone) ? cleanPhone : null, isEmail(lid) ? lid : (isEmail(cleanPhone) ? cleanPhone : null),
         cleanName, photo || null, isFirst ? 'super_admin' : 'member', hash(String(pin).trim())]);
      user = ins.rows[0];
    }
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
      [token, user.id]);
    res.json({ ok: true, token, user: publicMember(user, user.role === 'super_admin' || user.is_moderator === true), is_first_admin: isFirst });
  } catch (e) {
    if (String(e.message).includes('duplicate')) return res.status(400).json({ error: 'এই নম্বর/ইমেইল দিয়ে আগেই অ্যাকাউন্ট আছে। লগইন করুন।' });
    res.status(500).json({ error: e.message });
  }
});

// ---------------- Auth: ৪ সংখ্যার PIN দিয়ে লগইন ----------------
// রেজিস্ট্রেশনের সময় পিন সেট হয়; তারপর থেকে শুধু ফোন/Gmail + PIN — OTP নেই।
app.post('/api/auth/login-pin', needDb, async (req, res) => {
  try {
    const login_id = normLogin(req.body.login_id || '');
    const pin = String(req.body.pin || '').trim();
    if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: '৪ সংখ্যার পিন দিন' });
    const u = await q(`SELECT * FROM users WHERE login_id=$1`, [login_id]);
    if (!u.rows.length) return res.status(404).json({ error: 'এই নম্বর/ইমেইলে অ্যাকাউন্ট নেই। আগে সাইনআপ করুন।' });
    const user = u.rows[0];
    if (!user.pin_hash) {
      return res.json({ ok: false, needs_pin: true, message: 'পিন সেট করা হয়নি। এডমিনের সাথে যোগাযোগ করুন — এডমিন আপনার পিন সেট করে দেবেন।' });
    }
    if (hash(pin) !== user.pin_hash) return res.status(400).json({ error: 'পিন ভুল হয়েছে।' });
    const token = crypto.randomBytes(32).toString('hex');
    await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, NOW() + INTERVAL '30 days')`,
      [token, user.id]);
    res.json({ ok: true, token, user: publicMember(user, user.role === 'super_admin' || user.is_moderator === true) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// এডমিন কারো পিন সরাসরি সেট করে দিতে পারেন (v1.2 — OTP নেই বলে এটাই পিন সেট/রিসেটের উপায়)
// পিন সেট করা নেই এমন ব্যবহারকারী (v1-এ OTP দিয়ে রেজিস্টার করা) — এডমিন তার পিন সেট করে দিলেই তিনি PIN দিয়ে লগইন করতে পারবেন।
app.post('/api/admin/set-pin/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { pin } = req.body;
    if (!/^\d{4}$/.test(String(pin || '').trim())) return res.status(400).json({ error: '৪ সংখ্যার পিন দিন' });
    const upd = await q(`UPDATE users SET pin_hash=$1 WHERE id=$2 RETURNING id, name`, [hash(String(pin).trim()), req.params.id]);
    if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    res.json({ ok: true, message: 'পিন সেট হয়েছে। ব্যবহারকারী এখন PIN দিয়ে লগইন করতে পারবেন।' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// এডমিন কারো পিন মুছে দিতে পারেন (তারপর set-pin দিয়ে নতুন পিন সেট করে দিতে হবে)
app.post('/api/admin/reset-pin/:id', needDb, auth, adminOnly, async (req, res) => {
  const upd = await q(`UPDATE users SET pin_hash=NULL WHERE id=$1 RETURNING id, name`, [req.params.id]);
  if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  res.json({ ok: true, message: 'পিন মুছে গেছে। এডমিন নতুন পিন সেট করে দিতে পারবেন।' });
});

// নিজের পিন বদলানো (লগইন থাকা অবস্থায়)
app.post('/api/auth/change-pin', needDb, auth, modReadOnly, async (req, res) => {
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


app.post('/api/auth/logout', needDb, async (req, res) => {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (t) await q(`DELETE FROM sessions WHERE token=$1`, [t]).catch(() => {});
  res.json({ ok: true });
});

// ---------------- Me / members ----------------
app.get('/api/me', needDb, auth, async (req, res) => {
  res.json({ user: publicMember(req.user, true) }); // নিজের তথ্য নিজে পুরোটা দেখতে পারে
});

app.put('/api/me', needDb, auth, modReadOnly, async (req, res) => {
  try {
    const { name, phone, photo } = req.body;
    const cleanName = String(name || req.user.name).trim();
    const cleanPhone = String(phone || req.user.phone || '').trim();
    if (photo && String(photo).length > 400000) return res.status(400).json({ error: 'ছবি অনেক বড়।' });
    const upd = await q(`UPDATE users SET name=$1, phone=$2, photo=$3 WHERE id=$4 RETURNING *`,
      [cleanName, cleanPhone || null, photo !== undefined ? photo : req.user.photo, req.user.id]);
    res.json({ ok: true, user: publicMember(upd.rows[0], true) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/members', needDb, auth, async (req, res) => {
  const isAdmin = req.user.role === 'super_admin' || req.user.is_moderator === true;
  // পোস্টারের সিরিয়াল: ক্যাটাগরি ক্রমে, তারপর seq (বর্ণমালা নয়)
  const r = await q(`SELECT * FROM users ORDER BY
    CASE category WHEN 'কার্যনির্বাহী কমিটি' THEN 1 WHEN 'উপদেষ্টা' THEN 2 WHEN 'অভিভাবক' THEN 3 ELSE 4 END, COALESCE(seq, 999999), id`);
  if (!isAdmin) {
    // সাধারণ সদস্য: শুধু নাম ও প্রোফাইল ছবি (ফোন নম্বর শুধু Super Admin ও মডারেটর দেখেন — v1 নিয়ম)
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

// ---------------- হোম ব্যানার (v1.8) ----------------
// হোম পেজের উপরের ব্যানার: ছবি (দলগত ছবি — ডিফল্ট) / ইউটিউব ভিডিও / নোটিশ।
// শুধু Super Admin বদলাতে পারেন; সবাই (লগইন ছাড়াও) দেখতে পারেন।
// ভিডিও শুধু ইউটিউব লিংক — ফাইল আপলোড নয় (Render free ডিস্ক ephemeral, আপলোড করা ভিডিও রিস্টার্টে মুছে যাবে)।
function youtubeId(url) {
  if (!url) return null;
  const m = String(url).trim().match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
async function getBanner() {
  const r = await q(`SELECT key, value FROM settings WHERE key IN ('home_banner_type','home_banner_video_url','home_notice_title','home_notice_text')`);
  const s = {};
  r.rows.forEach((x) => { s[x.key] = x.value; });
  const type = ['photo', 'video', 'notice'].includes(s.home_banner_type) ? s.home_banner_type : 'photo';
  const video_url = s.home_banner_video_url || '';
  return { type, video_url, video_id: type === 'video' ? youtubeId(video_url) : null, notice_title: s.home_notice_title || '', notice_text: s.home_notice_text || '' };
}
app.get('/api/home-banner', needDb, async (req, res) => {
  res.json(await getBanner());
});
app.put('/api/admin/home-banner', needDb, auth, adminOnly, async (req, res) => {
  try {
    let { type, video_url, notice_title, notice_text } = req.body;
    if (!['photo', 'video', 'notice'].includes(type)) return res.status(400).json({ error: 'ব্যানারের ধরন ঠিক করুন (ছবি / ভিডিও / নোটিশ)' });
    if (type === 'video' && !youtubeId(video_url)) return res.status(400).json({ error: 'সঠিক ইউটিউব লিংক দিন' });
    // নোটিশ খালি থাকলে (শিরোনাম+লেখা দুটোই ফাঁকা) সেটা মোছা ধরা হয় — ছবিতে ফিরে যায়
    if (type === 'notice' && !String(notice_title || '').trim() && !String(notice_text || '').trim()) type = 'photo';
    const pairs = {
      home_banner_type: type,
      home_banner_video_url: type === 'video' ? String(video_url).trim() : '',
      home_notice_title: type === 'notice' ? String(notice_title || '').trim() : '',
      home_notice_text: type === 'notice' ? String(notice_text || '').trim() : '',
    };
    for (const [k, v] of Object.entries(pairs)) {
      await q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [k, v])
        .catch(async () => {
          const ex = await q(`SELECT key FROM settings WHERE key=$1`, [k]);
          if (ex.rows.length) await q(`UPDATE settings SET value=$2 WHERE key=$1`, [k, v]);
          else await q(`INSERT INTO settings (key, value) VALUES ($1,$2)`, [k, v]);
        });
    }
    res.json({ ok: true, banner: await getBanner() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------------- হোম গ্যালারি (v1.9 + v1.10) ----------------
// হোম পেজের গ্যালারি: ছবি ও ভিডিও এক জায়গায়। ছবি ডাটাবেজে থাকে (রিস্টার্টে মুছে না);
// ভিডিও সরাসরি আপলোড (১০ মিনিট পর্যন্ত, public/uploads/videos-এ থাকে — Render free
// ডিস্ক ephemeral, তাই রিস্টার্টে মুছে যেতে পারে; মালিক ঝুঁকি মেনে নিয়েছেন) অথবা
// ইউটিউব লিংক। দেখা সবাই পারে (লগইন ছাড়াও); লেখা শুধু Super Admin।
app.get('/api/gallery', needDb, async (req, res) => {
  const r = await q(`SELECT id, type, title, photo_data, video_url, video_id, created_at FROM gallery ORDER BY id DESC`);
  res.json({ items: r.rows });
});
app.post('/api/admin/gallery', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { type, title, photo_data, video_url } = req.body;
    const t = String(title || '').trim();
    if (type === 'photo') {
      if (!photo_data || typeof photo_data !== 'string' || !photo_data.startsWith('data:image/')) return res.status(400).json({ error: 'ছবি দিন' });
      if (photo_data.length > 1400000) return res.status(400).json({ error: 'ছবি অনেক বড়। ১ MB-এর ছোট ছবি দিন।' });
      const ins = await q(`INSERT INTO gallery (type, title, photo_data, created_by) VALUES ('photo',$1,$2,$3) RETURNING id, type, title, photo_data, video_url, video_id, created_at`, [t, photo_data, req.user.id]);
      return res.json({ ok: true, item: ins.rows[0] });
    }
    if (type === 'video') {
      const vid = youtubeId(video_url);
      if (!vid) return res.status(400).json({ error: 'সঠিক ইউটিউব লিংক দিন' });
      const ins = await q(`INSERT INTO gallery (type, title, video_url, video_id, created_by) VALUES ('video',$1,$2,$3,$4) RETURNING id, type, title, photo_data, video_url, video_id, created_at`, [t, String(video_url).trim(), vid, req.user.id]);
      return res.json({ ok: true, item: ins.rows[0] });
    }
    return res.status(400).json({ error: 'ধরন ঠিক করুন (ছবি / ভিডিও)' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/gallery/upload-video', needDb, auth, adminOnly, uploadVideo.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'ভিডিও ফাইল দিন' });
    if (!String(req.file.mimetype || '').startsWith('video/')) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'শুধু ভিডিও ফাইল আপলোড করা যায়' });
    }
    const t = String(req.body.title || '').trim();
    const url = '/uploads/videos/' + req.file.filename;
    const ins = await q(`INSERT INTO gallery (type, title, video_url, video_id, created_by) VALUES ('video',$1,$2,NULL,$3) RETURNING id, type, title, photo_data, video_url, video_id, created_at`, [t, url, req.user.id]);
    res.json({ ok: true, item: ins.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/admin/gallery/:id', needDb, auth, adminOnly, async (req, res) => {
  const r = await q(`SELECT * FROM gallery WHERE id=$1`, [req.params.id]);
  if (r.rows.length && r.rows[0].video_url && r.rows[0].video_url.startsWith('/uploads/')) {
    fs.unlink(path.join(__dirname, 'public', r.rows[0].video_url), () => {});
  }
  await q(`DELETE FROM gallery WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------------- Dashboard ----------------
// গত মাসের হিসাব — v1.10 থেকে লগইন লাগে (মালিকের নির্দেশ: অ্যাকাউন্ট ছাড়া
// কেউ হিসাব দেখতে পারবে না — v1.2-এর "সবাই দেখবে" নিয়ম বদলে গেছে)।
app.get('/api/last-month', needDb, auth, async (req, res) => {
  const now = new Date();
  let m = now.getMonth(), y = now.getFullYear(); // getMonth 0-ভিত্তিক: বর্তমান মাসের আগের মাস
  if (m === 0) { m = 12; y -= 1; }
  const t = await q(`SELECT kind, COALESCE(SUM(amount),0) s FROM ledger WHERE month=$1 AND year=$2 GROUP BY kind`, [m, y]);
  let income = 0, expense = 0;
  t.rows.forEach((r) => { if (r.kind === 'income') income = Number(r.s); else expense = Number(r.s); });
  const MONTHS_BN = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
  res.json({ month: m, year: y, month_name: MONTHS_BN[m - 1], income, expense, balance: income - expense });
});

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
  // আয় ও ব্যয় আলাদা আলাদা তালিকা (মিশিয়ে নয়)। সদস্য: আয় শুধু চলতি মাসের (কনফার্ম হওয়া);
  // ব্যয়: যেকোনো মাসের (v1.2) — তাই সাম্প্রতিক ব্যয় সবার জন্য সব মাস থেকে।
  const recent_income = await q(
    all ? `SELECT * FROM ledger WHERE kind='income' ORDER BY entry_date DESC, id DESC LIMIT 5`
        : `SELECT * FROM ledger WHERE kind='income' AND month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC LIMIT 5`, all ? [] : [m, y]);
  const recent_expense = await q(
    `SELECT * FROM ledger WHERE kind='expense' ORDER BY entry_date DESC, id DESC LIMIT 5`);
  // গত মাসের মোট আয়-ব্যয় (হোমের "গত মাসের হিসাব" কার্ডের জন্য)
  let pm = m - 1, py = y;
  if (pm === 0) { pm = 12; py -= 1; }
  const pt = await q(`SELECT kind, COALESCE(SUM(amount),0) s FROM ledger WHERE month=$1 AND year=$2 GROUP BY kind`, [pm, py]);
  let prev_income = 0, prev_expense = 0;
  pt.rows.forEach((r) => { if (r.kind === 'income') prev_income = Number(r.s); else prev_expense = Number(r.s); });
  res.json({
    scope: all ? 'all' : 'month', can_view_all: all,
    total_income: all ? income : mi, total_expense: all ? expense : me, balance: all ? income - expense : mi - me,
    month_income: mi, month_expense: me, month: m, year: y,
    prev_month: pm, prev_year: py, prev_month_income: prev_income, prev_month_expense: prev_expense,
    payers_total: Number(payers.rows[0].c), payers_paid: Number(paid.rows[0].c),
    month_collected: Number(coll.rows[0].s),
    recent_income: recent_income.rows, recent_expense: recent_expense.rows,
  });
});

// ---------------- Ledger (আয়-ব্যয়) ----------------
app.get('/api/ledger', needDb, auth, async (req, res) => {
  // v1.4 নিয়ম (সার্ভারেই জোর করা হয়):
  //  - ব্যয়: সবাই যেকোনো মাস দেখতে পারে (অনুরোধ করা মাসই দেওয়া হয়)।
  //  - আয়: সাধারণ সদস্য শুধু চলতি মাস; এডমিন/মডারেটর যেকোনো মাস।
  //  বাগের কারণ (v1.3 পর্যন্ত): ফ্রন্টএন্ড kind ছাড়া মাস চাইতো, আর kind না থাকলে
  //  forcedMonth() সদস্যদের চলতি মাসে আটকে দিতো — তাই ব্যয়ের ট্যাবে নভেম্বর
  //  বাছলেও ডিসেম্বরের (খালি) হিসাব আসতো। এখন kind ছাড়া অনুরোধেও সদস্যরা
  //  একই জবাবে পান: অনুরোধ করা মাসের ব্যয় + চলতি মাসের আয়।
  const kind = req.query.kind;
  const now = new Date();
  const runMonth = now.getMonth() + 1, runYear = now.getFullYear();
  const reqM = parseInt(req.query.month, 10), reqY = parseInt(req.query.year, 10);
  const validReq = reqM >= 1 && reqM <= 12 && reqY >= 2026;
  const reqMonth = validReq ? reqM : runMonth; // অনুরোধ করা মাস (বৈধ হলে), নাহলে চলতি মাস
  const reqYear = validReq ? reqY : runYear;
  let month, year, rows;
  if (req.query.all === '1' && canViewAll(req.user)) {
    rows = await q(`SELECT * FROM ledger ${kind ? `WHERE kind='${kind === 'income' ? 'income' : 'expense'}'` : ''} ORDER BY entry_date DESC, id DESC LIMIT 100`);
    month = reqMonth; year = reqYear;
  } else if (kind === 'expense') {
    // ব্যয়: সবার জন্য অনুরোধ করা মাস (আগের মতোই)
    month = reqMonth; year = reqYear;
    rows = await q(`SELECT * FROM ledger WHERE month=$1 AND year=$2 AND kind='expense' ORDER BY entry_date DESC, id DESC`, [month, year]);
  } else if (kind === 'income') {
    // আয়: সদস্য শুধু চলতি মাস, এডমিন/মডারেটর অনুরোধ করা মাস (আগের মতোই)
    ({ month, year } = forcedMonth(req));
    rows = await q(`SELECT * FROM ledger WHERE month=$1 AND year=$2 AND kind='income' ORDER BY entry_date DESC, id DESC`, [month, year]);
  } else if (canViewAll(req.user)) {
    // এডমিন/মডারেটর, kind ছাড়া: অনুরোধ করা মাসের দুই ধরনই (আগের মতোই)
    ({ month, year } = forcedMonth(req));
    rows = await q(`SELECT * FROM ledger WHERE month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC`, [month, year]);
  } else {
    // সাধারণ সদস্য, kind ছাড়া: একই জবাবে অনুরোধ করা মাসের ব্যয় + চলতি মাসের আয়
    month = reqMonth; year = reqYear;
    rows = await q(`SELECT * FROM ledger WHERE (kind='expense' AND month=$1 AND year=$2) OR (kind='income' AND month=$3 AND year=$4) ORDER BY entry_date DESC, id DESC`,
      [reqMonth, reqYear, runMonth, runYear]);
  }
  res.json({ ledger: rows.rows, month, year, run_month: runMonth, run_year: runYear, can_view_all: canViewAll(req.user), expense_any_month: true });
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
  // সাধারণ সদস্য: শুধু চলতি মাস (সার্ভারেই জোর করা হয়); এডমিন/মডারেটর: যেকোনো মাস
  const { month, year } = forcedMonth(req);
  const payers = await q(`SELECT id, name, photo, category, post, monthly_amount FROM users WHERE monthly_payer=TRUE ORDER BY COALESCE(seq, 999999), id`);
  let rows = await q(`SELECT * FROM dues WHERE month=$1 AND year=$2 ORDER BY id`, [month, year]);
  // v1.2: যাচাই বাকি (অনিষ্পন্ন) জমা সদস্যদের দেখানো হয় না — শুধু এডমিন/মডারেটর দেখেন।
  // পরিশোধ হওয়ার পরেই সদস্যরা দেখতে পারেন।
  if (!canViewAll(req.user)) rows = { rows: rows.rows.filter((r) => r.status === 'পরিশোধ') };
  const byUser = {};
  rows.rows.forEach((r) => {
    const k = r.user_id || ('n:' + r.member_name);
    (byUser[k] = byUser[k] || []).push(r);
  });
  const mt = await monthTotals(month, year);
  // v1.10: এই মাসে লেজার আয় হিসেবে ঢোকা টাকা (নভেম্বর ২০২৬-এর চাঁদা শুধু
  // লেজারেই আছে, dues টেবিলে নেই) — প্রত্যেক চাঁদাদাতার নামে মিলিয়ে তার
  // লেজার এন্ট্রিগুলোও দেওয়া হয়, যাতে চাঁদার পাতা থেকেই সেগুলো ইডিট করা যায়।
  const ledRows = await q(`SELECT * FROM ledger WHERE kind='income' AND month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC`, [month, year]);
  const usersByName = new Map((await q(`SELECT id, name FROM users`)).rows.map((u) => [u.name, u.id]));
  const ledByUser = {};
  ledRows.rows.forEach((r) => {
    if (!r.person_name || NON_PERSON_ENTRIES.has(r.person_name)) return;
    const id = usersByName.get(DONOR_MAP[r.person_name] || r.person_name);
    if (!id) return;
    (ledByUser[id] = ledByUser[id] || []).push(r);
  });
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
      total_given: totals.get(p.id) || 0, status, payments: ds, ledger_entries: ledByUser[p.id] || [] };
  });
  // যেসব জমা মাসিক তালিকার বাইরের নামে আছে, সেগুলোও দেখাই
  const payerIds = new Set(payers.rows.map((p) => p.id));
  const extra = rows.rows.filter((r) => r.user_id && !payerIds.has(r.user_id));
  // ওই মাসের দাতা যারা ৮৫ জনের তালিকায় নেই (তালিকার বাইরের কারো অনুদান)
  const donors = mt.donors;
  res.json({ month, year, can_view_all: canViewAll(req.user), payers: list, extra_payments: extra, all_payments: rows.rows, donors });
});

// v1.7: মডারেটর নিজের চাঁদা দিতে পারেন — অন্যের নামে জমা শুধু Super Admin (নিচের হ্যান্ডলারেই আটকানো)
app.post('/api/dues/pay', needDb, auth, async (req, res) => {
  try {
    const { user_id, month, year, amount, method, trxid, entry_date } = req.body;
    const m = parseInt(month, 10), y = parseInt(year, 10);
    if (!m || m < 1 || m > 12 || !y) return res.status(400).json({ error: 'মাস ও সাল ঠিক করে সিলেক্ট করুন' });
    if (!(Number(amount) > 0)) return res.status(400).json({ error: 'সঠিক টাকার অংক দিন' });
    // v1.2: হাতে ক্যাশ যোগ হয়েছে — ক্যাশে TrxID লাগে না
    if (!['বিকাশ', 'নগদ', 'রকেট', 'হাতে ক্যাশ'].includes(method)) return res.status(400).json({ error: 'বিকাশ / নগদ / রকেট / হাতে ক্যাশ সিলেক্ট করুন' });
    // v1.8: বিকাশ/নগদ/রকেটে TrxID ছাড়া জমা নেওয়া হয় না — TrxID না থাকলে এডমিন মিলাতে পারেন না (শামীমের যাচাই বাকি ৳২০০ জমায় TrxID ছিলো না, ২০২৬-১২-০২)
    if (['বিকাশ', 'নগদ', 'রকেট'].includes(method) && !String(trxid || '').trim()) return res.status(400).json({ error: 'TrxID দিন' });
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
    const { amount, method, trxid, status, entry_date, month, year } = req.body;
    // v1.8: বিকাশ/নগদ/রকেটে TrxID ছাড়া জমা নেওয়া হয় না (ক্যাশে লাগে না)
    if (['বিকাশ', 'নগদ', 'রকেট'].includes(method) && !String(trxid || '').trim()) return res.status(400).json({ error: 'TrxID দিন' });
    if (!validEntryDate(entry_date)) return res.status(400).json({ error: 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে' });
    if (!(Number(amount) > 0)) return res.status(400).json({ error: 'সঠিক টাকার অংক দিন' });
    // v1.10: মাস/সাল বদলানো যায় (ভুল মাসে ঢোকা জমা ঠিক মাসে নেওয়া যায়) — না দিলে আগের মাসই থাকে
    if (month !== undefined && month !== null && month !== '' && !(parseInt(month, 10) >= 1 && parseInt(month, 10) <= 12)) return res.status(400).json({ error: 'মাস ঠিক নয়' });
    if (year !== undefined && year !== null && year !== '' && !(parseInt(year, 10) >= 2026)) return res.status(400).json({ error: 'সাল ঠিক নয়' });
    const cur = await q(`SELECT * FROM dues WHERE id=$1`, [req.params.id]);
    if (!cur.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    const newMonth = (month !== undefined && month !== null && month !== '') ? parseInt(month, 10) : cur.rows[0].month;
    const newYear = (year !== undefined && year !== null && year !== '') ? parseInt(year, 10) : cur.rows[0].year;
    const upd = await q(`UPDATE dues SET amount=$1, method=$2, trxid=$3, status=$4, entry_date=$5, month=$6, year=$7 WHERE id=$8 RETURNING *`,
      [Number(amount), method, String(trxid || '').trim(), status, entry_date, newMonth, newYear, req.params.id]);
    res.json({ ok: true, payment: upd.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/dues/:id', needDb, auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM dues WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------------- আইপিএস তহবিল (v1.10) ----------------
// আলাদা তহবিল: আইপিএসের জন্য যারা টাকা দিয়েছেন, তাদের নাম আলাদা থাকে।
// মোট আয়/ব্যয় বা গত মাসের হিসাবে এর টাকা যোগ হয় না — সম্পূর্ণ আলাদা।
app.get('/api/ips-fund', needDb, auth, async (req, res) => {
  const now = new Date();
  const m = parseInt(req.query.month, 10), y = parseInt(req.query.year, 10);
  const month = (m >= 1 && m <= 12) ? m : now.getMonth() + 1;
  const year = (y >= 2026) ? y : now.getFullYear();
  const rows = await q(`SELECT * FROM ips_fund WHERE month=$1 AND year=$2 ORDER BY entry_date DESC, id DESC`, [month, year]);
  const mt = await q(`SELECT COALESCE(SUM(amount),0) s FROM ips_fund WHERE month=$1 AND year=$2`, [month, year]);
  const at = await q(`SELECT COALESCE(SUM(amount),0) s FROM ips_fund`);
  res.json({ month, year, entries: rows.rows, month_total: Number(mt.rows[0].s), all_total: Number(at.rows[0].s) });
});
function validIpsBody(b) {
  const m = parseInt(b.month, 10), y = parseInt(b.year, 10);
  if (!(m >= 1 && m <= 12)) return 'মাস ঠিক নয়';
  if (!(y >= 2026)) return 'সাল ঠিক নয়';
  if (!String(b.person_name || '').trim()) return 'দাতার নাম দিন';
  if (!(Number(b.amount) > 0)) return 'সঠিক টাকার অংক দিন';
  if (!validEntryDate(b.entry_date)) return 'তারিখ ০৩.০৬.২০২৬ বা তার পরের হতে হবে';
  return null;
}
app.post('/api/admin/ips-fund', needDb, auth, adminOnly, async (req, res) => {
  try {
    const err = validIpsBody(req.body);
    if (err) return res.status(400).json({ error: err });
    const { person_name, amount, month, year, entry_date, note } = req.body;
    const ins = await q(`INSERT INTO ips_fund (person_name, amount, month, year, entry_date, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [String(person_name).trim(), Number(amount), parseInt(month, 10), parseInt(year, 10), entry_date, String(note || '').trim(), req.user.id]);
    res.json({ ok: true, entry: ins.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.put('/api/admin/ips-fund/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const err = validIpsBody(req.body);
    if (err) return res.status(400).json({ error: err });
    const { person_name, amount, month, year, entry_date, note } = req.body;
    const upd = await q(`UPDATE ips_fund SET person_name=$1, amount=$2, month=$3, year=$4, entry_date=$5, note=$6 WHERE id=$7 RETURNING *`,
      [String(person_name).trim(), Number(amount), parseInt(month, 10), parseInt(year, 10), entry_date, String(note || '').trim(), req.params.id]);
    if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    res.json({ ok: true, entry: upd.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/admin/ips-fund/:id', needDb, auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM ips_fund WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// মডারেটর বানানো / বাদ দেওয়া (v1.2, শুধু Super Admin)
// মডারেটর সব দেখতে পারেন, কিন্তু কিছুই বদলাতে পারেন না। কমিটি মানেই মডারেটর নয় —
// শুধু যাদের এডমিন এখানে মডারেটর বানাবেন, তারাই মডারেটর।
app.put('/api/admin/moderators/:id', needDb, auth, adminOnly, async (req, res) => {
  const { is_moderator } = req.body;
  const upd = await q(`UPDATE users SET is_moderator=$1 WHERE id=$2 RETURNING *`,
    [is_moderator === true || is_moderator === 'true', req.params.id]);
  if (!upd.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  res.json({ ok: true, user: publicMember(upd.rows[0], true) });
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

// ---------------- সদস্য পরিচালনা (v1.7, শুধু Super Admin) ----------------
// যেকোনো সদস্যের প্রোফাইল এডিট — নাম, ফোন, ক্যাটাগরি, পদ, role, মাসিক চাঁদা/অংক, ছবি।
// নাম বদলালে তার চাঁদা ও লেজারের নামও একই সাথে বদলে যায়, যাতে মোট ঠিক থাকে।
// role super_admin এখানে বদলানো যায় না — Super Admin শুধু একজনই (প্রথম রেজিস্টার করা)।
app.put('/api/admin/members/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const { name, phone, category, post, role, monthly_payer, monthly_amount, photo } = req.body;
    const target = await q(`SELECT * FROM users WHERE id=$1`, [req.params.id]);
    if (!target.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    const t = target.rows[0];
    const cleanName = String(name ?? t.name).trim();
    if (cleanName.length < 3) return res.status(400).json({ error: 'সঠিক নাম দিন' });
    const dup = await q(`SELECT id FROM users WHERE name=$1 AND id<>$2`, [cleanName, t.id]);
    if (dup.rows.length) return res.status(400).json({ error: 'এই নামে আরেকজন সদস্য আগেই আছেন। নাম এক করতে "নাম এক করা" ব্যবহার করুন।' });
    const cats = ['কার্যনির্বাহী কমিটি', 'সাধারণ সদস্য', 'উপদেষ্টা', 'অভিভাবক'];
    const cleanCat = cats.includes(category) ? category : t.category;
    if (role === 'super_admin') return res.status(400).json({ error: 'Super Admin এখানে বদলানো যাবে না' });
    const cleanRole = role === 'committee' ? 'committee' : 'member';
    const cleanPhone = phone === '' || phone == null ? null : String(phone).trim();
    if (cleanPhone && !isPhone(cleanPhone) && !isEmail(cleanPhone)) return res.status(400).json({ error: 'সঠিক ফোন নম্বর দিন' });
    if (photo && String(photo).length > 400000) return res.status(400).json({ error: 'ছবি অনেক বড়। ছোট ছবি দিন।' });
    const payer = monthly_payer === true || monthly_payer === 'true';
    const amt = payer ? (monthly_amount === null || monthly_amount === '' || monthly_amount === undefined ? null : Number(monthly_amount)) : null;
    let updated;
    await withTransaction(async (tq) => {
      const upd = await tq(`UPDATE users SET name=$1, phone=$2, category=$3, post=$4, role=$5, monthly_payer=$6, monthly_amount=$7, photo=$8 WHERE id=$9 RETURNING *`,
        [cleanName, cleanPhone, cleanCat, String(post ?? t.post).trim(), cleanRole, payer, amt, photo !== undefined ? photo : t.photo, t.id]);
      updated = upd.rows[0];
      if (cleanName !== t.name) {
        await tq(`UPDATE dues SET member_name=$1 WHERE member_name=$2`, [cleanName, t.name]);
        await tq(`UPDATE ledger SET person_name=$1 WHERE person_name=$2`, [cleanName, t.name]);
      }
    });
    res.json({ ok: true, user: publicMember(updated, true) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// সদস্য বাদ দেওয়া — টাকার হিসাব মুছে যায় না: চাঁদার সারিতে user_id খালি করে
// নাম রেখে দেওয়া হয় (এডমিনের তালিকায় ও ব্যাকআপে দেখাবে), লেজারের এন্ট্রিতে
// নাম যেমন আছে তেমনই থাকে (অন্যান্য দাতা হিসেবে দেখাবে), তাই মোট আয়-ব্যয় একই থাকে।
// লগইন থাকলে সেশন মুছে যায় — ভূতের অ্যাকাউন্ট থাকে না। Super Admin-কে বা নিজেকে
// বাদ দেওয়া যায় না (এডমিন ছাড়া অ্যাপ আটকে যেতো)।
app.delete('/api/admin/members/:id', needDb, auth, adminOnly, async (req, res) => {
  try {
    const target = await q(`SELECT * FROM users WHERE id=$1`, [req.params.id]);
    if (!target.rows.length) return res.status(404).json({ error: 'পাওয়া যায়নি' });
    const t = target.rows[0];
    if (t.role === 'super_admin') return res.status(403).json({ error: 'Super Admin-কে বাদ দেওয়া যাবে না' });
    if (t.id === req.user.id) return res.status(403).json({ error: 'নিজেকে বাদ দেওয়া যাবে না' });
    await withTransaction(async (tq) => {
      await tq(`UPDATE dues SET user_id=NULL WHERE user_id=$1`, [t.id]);
      await tq(`UPDATE dues SET created_by=NULL WHERE created_by=$1`, [t.id]);
      await tq(`UPDATE ledger SET created_by=NULL WHERE created_by=$1`, [t.id]);
      await tq(`UPDATE documents SET created_by=NULL WHERE created_by=$1`, [t.id]);
      await tq(`DELETE FROM sessions WHERE user_id=$1`, [t.id]);
      await tq(`DELETE FROM users WHERE id=$1`, [t.id]);
    });
    res.json({ ok: true, message: 'সদস্য বাদ দেওয়া হয়েছে। তার টাকার হিসাব থেকে গেছে।' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ডুপ্লিকেট নাম এক করা (মার্জ) — একই ব্যক্তির দুই সারি থাকলে এডমিন বাছাই করেন
// কোন সারি থাকবে (keep) আর কোনটা মিশবে (duplicate)। ডুপ্লিকেটের চাঁদা, লেজার,
// মডারেটর/মাসিক চাঁদার ফ্ল্যাগ ও লগইন — সব রাখা সারিতে চলে যায়, তারপর
// ডুপ্লিকেট সারি মোছে। Super Admin-এর অ্যাকাউন্ট এক করা যায় না।
app.post('/api/admin/members/merge', needDb, auth, adminOnly, async (req, res) => {
  try {
    const keepId = Number(req.body.keep_id), dupId = Number(req.body.duplicate_id);
    if (!keepId || !dupId || keepId === dupId) return res.status(400).json({ error: 'দুইজন আলাদা সদস্য বাছাই করুন' });
    const k = await q(`SELECT * FROM users WHERE id=$1`, [keepId]);
    const d = await q(`SELECT * FROM users WHERE id=$1`, [dupId]);
    if (!k.rows.length || !d.rows.length) return res.status(404).json({ error: 'সদস্য পাওয়া যায়নি' });
    const keep = k.rows[0], dup = d.rows[0];
    if (keep.role === 'super_admin' || dup.role === 'super_admin') {
      return res.status(403).json({ error: 'Super Admin-এর অ্যাকাউন্ট এক করা যাবে না' });
    }
    await withTransaction(async (tq) => { await mergeMemberRows(tq, keep, dup); });
    const after = await q(`SELECT * FROM users WHERE id=$1`, [keepId]);
    res.json({ ok: true, message: `${dup.name} — ${keep.name}-এর সাথে এক করা হয়েছে।`, user: publicMember(after.rows[0], true) });
  } catch (e) { res.status(500).json({ error: e.message }); }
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
if (require.main === module) {
  initDb();
  app.listen(PORT, () => {
    console.log(`আল-ফালাহ অ্যাপ চলছে: http://localhost:${PORT}`);
    if (!pool) console.log('সতর্কতা: DATABASE_URL নেই — হোম পেজ খুলবে, কিন্তু API 503 দেবে।');
  });
}
// পরীক্ষার জন্য (test-v13.js সরাসরি require করে): সার্ভার চালু না করে DB ও মাইগ্রেশন ব্যবহার করা যায়
module.exports = { app, initDb, migrateV13, migrateV16, migrateV17, isDbReady: () => dbReady, query: (text, params) => pool.query(text, params) };
