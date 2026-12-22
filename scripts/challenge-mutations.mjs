/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/broken-trace.ts';
export const testFile = 'src/challenge/broken-trace.test.ts';

const contract = 'pins the sizes, the budgets, the free info calls and what each exercise discloses';
const published = 'reproduces the values computed outside this repository and the lab’s own prover';
const fresh = 'is won by interpolating through the announced positions, and never through other positions';
const newGame = 'announces new positions in every game, and draws the later positions only after the answer';
const conditions = 'needs a broken trace, equal final values, the composition and every fold, each on its own';
const words = 'names the first thing that went wrong in plain words';
const errors = 'stops the game on a wrong type, a wrong length, a wrong order or too many calls';
const record = 'records the commitments, the positions and the lab verifier’s decision';
const rate = 'lets exactly 8 of the 64 positions pass for each cheat, so q positions pass with chance (1/8)^q';

const WON = 'won: breaksAir && finalInCode && compositionEverywhere && foldsEverywhere,';

export const mutations = [
  // The win conditions, each removed or loosened on its own.
  { name: 'the valid trace counts as broken', owner: conditions,
    before: 'const breaksAir = changedRows.length > 0;', after: 'const breaksAir = true;' },
  { name: 'different final values are accepted', owner: conditions,
    before: 'const finalInCode = final.every((value) => value === final[0]);', after: 'const finalInCode = true;' },
  { name: 'layer 0 is never compared with the composition', owner: conditions,
    before: 'if (round === 0) composition = false;', after: 'if (round === 0) composition = true;' },
  { name: 'the last fold is not compared with the final value', owner: conditions,
    before: 'if (carried !== final[carry % FINAL_SIZE] && brokenLayer === 0) brokenLayer = FOLDS;', after: '' },
  { name: 'a fold into layer 1 or 2 is not compared', owner: conditions,
    before: 'else if (brokenLayer === 0) brokenLayer = round;', after: 'else if (brokenLayer < 0) brokenLayer = round;' },
  { name: 'the broken trace is dropped from the win', owner: conditions,
    before: WON, after: 'won: finalInCode && compositionEverywhere && foldsEverywhere,' },
  { name: 'equal final values are dropped from the win', owner: conditions,
    before: WON, after: 'won: breaksAir && compositionEverywhere && foldsEverywhere,' },
  { name: 'the composition is dropped from the win', owner: conditions,
    before: WON, after: 'won: breaksAir && finalInCode && foldsEverywhere,' },
  { name: 'the folds are dropped from the win', owner: conditions,
    before: WON, after: 'won: breaksAir && finalInCode && compositionEverywhere,' },

  // The verifier's chain at one position.
  { name: 'a fold uses the point of the carried index', owner: conditions,
    before: 'carried = friFold(values[low], values[low + half], layers[round].beta, layerPoint(round, low));',
    after: 'carried = friFold(values[low], values[low + half], layers[round].beta, layerPoint(round, carry));' },
  { name: 'every fold uses the first challenge', owner: conditions,
    before: 'carried = friFold(values[low], values[low + half], layers[round].beta, layerPoint(round, low));',
    after: 'carried = friFold(values[low], values[low + half], layers[0].beta, layerPoint(round, low));' },
  { name: 'the carried value is compared with the low half only', owner: conditions,
    before: 'if (carried !== values[carry]) {', after: 'if (carried !== values[low]) {' },
  { name: 'the verifier reads f(w²x) where it needs f(wx)', owner: conditions,
    before: 'trace.lde[(position + SHIFT) % LDE_SIZE]', after: 'trace.lde[(position + 2 * SHIFT) % LDE_SIZE]' },

  // The commitments, as the lab's prover makes them.
  { name: 'the trace rows are spread with the wrong step', owner: published,
    before: 'const SHIFT = LDE_SIZE / TRACE_LENGTH;', after: 'const SHIFT = LDE_SIZE / TRACE_LENGTH / 2;' },
  { name: 'the composition challenges use other labels', owner: published,
    before: 'alphas.push(await challenge(`${tree.rootHex}|alpha|${i}`));', after: 'alphas.push(await challenge(`${tree.rootHex}|alpha|${i + 1}`));' },
  { name: 'every folding challenge is labelled round 0', owner: published,
    before: 'const beta = await challenge(`${roots.join(\'|\')}|fold|${earlier.length}`);', after: 'const beta = await challenge(`${roots.join(\'|\')}|fold|0`);' },
  { name: 'a folding challenge ignores the earlier roots', owner: published,
    before: 'const roots = [...earlier.map((layer) => layer.tree.rootHex), tree.rootHex];', after: 'const roots = [tree.rootHex];' },
  { name: 'the lab verifier’s positions ignore the final layer', owner: published,
    before: "const seed = `${trace.tree.rootHex}|${roots.join('|')}|${finalLayer.join(',')}`;", after: "const seed = `${trace.tree.rootHex}|${roots.join('|')}|`;" },
  { name: 'the valid trace is the tampered one', owner: contract,
    before: 'buildFibonacciTrace(TRACE_LENGTH)', after: 'buildFibonacciTrace(TRACE_LENGTH, 5)' },

  // What the oracle hands out.
  { name: 'the announced positions are withheld', owner: contract,
    before: '{ queries: ANNOUNCED_QUERIES, positions: announced }', after: '{ queries: ANNOUNCED_QUERIES }' },
  { name: 'the second exercise states a wrong maximum', owner: contract,
    before: '{ max_queries: MAX_QUERIES }', after: '{ max_queries: 4 }' },
  { name: 'info states a wrong prime', owner: contract,
    before: 'prime: Number(P),', after: 'prime: Number(P) - 2,' },
  { name: 'info states a wrong number of points', owner: contract,
    before: 'lde_size: LDE_SIZE,', after: 'lde_size: LDE_SIZE / 2,' },
  { name: 'info states a wrong number of folds', owner: contract,
    before: 'folds: FOLDS,', after: 'folds: FOLDS + 1,' },
  { name: 'info states a wrong offset', owner: contract,
    before: 'offset: Number(GENERATOR),', after: 'offset: 7,' },
  { name: 'commit_trace returns the trace values instead of the composition', owner: fresh,
    before: 'return { root: trace.tree.rootHex, composition: trace.composition.map(Number) };', after: 'return { root: trace.tree.rootHex, composition: trace.lde.map(Number) };' },
  { name: 'commit_layer returns a wrong challenge', owner: fresh,
    before: 'return Number(layers[round].beta);', after: 'return Number(layers[round].beta) + 1;' },

  // Limits.
  { name: 'more free calls than the page says', owner: contract,
    before: 'export const INFO_LIMIT = 8;', after: 'export const INFO_LIMIT = 9;' },
  { name: 'one more counted call in the first exercise', owner: contract,
    before: "'announced-queries': 1 + FOLDS,", after: "'announced-queries': 2 + FOLDS," },
  { name: 'one more counted call in the second exercise', owner: contract,
    before: "'fresh-queries': 2 + FOLDS,", after: "'fresh-queries': 3 + FOLDS," },
  { name: 'up to 9 positions may be chosen', owner: contract,
    before: 'export const MAX_QUERIES = NUM_QUERIES;', after: 'export const MAX_QUERIES = NUM_QUERIES + 1;' },
  { name: 'only 7 positions are announced', owner: contract,
    before: 'export const ANNOUNCED_QUERIES = NUM_QUERIES;', after: 'export const ANNOUNCED_QUERIES = NUM_QUERIES - 1;' },

  // Fresh randomness.
  { name: 'every drawn position is 0', owner: newGame,
    before: '(byte) => byte % LDE_SIZE', after: '() => 0' },
  { name: 'the announced positions are always 0 to 7', owner: newGame,
    before: 'drawPositions(ANNOUNCED_QUERIES)', after: '[0, 1, 2, 3, 4, 5, 6, 7]' },
  { name: 'the later positions are fewer than chosen', owner: newGame,
    before: 'drawPositions(queries!)', after: 'drawPositions(1)' },
  { name: 'the later positions are drawn when q is chosen, before the answer', owner: newGame,
    before: 'queries = readQueryCount(argument);', after: 'queries = readQueryCount(argument); options = { positions: drawPositions(queries) };' },
  { name: 'positions come from Math.random instead of crypto randomness', owner: newGame,
    before: 'globalThis.crypto.getRandomValues(new Uint8Array(count))', after: 'Uint8Array.from({ length: count }, () => Math.floor(Math.random() * 256))' },
  { name: 'only positions 0 to 31 can be drawn', owner: rate,
    before: '(byte) => byte % LDE_SIZE', after: '(byte) => byte % (LDE_SIZE / 2)' },

  // Reading what the program sends.
  { name: 'a number equal to p is accepted', owner: errors,
    before: 'value > Number(TOP)', after: 'value > Number(P)' },
  { name: 'fractions are accepted', owner: errors,
    before: "typeof value !== 'number' || !Number.isInteger(value) || value < 0", after: "typeof value !== 'number' || value < 0" },
  { name: 'negative numbers are accepted', owner: errors,
    before: '!Number.isInteger(value) || value < 0 ||', after: '!Number.isInteger(value) ||' },
  { name: 'a longer list is accepted', owner: errors,
    before: 'if (raw.length !== count)', after: 'if (raw.length < count)' },
  { name: 'a non-list answer gets the generic message', owner: errors,
    before: "throw new Error(`forge(oracle) must return the final layer: a list of ${FINAL_SIZE} whole numbers from 0 to ${TOP}.`);", after: '' },
  { name: 'zero positions may be chosen', owner: errors,
    before: 'raw < 1 || raw > MAX_QUERIES', after: 'raw < 0 || raw > MAX_QUERIES' },
  { name: 'a fraction of a position may be chosen', owner: errors,
    before: '!Number.isInteger(raw) || raw < 1', after: 'raw < 1' },
  { name: 'info accepts an argument', owner: errors,
    before: "if (!isEmpty(argument)) throw new Error('Call oracle.info() with nothing between the parentheses.');", after: '' },
  { name: 'the trace may come before the number of positions', owner: errors,
    before: "if (queries === undefined) throw new Error('Call oracle.choose_queries(q) before oracle.commit_trace(trace).');", after: '' },
  { name: 'a second trace is accepted', owner: errors,
    before: "if (trace) throw new Error('You already committed a trace in this game. A game has one trace.');", after: '' },
  { name: 'a layer may come before the trace', owner: errors,
    before: "if (!trace) throw new Error('Call oracle.commit_trace(trace) before oracle.commit_layer(values).');", after: '' },
  { name: 'the number of positions may change after the trace', owner: errors,
    before: "if (trace) throw new Error('Choose the number of positions before you commit the trace.');", after: '' },
  { name: 'the number of positions may be chosen twice', owner: errors,
    before: "if (queries !== undefined) throw new Error('You already chose the number of positions in this game.');", after: '' },
  { name: 'an answer before all layers is judged', owner: errors,
    before: 'if (!trace || layers.length < FOLDS) {', after: 'if (!trace) {' },

  // The words the student reads, and the record.
  { name: 'one changed row is called rows', owner: words,
    before: "result.changedRows.length === 1 ? 'row' : 'rows'", after: "'rows'" },
  { name: 'the lab verifier’s failed check is not named', owner: words,
    before: "failed?.name ?? 'unknown'", after: "'unknown'" },
  { name: 'a missed fold into layer 1 is called the final value', owner: words,
    before: "miss.brokenLayer === FOLDS ? 'your final value'", after: "miss.brokenLayer === 1 ? 'your final value'" },
  { name: 'a layer 0 mismatch names the first checked position', owner: words,
    before: 'const miss = result.checks.find((check) => !check.composition)!;', after: 'const miss = result.checks[0];' },
  { name: 'the record always says the lab verifier accepted', owner: record,
    before: "lab_verifier: result.lab.accepted ? 'accept' : 'reject',", after: "lab_verifier: 'accept'," },
  { name: 'the record counts one position', owner: record,
    before: 'queries: positions.length,', after: 'queries: 1,' },
  { name: 'the record marks every composition check as passed', owner: record,
    before: 'composition_ok: result.checks.map((check) => check.composition),', after: 'composition_ok: result.checks.map(() => true),' },
  { name: 'the record copies the composition checks into the fold checks', owner: record,
    before: 'folds_ok: result.checks.map((check) => check.folds),', after: 'folds_ok: result.checks.map((check) => check.composition),' },
  { name: 'the record leaves out the failed check of the lab verifier', owner: record,
    before: "lab_verifier_failed_check: failed?.name ?? '',", after: "lab_verifier_failed_check: ''," },
];
