import type { StudentGame, StudentOutcome } from 'crypto-lab-hidden-bit/experiments';
import { afterEach, describe, expect, it, vi } from 'vitest';

import fixtureText from '../../python/fixtures/broken-trace.json?raw';
import { interpolate, polyEval } from '../field';
import { openMerkle, sha256Hex } from '../merkle';
import { prove, verify } from '../stark';
import {
  ANNOUNCED_QUERIES,
  BUDGETS,
  FINAL_SIZE,
  FOLDS,
  INFO_LIMIT,
  LAYER_SIZES,
  LDE_POINTS,
  LDE_SIZE,
  MAX_QUERIES,
  TRACE_LENGTH,
  VALID_TRACE,
  checkPosition,
  commitLayer,
  commitTrace,
  createBrokenTraceChallenge,
  drawPositions,
  evaluateBrokenTrace,
  explainBrokenTrace,
  foldLayer,
  labProof,
  labSentence,
  readFinalLayer,
  type BrokenTraceEvaluation,
  type LayerCommitment,
  type TraceCommitment,
} from './broken-trace';

/** Values computed by an independent Python script (hashlib only), outside this repository. */
interface Run { layer_roots: string[]; betas: number[]; final: number[]; lab_positions: number[]; lab_verdict: string; lab_failed?: string }
const fixture = JSON.parse(fixtureText) as {
  sha256_abc: string; prime: number; generator: number; offset: number; trace_length: number; blowup: number;
  lde_size: number; folds: number; final_size: number; x: number[];
  valid: Run & { trace: number[]; trace_root: string };
  broken: Run & { trace: number[]; lde: number[]; trace_root: string; alphas: number[]; comp_betas: number[]; composition: number[]; trace_path_at_0: string[] };
  layer0_cheat: Run & { chosen: number[]; layer0: number[]; agreeing_positions: number[] };
  final_repeat: { k: number; final: number[]; passing_positions: number[]; lab_positions: number[]; lab_verdict: string; lab_failed: string };
};

const BROKEN = fixture.broken.trace.map(BigInt);
const big = (values: readonly number[]): bigint[] => values.map(BigInt);
const LAB_CHECK = {
  final: 'FRI final-code membership (8 evaluations, degree < 1)',
  composition: 'Composition consistency',
  folds: 'FRI fold relations',
} as const;

/** The values on all 64 points of the polynomial of lowest degree through the chosen positions. */
function lowDegreeThrough(chosen: readonly number[], composition: readonly bigint[]): bigint[] {
  const unique = [...new Set(chosen)];
  const poly = interpolate(unique.map((j) => LDE_POINTS[j]), unique.map((j) => composition[j]));
  return LDE_POINTS.map((x) => polyEval(poly, x));
}

/** Commit layer 0 and fold it honestly, as the starter does. */
async function commitFri(layer0: readonly bigint[]): Promise<{ layers: LayerCommitment[]; final: bigint[] }> {
  const layers: LayerCommitment[] = [];
  let word = [...layer0];
  for (let round = 0; round < FOLDS; round += 1) {
    layers.push(await commitLayer(layers, word));
    word = foldLayer(word, layers[round].beta, round);
  }
  return { layers, final: word };
}

interface Info { positions?: number[]; prime: number }
interface Plan {
  readonly queries?: number;
  readonly trace?: readonly bigint[];
  readonly layer0?: (composition: bigint[], info: Info) => bigint[];
  readonly final?: (folded: bigint[]) => bigint[];
}

/** A prover written against the oracle, as a student's program is. */
async function play(game: StudentGame<bigint[]>, plan: Plan = {}): Promise<StudentOutcome> {
  const info = await game.oracles.info(null) as unknown as Info;
  if (plan.queries !== undefined) await game.oracles.choose_queries(plan.queries);
  const committed = await game.oracles.commit_trace((plan.trace ?? BROKEN).map(Number)) as unknown as { composition: number[] };
  const composition = big(committed.composition);
  let word = plan.layer0 ? plan.layer0(composition, info) : composition;
  for (let round = 0; round < FOLDS; round += 1) {
    const beta = await game.oracles.commit_layer(word.map(Number)) as number;
    word = foldLayer(word, BigInt(beta), round);
  }
  const final = plan.final ? plan.final(word) : word;
  return game.finish(game.parseResult(final.map(Number)));
}

const announcedCheat: Plan = { layer0: (composition, info) => lowDegreeThrough(info.positions!, composition) };
const elsewhereCheat: Plan = { layer0: (composition) => lowDegreeThrough([0, 1, 2, 3, 4, 5, 6, 7], composition) };

async function brokenTranscript(): Promise<{ trace: TraceCommitment; honest: { layers: LayerCommitment[]; final: bigint[] }; cheat: { layers: LayerCommitment[]; final: bigint[] } }> {
  const trace = await commitTrace(BROKEN);
  const honest = await commitFri(trace.composition);
  const cheat = await commitFri(lowDegreeThrough(fixture.layer0_cheat.chosen, trace.composition));
  return { trace, honest, cheat };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('Broken trace Challenge', () => {
  it('pins the sizes, the budgets, the free info calls and what each exercise discloses', async () => {
    expect([TRACE_LENGTH, LDE_SIZE, FOLDS, FINAL_SIZE]).toEqual([8, 64, 3, 8]);
    expect(LAYER_SIZES).toEqual([64, 32, 16]);
    expect([ANNOUNCED_QUERIES, MAX_QUERIES, INFO_LIMIT]).toEqual([8, 8, 8]);
    expect(BUDGETS).toEqual({ 'announced-queries': 4, 'fresh-queries': 5 });
    expect(LDE_POINTS.map(Number)).toEqual(fixture.x);
    expect(VALID_TRACE.map(Number)).toEqual([1, 1, 2, 3, 5, 8, 13, 21]);

    const common = { prime: 3221225473, generator: 5, offset: 5, trace_length: 8, blowup: 8, lde_size: 64, folds: 3, final_size: 8 };
    const positions = [5, 5, 9, 63, 0, 12, 40, 33];
    const announced = await createBrokenTraceChallenge('announced-queries', { positions });
    expect(await announced.oracles.info(null)).toEqual({ ...common, queries: 8, positions });
    expect(Object.keys(announced.oracles).sort()).toEqual(['commit_layer', 'commit_trace', 'info']);
    const fresh = await createBrokenTraceChallenge('fresh-queries');
    expect(await fresh.oracles.info([])).toEqual({ ...common, max_queries: 8 });
    expect(Object.keys(fresh.oracles).sort()).toEqual(['choose_queries', 'commit_layer', 'commit_trace', 'info']);
  });

  it('reproduces the values computed outside this repository and the lab’s own prover', async () => {
    expect(await sha256Hex('abc')).toBe(fixture.sha256_abc);
    const { trace, honest, cheat } = await brokenTranscript();
    expect(trace.lde.map(Number)).toEqual(fixture.broken.lde);
    expect(trace.tree.rootHex).toBe(fixture.broken.trace_root);
    expect(trace.alphas.map(Number)).toEqual(fixture.broken.alphas);
    expect(trace.compBetas.map(Number)).toEqual(fixture.broken.comp_betas);
    expect(trace.composition.map(Number)).toEqual(fixture.broken.composition);
    expect(honest.layers.map((layer) => layer.tree.rootHex)).toEqual(fixture.broken.layer_roots);
    expect(honest.layers.map((layer) => Number(layer.beta))).toEqual(fixture.broken.betas);
    expect(honest.final.map(Number)).toEqual(fixture.broken.final);

    // The lab's prover makes the same proof for the same broken trace, and its verifier rejects it.
    const { proof } = await prove(8, { tamper: true, tamperRow: 5 });
    expect(await labProof(trace, honest.layers, honest.final)).toEqual(proof);
    expect(proof.queries.map((query) => query.index)).toEqual(fixture.broken.lab_positions);
    expect(openMerkle(trace.tree, 0).path).toEqual(fixture.broken.trace_path_at_0);
    const rejected = await verify(proof);
    expect(rejected.checks.find((check) => !check.ok)?.name).toBe(LAB_CHECK.final);

    const valid = await commitTrace(VALID_TRACE);
    const validFri = await commitFri(valid.composition);
    expect(valid.tree.rootHex).toBe(fixture.valid.trace_root);
    expect(validFri.final.map(Number)).toEqual(fixture.valid.final);
    const validProof = await labProof(valid, validFri.layers, validFri.final);
    expect(validProof).toEqual((await prove(8)).proof);
    expect(validProof.queries.map((query) => query.index)).toEqual(fixture.valid.lab_positions);
    expect((await verify(validProof)).accepted).toBe(true);

    expect(cheat.layers.map((layer) => layer.tree.rootHex)).toEqual(fixture.layer0_cheat.layer_roots);
    expect(cheat.layers[0].values.map(Number)).toEqual(fixture.layer0_cheat.layer0);
    expect(cheat.final.map(Number)).toEqual(fixture.layer0_cheat.final);
    const cheatResult = await evaluateBrokenTrace(trace, cheat.layers, cheat.final, [10]);
    expect(cheatResult.won).toBe(true);
    expect(cheatResult.lab.checks.find((check) => !check.ok)?.name).toBe(LAB_CHECK[fixture.layer0_cheat.lab_failed as 'composition']);
    // Layer 0 and the last fold both miss: the lab's verifier names the composition check first, as the kit does.
    const bumped = big(Array(8).fill((fixture.layer0_cheat.final[0] + 1) % fixture.prime));
    expect((await evaluateBrokenTrace(trace, cheat.layers, bumped, [10])).lab.checks.find((check) => !check.ok)?.name).toBe(LAB_CHECK.composition);
    const repeat = await evaluateBrokenTrace(trace, honest.layers, big(fixture.final_repeat.final), [11]);
    expect(repeat.won).toBe(true);
    expect(repeat.lab.checks.find((check) => !check.ok)?.name).toBe(LAB_CHECK[fixture.final_repeat.lab_failed as 'folds']);
  });

  it('is won by interpolating through the announced positions, and never through other positions', async () => {
    for (let game = 0; game < 3; game += 1) {
      expect(await play(await createBrokenTraceChallenge('announced-queries'), announcedCheat))
        .toMatchObject({ won: true, title: 'The verifier accepted a broken trace' });
      expect(await play(await createBrokenTraceChallenge('announced-queries'), elsewhereCheat))
        .toMatchObject({ won: false, title: 'Layer 0 does not match your trace' });
      expect(await play(await createBrokenTraceChallenge('announced-queries')))
        .toMatchObject({ won: false, title: 'The final values differ' });
    }
    // The same program in the second exercise, with one position checked after the answer.
    const inside = await play(await createBrokenTraceChallenge('fresh-queries', { positions: [6] }), { ...elsewhereCheat, queries: 1 });
    const outside = await play(await createBrokenTraceChallenge('fresh-queries', { positions: [8] }), { ...elsewhereCheat, queries: 1 });
    expect([inside.won, outside.won]).toEqual([true, false]);
  });

  it('announces new positions in every game, and draws the later positions only after the answer', async () => {
    const announced = async (): Promise<number[]> =>
      (await (await createBrokenTraceChallenge('announced-queries')).oracles.info(null) as unknown as Info).positions!;
    const [first, second] = [await announced(), await announced()];
    expect(first).toHaveLength(8);
    expect(first).not.toEqual(second);
    expect(first.every((position) => Number.isInteger(position) && position >= 0 && position < 64)).toBe(true);

    const draws = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const game = await createBrokenTraceChallenge('fresh-queries');
    const records: unknown[] = [];
    const outcome = await play(game, { ...elsewhereCheat, queries: 3, final: (folded) => { expect(draws).not.toHaveBeenCalled(); return folded; } });
    expect(draws).toHaveBeenCalledTimes(1);
    records.push(outcome.record);
    records.push((await play(await createBrokenTraceChallenge('fresh-queries'), { ...elsewhereCheat, queries: 3 })).record);
    const positions = records.map((record) => (record as { positions: number[] }).positions);
    expect(positions[0]).toHaveLength(3);
    expect(positions[0]).not.toEqual(positions[1]);
  });

  it('needs a broken trace, equal final values, the composition and every fold, each on its own', async () => {
    const { trace, honest, cheat } = await brokenTranscript();
    const valid = await commitTrace(VALID_TRACE);
    const validFri = await commitFri(valid.composition);
    const parts = async (t: TraceCommitment, layers: LayerCommitment[], final: bigint[], positions: number[]): Promise<unknown> => {
      const { breaksAir, finalInCode, compositionEverywhere, foldsEverywhere, won } = await evaluateBrokenTrace(t, layers, final, positions);
      return { breaksAir, finalInCode, compositionEverywhere, foldsEverywhere, won };
    };
    const all = { breaksAir: true, finalInCode: true, compositionEverywhere: true, foldsEverywhere: true, won: true };
    const repeat = big(fixture.final_repeat.final);

    expect(await parts(trace, cheat.layers, cheat.final, [10, 3])).toEqual(all);
    expect(await parts(trace, honest.layers, repeat, [11, 3])).toEqual(all);
    expect(await parts(valid, validFri.layers, validFri.final, [0, 13])).toEqual({ ...all, breaksAir: false, won: false });
    expect(await parts(trace, honest.layers, honest.final, [0, 13])).toEqual({ ...all, finalInCode: false, won: false });
    expect(await parts(trace, cheat.layers, cheat.final, [10, 11])).toEqual({ ...all, compositionEverywhere: false, won: false });
    expect(await parts(trace, honest.layers, repeat, [11, 12])).toEqual({ ...all, foldsEverywhere: false, won: false });

    // A changed value in layer 1 or 2 breaks the fold chain only at the positions that read it.
    const changed = (round: number, index: number): LayerCommitment[] => honest.layers.map((layer, r) =>
      r === round ? { ...layer, values: layer.values.map((value, i) => (i === index ? value + 1n : value)) } : layer);
    expect(checkPosition(trace, changed(1, 5), honest.final, 37)).toMatchObject({ composition: true, folds: false, brokenLayer: 1 });
    expect(checkPosition(trace, changed(2, 5), honest.final, 37)).toMatchObject({ composition: true, folds: false, brokenLayer: 2 });
    expect(checkPosition(trace, changed(2, 5), honest.final, 38)).toMatchObject({ composition: true, folds: true, brokenLayer: 0 });
    expect(checkPosition(trace, honest.layers, repeat, 12)).toMatchObject({ composition: true, folds: false, brokenLayer: 3 });
  });

  it('names the first thing that went wrong in plain words', async () => {
    const { trace, honest, cheat } = await brokenTranscript();
    const explain = async (t: TraceCommitment, layers: LayerCommitment[], final: bigint[], positions: number[]): Promise<string> => {
      const { title, detail } = explainBrokenTrace(await evaluateBrokenTrace(t, layers, final, positions));
      return `${title}: ${detail}`;
    };
    const repeat = big(fixture.final_repeat.final);
    expect(await explain(trace, cheat.layers, cheat.final, [10])).toBe(
      'The verifier accepted a broken trace: Your trace differs from the valid trace in row 5. The verifier checked position 10. It found no mistake. '
      + 'The lab’s own verifier checks 8 positions that it derives from your commitments with Fiat–Shamir. It rejected the same proof: the check “Composition consistency” failed.');
    const twoRows = await commitTrace([1n, 1n, 2n, 3n, 4n, 9n, 13n, 21n]);
    const twoRowsFri = await commitFri(lowDegreeThrough([1, 2], twoRows.composition));
    expect(await explain(twoRows, twoRowsFri.layers, twoRowsFri.final, [2, 1, 2])).toContain('in rows 4 and 5. The verifier checked positions 2, 1 and 2. It found no mistake.');
    const valid = await commitTrace(VALID_TRACE);
    const validFri = await commitFri(valid.composition);
    expect(await explain(valid, validFri.layers, validFri.final, [4])).toBe(
      'Your trace breaks no rule: You committed the one valid Fibonacci trace, 1, 1, 2, 3, 5, 8, 13, 21, so there is nothing to hide. Change at least one value before you commit the trace.');
    expect(await explain(trace, honest.layers, honest.final, [4])).toBe(
      'The final values differ: Your 8 final values are not all equal, so the final layer is not in the degree-below-1 code. The verifier rejects the proof before it checks any position.');
    expect(await explain(trace, cheat.layers, cheat.final, [10, 11])).toBe(
      'Layer 0 does not match your trace: The verifier checked positions 10 and 11. At position 11, your layer 0 holds a different value from the composition value that the verifier computes from your committed trace.');
    expect(await explain(trace, honest.layers, repeat, [11, 12])).toBe(
      'A fold does not match your next layer: The verifier checked positions 11 and 12. At position 12, folding the pair from layer 2 gives a value that differs from your final value.');
    const at37 = await commitFri(lowDegreeThrough([37], trace.composition));
    const bent = at37.layers.map((layer, r) => (r === 1 ? { ...layer, values: layer.values.map((value, i) => (i === 5 ? value + 1n : value)) } : layer));
    expect(await explain(trace, bent, at37.final, [37])).toContain('At position 37, folding the pair from layer 0 gives a value that differs from the value you committed in layer 1.');
    expect(labSentence({ accepted: true, checks: [] })).toBe(
      'The lab’s own verifier, which checks 8 positions that it derives from your commitments with Fiat–Shamir, accepted the same proof too.');
  });

  it('stops the game on a wrong type, a wrong length, a wrong order or too many calls', async () => {
    const game = await createBrokenTraceChallenge('announced-queries', { positions: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(readFinalLayer([1, 2, 3, 4, 5, 6, 7, 8])).toEqual(big([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(game.parseResult([3221225472, 0, 0, 0, 0, 0, 0, 0])).toEqual([3221225472n, 0n, 0n, 0n, 0n, 0n, 0n, 0n]);
    for (const wrong of ['final', 7, null, { final: [] }, new Uint8Array(8)]) {
      expect(() => game.parseResult(wrong)).toThrow('forge(oracle) must return the final layer: a list of 8 whole numbers from 0 to 3221225472.');
    }
    expect(() => game.parseResult([1, 2, 3])).toThrow('The final layer must have exactly 8 numbers, but yours has 3.');
    expect(() => game.parseResult(Array(9).fill(0))).toThrow('The final layer must have exactly 8 numbers, but yours has 9.');
    for (const value of [3221225473, -1, 2.5, true, '1']) {
      expect(() => game.parseResult([value, 0, 0, 0, 0, 0, 0, 0])).toThrow('The final layer must contain whole numbers from 0 to 3221225472 only. Use % p in your arithmetic.');
    }

    const early = await createBrokenTraceChallenge('announced-queries');
    await expect(early.oracles.commit_layer(Array(64).fill(0))).rejects.toThrow('Call oracle.commit_trace(trace) before oracle.commit_layer(values).');
    const unfinished = await createBrokenTraceChallenge('announced-queries');
    await unfinished.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    await expect(unfinished.finish([1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n])).rejects.toThrow('Commit the trace and all 3 layers before you return the final layer.');
    const twice = await createBrokenTraceChallenge('announced-queries');
    await twice.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    await expect(twice.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21])).rejects.toThrow('You already committed a trace in this game.');
    const short = await createBrokenTraceChallenge('announced-queries');
    await expect(short.oracles.commit_trace([1, 1, 2])).rejects.toThrow('The trace must have exactly 8 numbers, but yours has 3.');
    const big8 = await createBrokenTraceChallenge('announced-queries');
    await expect(big8.oracles.commit_trace([1, 1, 2, 3, 5, 8, 13, 3221225473])).rejects.toThrow('The trace must contain whole numbers from 0 to 3221225472 only.');
    const layer = await createBrokenTraceChallenge('announced-queries');
    await layer.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    await expect(layer.oracles.commit_layer(Array(32).fill(0))).rejects.toThrow('Layer 0 must have exactly 64 numbers, but yours has 32.');
    const tooMany = await createBrokenTraceChallenge('announced-queries');
    await tooMany.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    for (const size of LAYER_SIZES) await tooMany.oracles.commit_layer(Array(size).fill(0));
    await expect(tooMany.oracles.commit_layer(Array(8).fill(0))).rejects.toThrow('Over budget: this game allows 4 oracle calls');
    await expect(game.oracles.info('positions')).rejects.toThrow('Call oracle.info() with nothing between the parentheses.');
    const busy = await createBrokenTraceChallenge('announced-queries');
    for (let call = 0; call < INFO_LIMIT; call += 1) await busy.oracles.info(null);
    await expect(busy.oracles.info(null)).rejects.toThrow('at most 8 calls');

    const first = await createBrokenTraceChallenge('fresh-queries');
    await expect(first.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21])).rejects.toThrow('Call oracle.choose_queries(q) before oracle.commit_trace(trace).');
    for (const q of [0, 9, 1.5, true, [1]]) {
      const choose = await createBrokenTraceChallenge('fresh-queries');
      await expect(choose.oracles.choose_queries(q)).rejects.toThrow('oracle.choose_queries(q) takes one whole number from 1 to 8.');
    }
    const again = await createBrokenTraceChallenge('fresh-queries');
    expect(await again.oracles.choose_queries(8)).toBe(8);
    await expect(again.oracles.choose_queries(1)).rejects.toThrow('You already chose the number of positions in this game.');
    const late = await createBrokenTraceChallenge('fresh-queries');
    await late.oracles.choose_queries(2);
    await late.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    await expect(late.oracles.choose_queries(1)).rejects.toThrow('Choose the number of positions before you commit the trace.');
    const fresh = await createBrokenTraceChallenge('fresh-queries');
    await fresh.oracles.choose_queries(1);
    await fresh.oracles.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]);
    for (const size of LAYER_SIZES) await fresh.oracles.commit_layer(Array(size).fill(0));
    await expect(fresh.oracles.commit_layer(Array(8).fill(0))).rejects.toThrow('Over budget: this game allows 5 oracle calls');
  });

  it('records the commitments, the positions and the lab verifier’s decision', async () => {
    const outcome = await play(await createBrokenTraceChallenge('fresh-queries', { positions: [6, 8] }), { ...elsewhereCheat, queries: 2 });
    expect(outcome.won).toBe(false);
    expect(outcome.record).toMatchObject({
      exercise: 'fresh-queries',
      queries: 2,
      positions: [6, 8],
      trace: fixture.broken.trace,
      changed_rows: [5],
      trace_root: fixture.broken.trace_root,
      trace_breaks_air: true,
      final_in_code: true,
      composition_ok: [true, false],
      folds_ok: [true, true],
      lab_verifier: 'reject',
      lab_verifier_failed_check: 'Composition consistency',
    });
    const record = outcome.record as { layer_roots: string[]; betas: number[]; final_layer: number[] };
    expect(record.layer_roots).toHaveLength(3);
    expect(record.betas).toHaveLength(3);
    expect(new Set(record.final_layer).size).toBe(1);
  });

  it('lets exactly 8 of the 64 positions pass for each cheat, so q positions pass with chance (1/8)^q', async () => {
    const { trace, honest, cheat } = await brokenTranscript();
    const all = Array.from({ length: LDE_SIZE }, (_, position) => position);
    const passing = (layers: LayerCommitment[], final: bigint[]): number[] => all.filter((position) => {
      const check = checkPosition(trace, layers, final, position);
      return check.composition && check.folds;
    });
    expect(passing(cheat.layers, cheat.final)).toEqual(fixture.layer0_cheat.agreeing_positions);
    expect(passing(honest.layers, big(fixture.final_repeat.final))).toEqual(fixture.final_repeat.passing_positions);
    expect(passing(honest.layers, honest.final)).toEqual(all);

    // Positions are uniform on 0..63: 6,400 draws, every value 100 times on average.
    const counts = new Array<number>(LDE_SIZE).fill(0);
    for (const position of drawPositions(6400)) counts[position] += 1;
    expect(Math.min(...counts)).toBeGreaterThan(50);
    expect(Math.max(...counts)).toBeLessThan(160);
  });
});
