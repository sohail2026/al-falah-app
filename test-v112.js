// v1.12 test — Al-Falah app (শুধু সোর্স যাচাই, কোনো সার্ভার লাগে না)
// গত মাসের হিসাবের কার্ড (২০২৬-১২-০৩): v1.10-এ /api/last-month-এ লগইন
// লাগার পর, একই সেশনে লগইন করলে কার্ডটি "—" হয়েই থাকত — কারণ
// setSession() আর loadMe()-এর লগইন শাখা loadLastMonth() ডাকত না।
// এখন দুই জায়গাতেই ডাকা হয়।
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; results.push(`  ✓ ${name}`); }
  else { fail++; results.push(`  ✗ ${name} ${extra}`); }
}

const js = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');

const setSession = js.slice(js.indexOf('function setSession'), js.indexOf('async function logout'));
check('লগইনের পর (setSession) গত মাসের হিসাব লোড হয়', setSession.includes('loadLastMonth()'));
check('লগইনের পর কার্ড দেখানো + হিসাব লোডের ক্রম ঠিক আছে', setSession.indexOf('applyGate(true)') < setSession.indexOf('loadLastMonth()'));

const loadMe = js.slice(js.indexOf('async function loadMe()'), js.indexOf('// ---------- লগইন গেট'));
check('লোডে লগইন থাকলে (loadMe) গত মাসের হিসাব লোড হয়', loadMe.includes('loadLastMonth()'));
check('loadLastMonth এখনো লগইন ছাড়া কিছু করে না', /async function loadLastMonth\(\) \{\s*if \(!token\) return;/.test(js));
check('গত মাসের হিসাবের কার্ড এখনো প্রথম থেকে hidden', fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8').includes('class="card hidden" id="lastMonthCard"'));

console.log(results.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
