// Crypto correctness self-test. Bundled by esbuild and run under Node.
// Asserts: honest proofs verify; fixed tampered fixtures are rejected by the
// implemented proof checks, not by recomputing the trace.
import { proofJsonSizeBytes, proofStats, proofWordEstimateBytes, prove, verify, airAnalysis, quotientAnalysis, friDemo, friFromTrace, zkOpeningExperiment, maskedOpeningSample } from '../src/stark';
import { P, GENERATOR, rootOfUnity, pow, mul } from '../src/field';
import { buildMerkle, openMerkle, verifyOpening } from '../src/merkle';
import { buildFriSoundnessLedger, cappedUnionBound, errorBits, fieldChallengeBits } from '../src/soundness';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
  if (!cond) failures += 1;
}

function close(actual: number, expected: number, tolerance = 1e-10): boolean {
  return Math.abs(actual - expected) <= tolerance;
}

function throws(name: string, fn: () => unknown): void {
  let threw = false;
  try { fn(); } catch { threw = true; }
  check(name, threw);
}

async function main() {
  // Field sanity.
  check('prime is 3*2^30+1', P === 3221225473n);
  check('5 is generator order check (5^(p-1)=1)', pow(GENERATOR, P - 1n) === 1n);
  for (const N of [8, 16]) {
    const w = rootOfUnity(N);
    check(`w^N=1 for N=${N}`, pow(w, BigInt(N)) === 1n);
    check(`w is primitive (w^(N/2)!=1) N=${N}`, pow(w, BigInt(N / 2)) !== 1n);
    const v = rootOfUnity(N * 8);
    check(`v^blowup = w for N=${N}`, pow(v, 8n) === w);
  }

  // Exact query-model arithmetic stays separate from claims that need actual
  // distance, every fold error and the surrounding protocol terms.
  {
    const ledger = buildFriSoundnessLedger(1 / 8, 8, 4);
    check('soundness: capacity arithmetic is exactly 24 query bits', ledger.capacityModel.queryBits === 24);
    check('soundness: capacity row is explicitly heuristic', ledger.capacityModel.classification === 'heuristic');
    check('soundness: unique-radius query-only reference is 6.6406 bits', close(ledger.uniqueRadiusQueryOnly.bits, 6.640599988461501));
    check('soundness: Johnson query-only value is a strict 12-bit limit', close(ledger.johnsonLimitQueryOnly.bits, 12));
    check('soundness: FRI IOP bound is not invented from missing evidence', ledger.friIop.status === 'not-established' && ledger.friIop.error === null);
    check('soundness: end-to-end bound is not invented from missing evidence', ledger.endToEnd.status === 'not-established' && ledger.endToEnd.error === null);
    check('soundness: missing FRI ledger names delta', ledger.friIop.missing.includes('initial-word distance delta'));
    check('soundness: missing FRI ledger names every fold term', ledger.friIop.missing.includes('all 4 fold MCA error terms'));

    const johnson = 1 - Math.sqrt(1 / 8);
    const outsideMcaDomain = buildFriSoundnessLedger(1 / 8, 8, 2, {
      distance: 0.7,
      theta: johnson,
      foldMcaErrors: [0.01, 0.01],
    });
    check('soundness: Johnson boundary is rejected by the strict MCA guard', !outsideMcaDomain.citedMcaDomain.supported);
    check('soundness: Theorem 5.2 query term still exists at the Johnson boundary', outsideMcaDomain.theoremQuery.status === 'established');
    check('soundness: nontrivial cited MCA instantiation stops at the Johnson boundary', outsideMcaDomain.friIop.status === 'not-established');

    const partialFolds = buildFriSoundnessLedger(1 / 8, 8, 2, {
      distance: 0.5,
      theta: 0.4,
      foldMcaErrors: [0.01],
    });
    check('soundness: one of two fold errors is incomplete, not zero', partialFolds.friIop.status === 'not-established');

    const complete = buildFriSoundnessLedger(1 / 8, 8, 2, {
      distance: 0.5,
      theta: 0.4,
      foldMcaErrors: [0.01, 0.02],
      algebraicCompositionError: 0.03,
      merkleHashError: 0.04,
      fiatShamirBcsError: 0.05,
    });
    const expectedQuery = Math.pow(1 - Math.min(0.4, 0.5), 8);
    check('soundness: ePrint 2025/1993 conditional query formula uses min(theta, delta)', close(complete.theoremQuery.error!, expectedQuery));
    check('soundness: complete FRI terms use their capped union bound', close(complete.friIop.error!, expectedQuery + 0.01 + 0.02));
    check('soundness: complete surrounding terms produce an explicit aggregate', close(complete.endToEnd.error!, expectedQuery + 0.01 + 0.02 + 0.03 + 0.04 + 0.05));
    check('soundness: union bounds cap at one', cappedUnionBound([0.7, 0.6]) === 1);
    check('soundness: an error of one is zero bits, never negative', errorBits(1) === 0);
    check('soundness: field range is context computed from the actual modulus', close(fieldChallengeBits(P), Math.log2(Number(P))));

    throws('soundness: rate zero rejected', () => buildFriSoundnessLedger(0, 8, 4));
    throws('soundness: rate one rejected', () => buildFriSoundnessLedger(1, 8, 4));
    throws('soundness: a rate above the ePrint 2025/1993 Construction 4.4 domain is rejected', () => buildFriSoundnessLedger(0.75, 8, 4));
    throws('soundness: fractional query count rejected', () => buildFriSoundnessLedger(1 / 8, 1.5, 4));
    throws('soundness: negative fold count rejected', () => buildFriSoundnessLedger(1 / 8, 8, -1));
    throws('soundness: distance above one rejected', () => buildFriSoundnessLedger(1 / 8, 8, 4, { distance: 1.1 }));
    throws('soundness: theta below zero rejected', () => buildFriSoundnessLedger(1 / 8, 8, 4, { theta: -0.1 }));
    throws('soundness: excess fold terms rejected', () => buildFriSoundnessLedger(1 / 8, 8, 1, { foldMcaErrors: [0.1, 0.1] }));
    throws('soundness: invalid union term rejected', () => cappedUnionBound([0.1, 1.1]));
    throws('soundness: invalid field modulus rejected', () => fieldChallengeBits(1n));
  }

  for (const N of [8, 16]) {
    // Honest proof must verify.
    const { proof, diag } = await prove(N);
    const json = JSON.stringify(proof);
    const bytes = Buffer.byteLength(json, 'utf8');
    check(`proof JSON has a multibyte label N=${N}`, bytes > json.length);
    check(`proof JSON checks exact UTF-8 bytes N=${N}`, proofJsonSizeBytes(proof) === bytes && proofStats(proof).proofJsonBytes === bytes);
    const { params: _params, ...material } = proof;
    const countLeaves = (value: unknown): number =>
      value !== null && typeof value === 'object'
        ? Object.values(value).reduce((sum, child) => sum + countLeaves(child), 0)
        : 1;
    check(`proof estimate counts 32-byte words N=${N}`, proofWordEstimateBytes(proof) === 32 * countLeaves(material));
    check(`honest trace valid N=${N}`, diag.traceValid);
    check(`honest deg(CP) < N N=${N}`, diag.compositionDegree < N, `deg=${diag.compositionDegree}`);
    const res = await verify(proof);
    check(`honest proof ACCEPTED N=${N}`, res.accepted, res.checks.filter((c) => !c.ok).map((c) => c.name).join(', '));
    check(`non-ZK final code has eight evaluations N=${N}`, proof.finalLayer.length === 8);

    // Tampered proof must be rejected.
    const t = await prove(N, { tamper: true });
    check(`tampered trace invalid N=${N}`, !t.diag.traceValid);
    check(`tampered deg(CP) high N=${N}`, t.diag.compositionDegree >= N, `deg=${t.diag.compositionDegree}`);
    const tres = await verify(t.proof);
    check(`tampered proof REJECTED N=${N}`, !tres.accepted);
    // Record the exact observed failure for this generated fixture.
    const finalMembership = tres.checks.find((c) => c.name.includes('final-code membership'));
    check(`tampered fixture fails final-code membership N=${N}`, !!finalMembership && !finalMembership.ok, finalMembership?.detail);

    // A flipped commitment leaf must break Merkle verification.
    const bad = JSON.parse(JSON.stringify(proof)) as typeof proof;
    bad.queries[0].fx.value = (BigInt(bad.queries[0].fx.value) + 1n).toString();
    const bres = await verify(bad);
    check(`flipped trace leaf REJECTED N=${N}`, !bres.accepted);
  }

  // airAnalysis: honest trace has all-zero transition residuals; tampered does not.
  const airOk = airAnalysis(16);
  check('airAnalysis honest residuals all zero', airOk.transitions.every((t) => t.value === 0n));
  check('airAnalysis honest boundary ok', airOk.boundaryOk);
  const airBad = airAnalysis(16, 8);
  check('airAnalysis tamper produces nonzero residual', airBad.transitions.some((t) => t.value !== 0n));

  // friDemo: record the actual final-code result of both fixed fixtures.
  const friLow = await friDemo(8);
  check('friDemo honest fixture reaches final-code membership', friLow.finalConstant && friLow.finalCodewordMember);
  check('friDemo final code has eight evaluations', friLow.finalValues.length === 8);
  const friHigh = await friDemo(8, { tamper: true });
  check('friDemo fixed high-degree fixture fails final-code membership', !friHigh.finalConstant && !friHigh.finalCodewordMember);

  // --- Quotient panel: the missing middle step is real division, not faked. ---
  for (const N of [8, 16]) {
    const qh = quotientAnalysis(N);
    check(`quotient honest: Z divides C cleanly N=${N}`, qh.cleanDivision && qh.remainderDegree === -1);
    check(`quotient honest: deg Q within bound N=${N}`, qh.quotientDegree <= qh.cleanQuotientBound, `degQ=${qh.quotientDegree} bound=${qh.cleanQuotientBound}`);
    const qt = quotientAnalysis(N, Math.floor(N / 2));
    check(`quotient tamper: division NOT clean (nonzero remainder) N=${N}`, !qt.cleanDivision && qt.remainderDegree >= 0);
    check(`quotient tamper: deg Q explodes past the honest bound N=${N}`, qt.quotientDegree > qt.cleanQuotientBound, `degQ=${qt.quotientDegree} bound=${qt.cleanQuotientBound}`);
  }

  // --- Threaded FRI: the SAME tampered trace fails to collapse under real FRI. ---
  for (const N of [8, 16]) {
    const fh = await friFromTrace(N);
    check(`friFromTrace honest collapses to constant N=${N}`, fh.finalConstant && !fh.tampered);
    const ft = await friFromTrace(N, Math.floor(N / 2));
    check(`friFromTrace tampered trace does NOT collapse N=${N}`, !ft.finalConstant && ft.tampered);
  }

  // --- One masked opening: secret fixed, received value varies with fresh r. ---
  const m1 = maskedOpeningSample(16, 5);
  const m2 = maskedOpeningSample(16, 5);
  check('masked opening: secret f(x) is stable across draws', m1.secret === m2.secret);
  check('masked opening: received value differs across draws', m1.masked !== m2.masked);
  check('masked opening: masked value is not the secret', m1.masked !== m1.secret && m2.masked !== m2.secret);

  // --- Degree adjustment is active: honest deg(CP) is lifted to N-1 (not N-2). ---
  const adj = await prove(16);
  check('degree adjustment lifts honest deg(CP) to N-1', adj.diag.compositionDegree === 15, `deg=${adj.diag.compositionDegree}`);
  check('proof carries 3 degree-adjustment challenges', adj.proof.compBetas.length === 3);

  // --- Zero-knowledge mode: completeness + soundness preserved under masking. ---
  const nextPow2 = (x) => { let p = 1; while (p < x) p <<= 1; return p; };
  for (const N of [8, 16]) {
    const z = await prove(N, { zk: true });
    const expectedLde = nextPow2(N + 3 * 8) * 8;
    check(`zk params: domain enlarged for masking N=${N}`, z.proof.params.zk && z.proof.params.ldeSize === expectedLde, `lde=${z.proof.params.ldeSize}`);
    const zres = await verify(z.proof);
    check(`zk honest proof ACCEPTED N=${N}`, zres.accepted, zres.checks.filter((c) => !c.ok).map((c) => c.name).join(', '));
    check(`ZK final code has eight evaluations N=${N}`, z.proof.finalLayer.length === 8);
    const zt = await prove(N, { zk: true, tamper: true });
    const ztres = await verify(zt.proof);
    check(`zk tampered proof REJECTED N=${N}`, !ztres.accepted);
  }

  // --- Zero-knowledge masking actually hides the witness. ---
  // Two independent masked proofs of the SAME statement must have different
  // trace commitments (fresh randomness ⇒ different transcripts).
  const z1 = await prove(16, { zk: true });
  const z2 = await prove(16, { zk: true });
  check('zk: fresh randomness ⇒ different trace roots', z1.proof.traceRoot !== z2.proof.traceRoot);

  // --- Empirical ZK: masked openings are uniform and independent of the witness. ---
  const exp = zkOpeningExperiment(16, 5, 4000, 16);
  check('zk: masked openings essentially all distinct', exp.distinctOpenings >= exp.trials - 2, `${exp.distinctOpenings}/${exp.trials}`);
  check('zk: exact matches agree with the number of distinct draws', exp.leakedCount >= 0 && exp.leakedCount <= exp.trials - exp.distinctOpenings + 1);
  check('zk: every histogram bucket populated (no clustering)', exp.realHistogram.every((c) => c > 0));
  check('zk: real distribution ≈ witness-free simulator', exp.maxBucketGap < 0.05, `maxGap=${exp.maxBucketGap.toFixed(4)}`);
  check('zk: two positions are uncorrelated (independent)', exp.pairwiseCorrelation !== null && exp.pairwiseCorrelation < 0.1, `|corr|=${exp.pairwiseCorrelation?.toFixed(4)}`);

  // --- Merkle openings must bind a POSITION IN A VECTOR OF KNOWN LENGTH. ---
  // A k-hash path only consumes the low k bits of the index, so without an
  // explicit domain-size argument a prover could commit a tiny tree and answer
  // every position of a much larger claimed domain out of it (index 4, 12, 100
  // … all re-derive the same root). These assert that hole stays closed.
  {
    const small = [11n, 22n, 33n, 44n, 55n, 66n, 77n, 88n];
    const t8 = await buildMerkle(small);
    const op4 = openMerkle(t8, 4);
    check('merkle: genuine opening verifies against its true domain size', await verifyOpening(op4, t8.rootHex, 8));
    check(
      'merkle: index 12 forged from the index-4 path is REJECTED (12 ≡ 4 mod 8)',
      !(await verifyOpening({ ...op4, index: 12 }, t8.rootHex, 8)),
    );
    check(
      'merkle: a 3-hash path cannot answer a 128-leaf domain',
      !(await verifyOpening({ ...op4, index: 100 }, t8.rootHex, 128)),
    );
    check('merkle: truncated path is REJECTED', !(await verifyOpening({ ...op4, path: op4.path.slice(0, 2) }, t8.rootHex, 8)));
    check(
      'merkle: non-canonical field encoding (v + P) is REJECTED',
      !(await verifyOpening({ ...op4, value: (BigInt(op4.value) + P).toString() }, t8.rootHex, 8)),
    );
  }

  // --- Adversarial: mutate every field of an HONEST proof; each must reject. ---
  const honest = (await prove(16)).proof;
  const baseline = await verify(honest);
  check('adversarial baseline accepts', baseline.accepted);

  const clone = () => JSON.parse(JSON.stringify(honest));
  const rejects = async (label, mutate) => {
    const p = clone();
    mutate(p);
    const res = await verify(p);
    check(`mutation rejected: ${label}`, !res.accepted);
  };
  await rejects('flip alpha challenge', (p) => { p.alphas[0] = (BigInt(p.alphas[0]) + 1n).toString(); });
  await rejects('flip degree-adjust beta', (p) => { p.compBetas[0] = (BigInt(p.compBetas[0]) + 1n).toString(); });
  await rejects('flip a FRI layer root', (p) => { p.friRoots[0] = p.friRoots[0].slice(0, -1) + (p.friRoots[0].endsWith('0') ? '1' : '0'); });
  await rejects('flip final-layer constant', (p) => { p.finalLayer[0] = (BigInt(p.finalLayer[0]) + 1n).toString(); });
  await rejects('flip a query index', (p) => { p.queries[0].index = (p.queries[0].index + 1) % p.params.ldeSize; });
  await rejects('flip a FRI layer opened value', (p) => { p.queries[0].layers[0].valA = (BigInt(p.queries[0].layers[0].valA) + 1n).toString(); });
  await rejects('flip a trace opening f(wx)', (p) => { p.queries[0].fwx.value = (BigInt(p.queries[0].fwx.value) + 1n).toString(); });
  await rejects('swap a Merkle path hash', (p) => { const pa = p.queries[0].fx.path; pa[0] = pa[0].slice(0, -1) + (pa[0].endsWith('0') ? '1' : '0'); });
  const fakeFinal = clone();
  fakeFinal.finalLayer = fakeFinal.finalLayer.map(() => '12345');
  const fakeFinalResult = await verify(fakeFinal);
  check('final membership alone cannot accept a proof', !fakeFinalResult.accepted);
  check(
    'fake constant passes only final-code membership and fails another check',
    !!fakeFinalResult.checks.find((c) => c.name.includes('final-code membership'))?.ok && fakeFinalResult.checks.some((c) => !c.ok),
  );

  // --- Structural forgeries: a proof must carry exactly what the protocol
  // demands, or the per-query checks could pass vacuously. ---
  await rejects('strip all queries from the proof', (p) => { p.queries = []; });
  await rejects('drop one query', (p) => { p.queries.pop(); });
  await rejects('truncate the final layer to one value', (p) => { p.finalLayer = p.finalLayer.slice(0, 1); });
  await rejects('claim zero FRI folds', (p) => { p.params.numFolds = 0; p.friRoots = []; p.betas = []; });
  await rejects('claim a smaller LDE than the blowup requires', (p) => { p.params.ldeSize = p.params.ldeSize / 2; });
  await rejects('change the protocol label', (p) => { p.label += ' forged'; });
  await rejects('change the declared field prime', (p) => { p.params.prime = (BigInt(p.params.prime) + 2n).toString(); });
  await rejects('change the declared field generator', (p) => { p.params.generator = (BigInt(p.params.generator) + 1n).toString(); });
  await rejects('change the LDE coset offset', (p) => { p.params.offset = (BigInt(p.params.offset) + 1n).toString(); });
  await rejects('use a malformed scalar encoding', (p) => { p.alphas[0] = 'not-a-field-element'; });
  const stripped = clone();
  stripped.queries = [];
  const sres = await verify(stripped);
  check(
    'vacuous-pass hole closed: empty query list fails the shape check',
    !sres.accepted && sres.checks.some((c) => c.name.includes('shape') && !c.ok),
    sres.checks.find((c) => !c.ok)?.detail ?? '',
  );

  // Boundary tamper (row 0) is another fixed fixture: B0 = (f-1)/(x-1) stops
  // being a polynomial and this generated proof fails final-code membership.
  const bnd = await prove(16, { tamper: true, tamperRow: 0 });
  const bndRes = await verify(bnd.proof);
  check('boundary tamper (row 0) REJECTED', !bndRes.accepted);
  check('boundary tamper fixture fails final-code membership', !bndRes.checks.find((c) => c.name.includes('final-code membership'))?.ok);

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  if (failures) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
