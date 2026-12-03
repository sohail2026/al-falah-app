// v1.11 test — Al-Falah app (শুধু সোর্স যাচাই, কোনো সার্ভার লাগে না)
// লগইন গেটের ফ্ল্যাশ ঠিক করা (২০২৬-১২-০৩): হোমের টাকার কার্ডগুলো
// HTML-এই প্রথম থেকে hidden থাকে, যাতে লগইন ছাড়া এক ঝলকও না দেখা যায়।
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; results.push(`  ✓ ${name}`); }
  else { fail++; results.push(`  ✗ ${name} ${extra}`); }
}

const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');

const gated = ['statsRow', 'lastMonthCard', 'recentIncomeCard', 'recentExpenseCard', 'payInfoCard'];
for (const id of gated) {
  // কার্ডের ট্যাগে hidden ক্লাস থাকতে হবে (id-এর আগে class-এ hidden)
  const re = new RegExp(`<div[^>]*class="[^"]*hidden[^"]*"[^>]*id="${id}"|<div[^>]*id="${id}"[^>]*class="[^"]*hidden[^"]*"`);
  check(`হোমের ${id} প্রথম থেকে hidden`, re.test(html));
}
check('লগইন প্রম্পট কার্ডও প্রথম থেকে hidden', /class="card hidden" id="loginPromptCard"/.test(html));
check('applyGate এখনো গেটের তালিকায় কার্ডগুলো টগল করে', js.includes("'statsRow', 'lastMonthCard', 'recentIncomeCard', 'recentExpenseCard', 'payInfoCard', 'payCard'"));
check('applyGate(true) লগইনে কার্ড খোলে', js.includes('applyGate(true)'));
check('লগইন ছাড়া loadMe applyGate(false) চালায়', js.includes('if (!token) { applyGate(false); return; }'));

console.log(results.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
