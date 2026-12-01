// Headless DOM smoke test: load index.html, run the real bundled app, and
// drive the exhibits to confirm honest=accept and the fixed corrupt fixture is rejected.
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, { url: 'https://localhost/' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
// The app reads global `crypto` (Node provides WebCrypto on globalThis).

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
  if (!cond) failures += 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (id) => document.getElementById(id)?.textContent ?? '';
const waitFor = async (id, sub, tries = 100) => {
  for (let i = 0; i < tries; i += 1) {
    if (text(id).includes(sub)) return true;
    await wait(20);
  }
  return false;
};

// Import the bundled app (built by domtest runner before this).
await import(new URL('./app_bundle.mjs', import.meta.url));
await wait(50);

// No theme control. This check used to be its own inverse — it required the
// legacy `.theme-toggle` button `main.ts` injected. That button was fully wired
// (its click flipped `data-theme` and wrote `localStorage.theme`) and was kept
// off the page by nothing but a `display:none!important` rule in index.html.
// The button and its handler are deleted; this is what keeps them deleted.
check(
  'no theme control rendered',
  !document.querySelector(
    '#theme-toggle,#themeToggle,.theme-toggle,.theme-toggle-btn,[data-theme-toggle],#cl-theme-toggle'
  )
);
check('page pins the dark theme', document.documentElement.getAttribute('data-theme') === 'dark');

// Exhibit 2: trace + constraints render on init.
check('AIR trace table populated', document.querySelectorAll('#air-trace-table tbody tr').length > 0);
document.getElementById('air-tamper').click();
await wait(20);
check('AIR tamper flags a violated constraint', text('air-constraints').includes('VIOLATED'));
check('AIR tamper marks status bad', document.getElementById('air-status').className.includes('status-bad'));

// Exhibit 2·5: the quotient panel — clean division for honest, blow-up for tamper.
check('quotient panel renders on init', document.getElementById('q-detail')?.textContent?.includes('C ÷ Z'));
check('quotient honest is clean', text('q-status').includes('divides C(x) cleanly'));
document.getElementById('q-tamper').click();
await wait(20);
check('quotient tamper: division not clean', text('q-status').includes('does NOT divide'));
check('quotient tamper: degree explodes verdict shown', document.getElementById('q-flow')?.textContent?.includes('HIGH DEGREE'));
document.getElementById('q-honest').click();
await wait(20);
check('quotient back to honest', text('q-status').includes('divides C(x) cleanly'));

// Exhibit 3: record final-code membership for both fixed fixtures.
check('FRI ran on init', await waitFor('fri-verdict', 'FINAL-CODE MEMBERSHIP'));
check('FRI honest fixture reaches final-code membership', text('fri-verdict').includes('✓ FINAL-CODE MEMBERSHIP'));
check('FRI defaults to the threaded trace source', text('fri-status').includes('Exhibit 02'));
check('FRI visualization rendered', document.querySelectorAll('#fri-viz svg circle').length > 0);
// Thread the SAME tampered trace through FRI (the headline improvement).
document.getElementById('fri-trace-tamper').checked = true;
document.getElementById('fri-trace-tamper').dispatchEvent(new dom.window.Event('change'));
check('FRI on tampered trace fails final-code membership', await waitFor('fri-verdict', 'FINAL-CODE MEMBERSHIP FAILED'));
check('FRI viz shows bad final dots', document.querySelectorAll('#fri-viz svg .viz-dot-bad').length > 0);
check('FRI tamper message names the same object', text('fri-status').includes('TAMPERED trace'));
// The abstract-polynomial path still works.
document.getElementById('fri-trace-tamper').checked = false;
document.getElementById('fri-src-abstract').checked = true;
document.getElementById('fri-src-abstract').dispatchEvent(new dom.window.Event('change'));
check('FRI abstract source reaches final-code membership', await waitFor('fri-verdict', '✓ FINAL-CODE MEMBERSHIP'));
document.getElementById('fri-tamper').checked = true;
document.getElementById('fri-tamper').dispatchEvent(new dom.window.Event('change'));
check('FRI abstract fixed high-degree fixture fails final-code membership', await waitFor('fri-verdict', 'FINAL-CODE MEMBERSHIP FAILED'));

// Exhibit 4: measured proof size + security calculator.
check('proof size measured', await waitFor('size-measured', 'UTF-8 JSON serialization'));
const bitsBefore = text('sec-bits');
const qEl = document.getElementById('sec-queries');
qEl.value = '70';
qEl.dispatchEvent(new dom.window.Event('input'));
await wait(20);
check('query-model calculator responds to queries', text('sec-bits') !== bitsBefore && Number(text('sec-bits')) > 0);
check('query-model calculator shows capacity miss odds', text('sec-cheat').includes('1 in'));
check('query-model calculator labels its worked example', text('sec-example').includes('Capacity-model example only'));
check('soundness ledger renders five classified rows', document.querySelectorAll('#sec-ledger-body tr').length === 5);
check('soundness ledger leaves complete bounds unclaimed', text('sec-ledger-body').split('NOT ESTABLISHED').length - 1 === 2);

// Exhibit 5: honest prove + verify => accepted.
document.getElementById('e2e-prove').click();
check('e2e proof generated', await waitFor('e2e-status', '32-byte-word estimate'));
check('e2e succinctness rendered', await waitFor('e2e-succinct', 'distinct trace points'));
check('e2e query inspector rendered', text('e2e-inspector').includes('Query #0'));
document.getElementById('e2e-verify').click();
check('e2e honest ACCEPTED', await waitFor('e2e-status', 'ACCEPTED'));
check('e2e accept verdict shown', text('e2e-checks').includes('ACCEPTED'));

// Changing a proof input retires every claim tied to the old settings.
const e2eN = document.getElementById('e2e-n');
e2eN.value = '8';
e2eN.dispatchEvent(new dom.window.Event('change'));
check('e2e input change retires proof status', text('e2e-status').includes('Inputs changed'));
check('e2e input change clears verifier verdict', text('e2e-checks') === '');
check('e2e input change clears query inspector', text('e2e-inspector') === '');
document.getElementById('e2e-verify').click();
check('e2e retired proof cannot be verified', text('e2e-status').includes('Generate a proof first'));

// A superseded asynchronous proof must not restore evidence for old controls.
e2eN.value = '16';
e2eN.dispatchEvent(new dom.window.Event('change'));
document.getElementById('e2e-prove').click();
e2eN.value = '8';
e2eN.dispatchEvent(new dom.window.Event('change'));
await wait(500);
check('e2e superseded proof cannot repaint retired evidence', text('e2e-status').includes('Inputs changed') && text('e2e-inspector') === '');
e2eN.value = '16';
e2eN.dispatchEvent(new dom.window.Event('change'));

// Exhibit 5: corrupt + verify => this fixture is rejected at final membership.
document.getElementById('e2e-corrupt').click();
check('e2e corrupt staged', await waitFor('e2e-status', 'TAMPERED'));
document.getElementById('e2e-verify').click();
check('e2e corrupt REJECTED', await waitFor('e2e-status', 'REJECTED'));
const checksText = text('e2e-checks');
check('rejection names final-code membership', checksText.includes('final-code membership') && checksText.includes('✗'));
check('verifier did NOT recompute trace', text('e2e-status').includes('without the verifier re-running Fibonacci'));

// Exhibit 5·ZK step 1: one masked opening changes on each click; secret stable.
check('ZK one-opening rendered on init', document.querySelectorAll('#zk-one-viz .zk-one-row').length > 0);
const zkOneBefore = document.querySelector('#zk-one-viz .zk-one-latest .zk-one-num')?.textContent ?? '';
document.getElementById('zk-one').click();
await wait(20);
const zkOneAfter = document.querySelector('#zk-one-viz .zk-one-latest .zk-one-num')?.textContent ?? '';
check('ZK one-opening value changes on click', zkOneBefore !== '' && zkOneAfter !== '' && zkOneBefore !== zkOneAfter);
check('ZK one-opening secret marked unchanged', text('zk-one-viz').includes('unchanged'));

// Exhibit 5·ZK step 2: masking experiment histogram + stats.
check('ZK histogram rendered', await waitFor('zk-viz', '') || document.querySelectorAll('#zk-viz .zk-bar').length > 0);
check('ZK histogram has bars', document.querySelectorAll('#zk-viz .zk-bar-real').length > 0);
check('ZK note reports the observed count', await waitFor('zk-note', 'masked openings matched f(x) exactly'));

// Zero-knowledge mode: masked proof still verifies, and re-running changes the root.
document.getElementById('e2e-zk').checked = true;
document.getElementById('e2e-prove').click();
check('ZK-mode proof generated', await waitFor('e2e-status', 'trace masked'));
document.getElementById('e2e-verify').click();
check('ZK-mode proof ACCEPTED', await waitFor('e2e-status', 'ACCEPTED'));

console.log(`\n${failures === 0 ? 'ALL DOM CHECKS PASSED' : failures + ' DOM CHECK(S) FAILED'}`);
process.exit(failures ? 1 : 0);
