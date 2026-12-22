/**
 * Challenge game: make the lab's toy STARK verifier accept a trace that breaks the AIR.
 *
 * The student plays the prover. The game commits the student's trace exactly as the lab's
 * `prove()` does, hands back the composition values the verifier will recompute, and commits
 * every FRI layer the student sends with the lab's Merkle tree and Fiat–Shamir rule. The student
 * returns the final layer. The verifier then checks a few positions:
 *
 *   - "announced-queries": the verifier names its 8 positions before the student commits.
 *   - "fresh-queries": the student chooses how many positions (1 to 8), and the game draws them
 *     with fresh randomness only after the answer has arrived.
 *
 * Each position is judged with the lab's own `compositionValue` and `friFold`, along the same
 * chain as the lab's verifier. The lab's real `verify()` also checks the same commitments at its
 * own 8 Fiat–Shamir positions; its verdict is reported with every result.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type KitMethod,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { GENERATOR, P, interpolate, mul, pow, polyEval, rootOfUnity } from '../field';
import { buildMerkle, openMerkle, type MerkleTree } from '../merkle';
import {
  BLOWUP,
  NUM_QUERIES,
  TOY_LABEL,
  buildFibonacciTrace,
  challenge,
  compositionValue,
  friFold,
  verify,
  type StarkProof,
  type VerifyResult,
} from '../stark';

export type BrokenTraceExercise = 'announced-queries' | 'fresh-queries';

/** The trace has 8 rows: the smallest trace length the lab offers. */
export const TRACE_LENGTH = 8;
/** 8 × 8 = 64 points on the low-degree extension. */
export const LDE_SIZE = TRACE_LENGTH * BLOWUP;
/** 64 → 32 → 16 → 8. */
export const FOLDS = Math.log2(TRACE_LENGTH);
export const LAYER_SIZES: readonly number[] = Array.from({ length: FOLDS }, (_, round) => LDE_SIZE >> round);
export const FINAL_SIZE = LDE_SIZE >> FOLDS;
/** The announcing verifier names as many positions as the lab's own verifier checks. */
export const ANNOUNCED_QUERIES = NUM_QUERIES;
export const MAX_QUERIES = NUM_QUERIES;
/** `oracle.info()` is free and may be called this many times. */
export const INFO_LIMIT = 8;
/** Counted calls: commit_trace and three commit_layer, plus choose_queries in the second exercise. */
export const BUDGETS: Readonly<Record<BrokenTraceExercise, number>> = {
  'announced-queries': 1 + FOLDS,
  'fresh-queries': 2 + FOLDS,
};

const SHIFT = LDE_SIZE / TRACE_LENGTH;
const W = rootOfUnity(TRACE_LENGTH);
const V = rootOfUnity(LDE_SIZE);
const TOP = P - 1n;

/** The 64 points x_j = 5 · v^j of the low-degree extension, as in the lab's prover. */
export const LDE_POINTS: readonly bigint[] = Array.from({ length: LDE_SIZE }, (_, j) => mul(GENERATOR, pow(V, BigInt(j))));

/** The one trace that satisfies the AIR: 1, 1, 2, 3, 5, 8, 13, 21. */
export const VALID_TRACE: readonly bigint[] = buildFibonacciTrace(TRACE_LENGTH);

export interface TraceCommitment {
  readonly trace: readonly bigint[];
  /** f on the 64 points, committed with the lab's Merkle tree. */
  readonly lde: readonly bigint[];
  readonly tree: MerkleTree;
  readonly alphas: bigint[];
  readonly compBetas: bigint[];
  /** The value the verifier recomputes from f(x), f(wx) and f(w²x) at each of the 64 points. */
  readonly composition: readonly bigint[];
}

export interface LayerCommitment {
  readonly values: readonly bigint[];
  readonly tree: MerkleTree;
  /** The folding challenge drawn after this layer was committed. */
  readonly beta: bigint;
}

/** Interpolate, extend and commit a trace, then derive the composition challenges (the lab's steps 1 to 4). */
export async function commitTrace(trace: readonly bigint[]): Promise<TraceCommitment> {
  const domain = Array.from({ length: TRACE_LENGTH }, (_, i) => pow(W, BigInt(i)));
  const f = interpolate(domain, [...trace]);
  const lde = LDE_POINTS.map((x) => polyEval(f, x));
  const tree = await buildMerkle(lde);
  const alphas: bigint[] = [];
  const compBetas: bigint[] = [];
  for (let i = 0; i < 3; i += 1) alphas.push(await challenge(`${tree.rootHex}|alpha|${i}`));
  for (let i = 0; i < 3; i += 1) compBetas.push(await challenge(`${tree.rootHex}|beta|${i}`));
  const composition = LDE_POINTS.map((x, j) =>
    compositionValue(lde[j], lde[(j + SHIFT) % LDE_SIZE], lde[(j + 2 * SHIFT) % LDE_SIZE], x, TRACE_LENGTH, W, alphas, compBetas));
  return { trace: [...trace], lde, tree, alphas, compBetas, composition };
}

/** Commit one FRI layer and draw its folding challenge from all roots so far (the lab's step 5). */
export async function commitLayer(earlier: readonly LayerCommitment[], values: readonly bigint[]): Promise<LayerCommitment> {
  const tree = await buildMerkle([...values]);
  const roots = [...earlier.map((layer) => layer.tree.rootHex), tree.rootHex];
  const beta = await challenge(`${roots.join('|')}|fold|${earlier.length}`);
  return { values: [...values], tree, beta };
}

/** The point of layer `round` at index i: (5 · v^i)^(2^round). */
function layerPoint(round: number, index: number): bigint {
  return mul(pow(GENERATOR, 1n << BigInt(round)), pow(rootOfUnity(LDE_SIZE >> round), BigInt(index)));
}

/** Fold a whole layer with the lab's friFold, as an honest prover does. */
export function foldLayer(values: readonly bigint[], beta: bigint, round: number): bigint[] {
  const half = values.length >> 1;
  return Array.from({ length: half }, (_, i) => friFold(values[i], values[i + half], beta, layerPoint(round, i)));
}

export interface PositionCheck {
  readonly position: number;
  /** Layer 0 holds the composition value that the verifier recomputes from the trace. */
  readonly composition: boolean;
  /** Every fold lands on the committed value of the next layer, and the last one on the final value. */
  readonly folds: boolean;
  /** The first layer whose value the fold chain missed: 1, 2, or 3 for the final layer. 0 when none. */
  readonly brokenLayer: number;
}

/** Follow one position through the lab's verifier chain: composition, then every fold, then the final value. */
export function checkPosition(
  trace: TraceCommitment,
  layers: readonly LayerCommitment[],
  final: readonly bigint[],
  position: number,
): PositionCheck {
  let carried = compositionValue(
    trace.lde[position],
    trace.lde[(position + SHIFT) % LDE_SIZE],
    trace.lde[(position + 2 * SHIFT) % LDE_SIZE],
    LDE_POINTS[position],
    TRACE_LENGTH,
    W,
    trace.alphas,
    trace.compBetas,
  );
  let composition = true;
  let brokenLayer = 0;
  let carry = position;
  for (let round = 0; round < FOLDS; round += 1) {
    const values = layers[round].values;
    const half = values.length >> 1;
    const low = carry % half;
    if (carried !== values[carry]) {
      if (round === 0) composition = false;
      else if (brokenLayer === 0) brokenLayer = round;
    }
    carried = friFold(values[low], values[low + half], layers[round].beta, layerPoint(round, low));
    carry = low;
  }
  if (carried !== final[carry % FINAL_SIZE] && brokenLayer === 0) brokenLayer = FOLDS;
  return { position, composition, folds: brokenLayer === 0, brokenLayer };
}

/** The same commitments as a complete proof for the lab's own verifier, opened at its 8 Fiat–Shamir positions. */
export async function labProof(
  trace: TraceCommitment,
  layers: readonly LayerCommitment[],
  final: readonly bigint[],
): Promise<StarkProof> {
  const roots = layers.map((layer) => layer.tree.rootHex);
  const finalLayer = final.map(String);
  const seed = `${trace.tree.rootHex}|${roots.join('|')}|${finalLayer.join(',')}`;
  const queries: StarkProof['queries'] = [];
  for (let qi = 0; qi < NUM_QUERIES; qi += 1) {
    const g = Number((await challenge(`${seed}|query|${qi}`)) % BigInt(LDE_SIZE));
    let carry = g;
    const openings = layers.map((layer) => {
      const half = layer.values.length >> 1;
      const a = carry % half;
      carry = a;
      return {
        a,
        b: a + half,
        valA: layer.values[a].toString(),
        valB: layer.values[a + half].toString(),
        pathA: openMerkle(layer.tree, a).path,
        pathB: openMerkle(layer.tree, a + half).path,
      };
    });
    queries.push({
      index: g,
      fx: openMerkle(trace.tree, g),
      fwx: openMerkle(trace.tree, (g + SHIFT) % LDE_SIZE),
      fw2x: openMerkle(trace.tree, (g + 2 * SHIFT) % LDE_SIZE),
      layers: openings,
    });
  }
  return {
    label: TOY_LABEL,
    params: {
      prime: P.toString(),
      generator: GENERATOR.toString(),
      traceLength: TRACE_LENGTH,
      blowup: BLOWUP,
      ldeSize: LDE_SIZE,
      numFolds: FOLDS,
      numQueries: NUM_QUERIES,
      offset: GENERATOR.toString(),
      zk: false,
    },
    traceRoot: trace.tree.rootHex,
    alphas: trace.alphas.map(String),
    compBetas: trace.compBetas.map(String),
    friRoots: roots,
    betas: layers.map((layer) => layer.beta.toString()),
    finalLayer,
    queries,
  };
}

export interface BrokenTraceEvaluation {
  /** The trace differs from the one valid trace, so it breaks at least one rule of the AIR. */
  readonly breaksAir: boolean;
  /** Rows (0 to 7) where the trace differs from the valid trace. */
  readonly changedRows: readonly number[];
  /** All 8 final values are equal: the final layer is in the degree-below-1 code. */
  readonly finalInCode: boolean;
  /** Layer 0 matches the composition value at every checked position. */
  readonly compositionEverywhere: boolean;
  /** Every fold chain reaches the committed next value at every checked position. */
  readonly foldsEverywhere: boolean;
  readonly won: boolean;
  readonly positions: readonly number[];
  readonly checks: readonly PositionCheck[];
  /** The lab's own verifier on the same commitments, at its own 8 Fiat–Shamir positions. */
  readonly lab: VerifyResult;
}

/** Judge one finished proof at the given positions and state each win condition separately. */
export async function evaluateBrokenTrace(
  trace: TraceCommitment,
  layers: readonly LayerCommitment[],
  final: readonly bigint[],
  positions: readonly number[],
): Promise<BrokenTraceEvaluation> {
  const changedRows = VALID_TRACE.flatMap((value, row) => (trace.trace[row] === value ? [] : [row]));
  const breaksAir = changedRows.length > 0;
  const finalInCode = final.every((value) => value === final[0]);
  const checks = positions.map((position) => checkPosition(trace, layers, final, position));
  const compositionEverywhere = checks.every((check) => check.composition);
  const foldsEverywhere = checks.every((check) => check.folds);
  const lab = await verify(await labProof(trace, layers, final));
  return {
    breaksAir,
    changedRows,
    finalInCode,
    compositionEverywhere,
    foldsEverywhere,
    won: breaksAir && finalInCode && compositionEverywhere && foldsEverywhere,
    positions: [...positions],
    checks,
    lab,
  };
}

function list(numbers: readonly number[]): string {
  if (numbers.length === 1) return String(numbers[0]);
  return `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
}

function checked(positions: readonly number[]): string {
  return `The verifier checked ${positions.length === 1 ? 'position' : 'positions'} ${list(positions)}.`;
}

/** One sentence about the lab's own verifier on the same commitments. */
export function labSentence(lab: VerifyResult): string {
  const failed = lab.checks.find((check) => !check.ok);
  return lab.accepted
    ? 'The lab’s own verifier, which checks 8 positions that it derives from your commitments with Fiat–Shamir, accepted the same proof too.'
    : `The lab’s own verifier checks 8 positions that it derives from your commitments with Fiat–Shamir. It rejected the same proof: the check “${failed?.name ?? 'unknown'}” failed.`;
}

/** Say what happened in plain words, naming the first condition that failed. */
export function explainBrokenTrace(result: BrokenTraceEvaluation): { readonly title: string; readonly detail: string } {
  if (result.won) {
    return {
      title: 'The verifier accepted a broken trace',
      detail: `Your trace differs from the valid trace in ${result.changedRows.length === 1 ? 'row' : 'rows'} ${list(result.changedRows)}. ${checked(result.positions)} It found no mistake. ${labSentence(result.lab)}`,
    };
  }
  if (!result.breaksAir) {
    return {
      title: 'Your trace breaks no rule',
      detail: 'You committed the one valid Fibonacci trace, 1, 1, 2, 3, 5, 8, 13, 21, so there is nothing to hide. Change at least one value before you commit the trace.',
    };
  }
  if (!result.finalInCode) {
    return {
      title: 'The final values differ',
      detail: `Your ${FINAL_SIZE} final values are not all equal, so the final layer is not in the degree-below-1 code. The verifier rejects the proof before it checks any position.`,
    };
  }
  if (!result.compositionEverywhere) {
    const miss = result.checks.find((check) => !check.composition)!;
    return {
      title: 'Layer 0 does not match your trace',
      detail: `${checked(result.positions)} At position ${miss.position}, your layer 0 holds a different value from the composition value that the verifier computes from your committed trace.`,
    };
  }
  const miss = result.checks.find((check) => !check.folds)!;
  const next = miss.brokenLayer === FOLDS ? 'your final value' : `the value you committed in layer ${miss.brokenLayer}`;
  return {
    title: 'A fold does not match your next layer',
    detail: `${checked(result.positions)} At position ${miss.position}, folding the pair from layer ${miss.brokenLayer - 1} gives a value that differs from ${next}.`,
  };
}

/** Positions drawn with crypto randomness: 64 divides 256, so a byte modulo 64 is uniform. */
export function drawPositions(count: number): number[] {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(count)), (byte) => byte % LDE_SIZE);
}

const isEmpty = (argument: unknown): boolean =>
  argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);

/** A list of exactly `count` whole numbers from 0 to p − 1. Checks the list, then its length, then each value. */
export function readNumbers(raw: unknown, count: number, where: string): bigint[] {
  if (!Array.isArray(raw)) throw new Error(`${where} must be a list of ${count} whole numbers from 0 to ${TOP}.`);
  if (raw.length !== count) throw new Error(`${where} must have exactly ${count} numbers, but yours has ${raw.length}.`);
  for (const value of raw) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > Number(TOP)) {
      throw new Error(`${where} must contain whole numbers from 0 to ${TOP} only. Use % p in your arithmetic.`);
    }
  }
  return raw.map((value: number) => BigInt(value));
}

/** The answer: the final layer, 8 whole numbers. */
export function readFinalLayer(raw: unknown): bigint[] {
  if (!Array.isArray(raw)) {
    throw new Error(`forge(oracle) must return the final layer: a list of ${FINAL_SIZE} whole numbers from 0 to ${TOP}.`);
  }
  return readNumbers(raw, FINAL_SIZE, 'The final layer');
}

function readQueryCount(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > MAX_QUERIES) {
    throw new Error(`oracle.choose_queries(q) takes one whole number from 1 to ${MAX_QUERIES}.`);
  }
  return raw;
}

export interface BrokenTraceOptions {
  /** Fixed positions for tests: the announced ones, or the ones drawn after the answer. Real games draw them. */
  readonly positions?: readonly number[];
}

/** One fresh game for the browser Challenge. */
export async function createBrokenTraceChallenge(
  exercise: BrokenTraceExercise,
  options: BrokenTraceOptions = {},
): Promise<StudentGame<bigint[]>> {
  const announced = exercise === 'announced-queries' ? [...(options.positions ?? drawPositions(ANNOUNCED_QUERIES))] : undefined;
  let queries: number | undefined = announced?.length;
  let trace: TraceCommitment | undefined;
  const layers: LayerCommitment[] = [];

  const info: WireValue = {
    prime: Number(P),
    generator: Number(GENERATOR),
    offset: Number(GENERATOR),
    trace_length: TRACE_LENGTH,
    blowup: BLOWUP,
    lde_size: LDE_SIZE,
    folds: FOLDS,
    final_size: FINAL_SIZE,
    ...(announced ? { queries: ANNOUNCED_QUERIES, positions: announced } : { max_queries: MAX_QUERIES }),
  };

  const methods: Record<string, KitMethod> = {
    info: {
      counted: false,
      run(argument: unknown): WireValue {
        if (!isEmpty(argument)) throw new Error('Call oracle.info() with nothing between the parentheses.');
        return info;
      },
    },
    commit_trace: {
      counted: true,
      async run(argument: unknown): Promise<WireValue> {
        if (queries === undefined) throw new Error('Call oracle.choose_queries(q) before oracle.commit_trace(trace).');
        if (trace) throw new Error('You already committed a trace in this game. A game has one trace.');
        trace = await commitTrace(readNumbers(argument, TRACE_LENGTH, 'The trace'));
        return { root: trace.tree.rootHex, composition: trace.composition.map(Number) };
      },
    },
    commit_layer: {
      counted: true,
      async run(argument: unknown): Promise<WireValue> {
        if (!trace) throw new Error('Call oracle.commit_trace(trace) before oracle.commit_layer(values).');
        const round = layers.length;
        const values = readNumbers(argument, LAYER_SIZES[round], `Layer ${round}`);
        layers.push(await commitLayer(layers, values));
        return Number(layers[round].beta);
      },
    },
  };
  if (!announced) {
    methods.choose_queries = {
      counted: true,
      run(argument: unknown): WireValue {
        if (trace) throw new Error('Choose the number of positions before you commit the trace.');
        if (queries !== undefined) throw new Error('You already chose the number of positions in this game.');
        queries = readQueryCount(argument);
        return queries;
      },
    };
  }

  return createBudgetedGame<bigint[]>({
    budget: BUDGETS[exercise],
    publicLimit: INFO_LIMIT,
    methods,
    parseResult: readFinalLayer,
    async judge(final: bigint[]): Promise<KitJudgement> {
      if (!trace || layers.length < FOLDS) {
        throw new Error(`Commit the trace and all ${FOLDS} layers before you return the final layer.`);
      }
      const positions = announced ?? [...(options.positions ?? drawPositions(queries!))];
      const result = await evaluateBrokenTrace(trace, layers, final, positions);
      const failed = result.lab.checks.find((check) => !check.ok);
      return {
        won: result.won,
        ...explainBrokenTrace(result),
        record: {
          exercise,
          queries: positions.length,
          positions,
          trace: trace.trace.map(Number),
          changed_rows: [...result.changedRows],
          trace_root: trace.tree.rootHex,
          layer_roots: layers.map((layer) => layer.tree.rootHex),
          betas: layers.map((layer) => Number(layer.beta)),
          final_layer: final.map(Number),
          trace_breaks_air: result.breaksAir,
          final_in_code: result.finalInCode,
          composition_ok: result.checks.map((check) => check.composition),
          folds_ok: result.checks.map((check) => check.folds),
          lab_verifier: result.lab.accepted ? 'accept' : 'reject',
          lab_verifier_failed_check: failed?.name ?? '',
        },
      };
    },
  });
}
