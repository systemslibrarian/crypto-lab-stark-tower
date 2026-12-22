import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import announcedSolution from '../python/solutions/announced_queries.py?raw';
import freshSolution from '../python/solutions/fresh_queries.py?raw';
import announcedStarter from '../python/starters/announced_queries.py?raw';
import freshStarter from '../python/starters/fresh_queries.py?raw';
import {
  ANNOUNCED_QUERIES,
  BUDGETS,
  INFO_LIMIT,
  LDE_SIZE,
  MAX_QUERIES,
  TRACE_LENGTH,
  createBrokenTraceChallenge,
} from './challenge/broken-trace';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return []; }';

const SUCCESS = 'Success is the share of fresh games you won. A game counts as won only when your trace differs from the valid trace and the verifier finds no mistake: the final values are all equal, and at every position it checks, layer 0 matches the composition value and every fold matches your next layer. The result is about this lab’s toy verifier with a trace of 8 rows. It says nothing about the security of a real STARK system.';

const READING = [
  { href: 'https://doi.org/10.4230/LIPIcs.ICALP.2018.14', label: 'Ben-Sasson, Bentov, Horesh and Riabzev, Fast Reed-Solomon Interactive Oracle Proofs of Proximity (ICALP 2018): the FRI test' },
];

const CONSTRUCTION = `The lab’s toy STARK over p = 3·2^30 + 1 with a Fibonacci trace of ${TRACE_LENGTH} rows. The trace polynomial is evaluated on ${LDE_SIZE} points (rate 1/8) and committed in a Merkle tree. From these values the prover computes one composition value at each of the ${LDE_SIZE} points. For a valid trace they lie on a polynomial of degree below 8, and an honest prover commits them as layer 0. FRI folds layer 0 three times: ${LDE_SIZE}, 32 and 16 values, then 8 final values, which must all be equal. The verifier never sees the whole trace. At each position it checks, it opens three trace values, computes the composition value, compares it with layer 0 and follows one chain of folds down to the final layer.`;

const API_COMMON = 'oracle.commit_trace(trace) takes your 8 trace values and returns a dictionary whose "composition" is the list of 64 values that the verifier will compute from your trace. oracle.commit_layer(values) takes layer 0, layer 1 and layer 2 in this order (64, 32 and 16 numbers) and returns the folding challenge beta for that layer.';

const INPUT_HINT = 'Return the final layer: a list of 8 whole numbers from 0 to p − 1. The verifier accepts it only when all 8 are equal. Every number you send must be a whole number from 0 to p − 1, so use % p.';

const API_ANNOUNCED = `def forge(oracle) -> list. oracle.info() is free and returns a dictionary with the prime p ("prime"), the sizes, and "positions": the ${ANNOUNCED_QUERIES} positions (0 to 63) that the verifier will check. ${API_COMMON}`;

const API_FRESH = `def forge(oracle) -> list. First call oracle.choose_queries(q) with a whole number q from 1 to ${MAX_QUERIES}: the number of positions the verifier will check. oracle.info() is free and returns a dictionary with the prime p ("prime") and the sizes. ${API_COMMON}`;

/** The shared quick reference says that forge() returns a message and a tag. Here it returns a list of numbers. */
const QUICK_REFERENCE = '<code>forge(oracle)</code> returns the final layer: a list of 8 whole numbers from 0 to p − 1, for example <code>return layer</code>. Every number you send to the oracle is a whole number from 0 to p − 1: use <code>% p</code>.';

export const announcedQueries: StudentExercise<bigint[]> = {
  id: 'stark-announced-queries',
  label: 'The verifier names its positions too early',
  description:
    `The verifier tells you the ${ANNOUNCED_QUERIES} positions it will check before you commit anything. A real verifier must never do this.`,
  inputHint: INPUT_HINT,
  apiHint: API_ANNOUNCED,
  metric: { kind: 'forgery', explanation: SUCCESS },
  card: {
    construction: CONSTRUCTION,
    game: 'Commit a trace that is not 1, 1, 2, 3, 5, 8, 13, 21, then three layers, and return the final layer. You win when the verifier finds no mistake at the 8 positions it announced.',
    budget: `oracle.info() is free, up to ${INFO_LIMIT} calls. Then commit_trace once and commit_layer three times: ${BUDGETS['announced-queries']} counted calls. You get one answer per game.`,
    predict:
      'Before you run anything: the composition values of a broken trace do not lie on a polynomial of low degree, so they do not fold into equal final values. Where does the verifier compare layer 0 with them? Then decide how often you can win: never, sometimes or always.',
    notes: [
      'A position can appear twice in the list.',
      'The game uses the lab’s own Merkle tree, Fiat–Shamir rule, composition and fold.',
    ],
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: announcedStarter, apiHint: API_ANNOUNCED },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: announcedSolution,
    title: 'Make layer 0 right exactly where the verifier looks',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      'A polynomial of degree below 8 can pass through any 8 points. The program takes the polynomial through the composition values at the announced positions and commits its values on all 64 points as layer 0. A polynomial of degree below 8 folds three times into one constant, so the final values are equal and every fold holds. At the announced positions layer 0 matches the composition values, so the verifier finds no mistake. Everywhere else layer 0 is wrong, but the verifier does not look there. The lab’s own verifier takes its positions from your commitments with Fiat–Shamir. It learns them only after you have committed, and it almost always rejects the same proof.',
  },
  createGame: () => createBrokenTraceChallenge('announced-queries'),
};

export const freshQueries: StudentExercise<bigint[]> = {
  id: 'stark-fresh-queries',
  label: 'The verifier chooses after you commit',
  description:
    'Now the verifier draws its positions at random, after your program has returned. You choose how many positions it checks.',
  inputHint: INPUT_HINT,
  apiHint: API_FRESH,
  metric: { kind: 'forgery', explanation: SUCCESS },
  card: {
    construction: CONSTRUCTION,
    game: `The same proof, but the verifier draws q positions, each one from 0 to 63 at random, only after your answer has arrived. You choose q from 1 to ${MAX_QUERIES}. You win when the verifier finds no mistake at any of them.`,
    budget: `oracle.info() is free, up to ${INFO_LIMIT} calls. Then choose_queries once, commit_trace once and commit_layer three times: ${BUDGETS['fresh-queries']} counted calls. You get one answer per game.`,
    predict:
      'Before you run: at how many of the 64 positions can your layer 0 match the composition values while every fold still holds? From that number, work out the success rate for q = 1, 2 and 8. Type the rate for your q into “My predicted success rate”.',
    notes: [
      'The q positions are drawn independently, so a position can be drawn twice. For q = 8 the lab’s own verifier checks the same number of positions.',
      'Exhibit 04 computes rate^queries, here (1/8)^q, as the capacity-model query term and calls it a heuristic, not a proven bound. Compare your measured rate with it.',
    ],
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: freshStarter, apiHint: API_FRESH },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: freshSolution,
    title: 'Be right at 8 of the 64 positions, and hope',
    prediction: 'With q = 1, about 12.5% of fresh games are won, so about 25 of 200. With q = 2, about 1.6%. With q = 8, about 1 in 16.8 million.',
    explanation:
      'The program commits the polynomial of degree below 8 through the composition values at 8 positions of its own choice. It cannot know where the verifier will look, so any 8 positions are as good as any others. Every fold holds, and layer 0 matches the composition values at exactly 8 of the 64 positions. Each checked position lands on one of them with chance 8/64 = 1/8. The q positions are drawn independently, so the proof passes with chance (1/8)^q. Cheating in a later layer gives the same share: 4 of 32 values, 2 of 16, or one of the 8 final values repeated. More positions make this cheat fail faster, and the lab’s own verifier checks 8. This measures one cheating program on this toy, and better programs exist. Each folding challenge comes from your own commitments. So a program can change the value at one spare position of layer 0 again and again, until the first challenge happens to put 5 folded values on a polynomial of degree below 4. In one test this took 11,589 tries and gave 10 passing positions of 64 instead of 8. So (1/8)^q is the rate of this program, not a limit for every program.',
  },
  createGame: () => createBrokenTraceChallenge('fresh-queries'),
};

export function mountStarkTowerChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [announcedQueries, freshQueries],
    kind: 'Forge',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Make the toy STARK verifier accept a trace that breaks the rules, and measure how often this works.',
    intro:
      'In Exhibit 05 the verifier rejected a broken trace, because its eight final values differed. Now you write the prover yourself in Python. The verifier never reads everything you commit: it checks only a few positions. Find out what a cheating prover can do with that, and how often it gets through.',
    rules:
      `Every game starts a new verifier. You send a trace of ${TRACE_LENGTH} numbers that differs from the valid Fibonacci trace, three FRI layers and the final layer. You win when the final values are all equal and, at every position the verifier checks, layer 0 matches the composition value of your trace and every fold matches your next layer. In the first exercise the verifier names its ${ANNOUNCED_QUERIES} positions before you commit. In the second you choose how many positions it checks, from 1 to ${MAX_QUERIES}, and it draws them only after your program has returned. An exception, a broken rule of the game or a timeout stops the run as an error. It is never counted as a win.`,
    runtimeHint:
      'Every game starts your program again from the beginning. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'This lists the oracle calls of the last game: what your program sent and what came back. In the second exercise the verifier’s positions do not appear here, because they are drawn after your program has returned.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Run the starter of the first exercise. Explain with Exhibit 03 why the verifier rejects it.',
        'Make the verifier accept a broken trace in the first exercise. Explain why the announced positions make this possible.',
        'In the second exercise, predict the success rate for q = 1 and for q = 2. Run 200 games for each and check whether your prediction lies inside the Wilson interval.',
        'Use 8 other positions, or cheat in a later layer instead. Explain why the predicted rate stays the same.',
        'How many positions must the verifier check to push this cheat below one in a million? Calculate it, and compare it with the 8 positions of the lab’s own verifier.',
      ],
      handIn: 'Hand in your two programs, the exported results with your predictions, and your answers to steps 2, 4 and 5.',
    },
    defaultTrials: 10,
    maxTrials: 400,
    pythonKit: { href: 'stark-tower-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'stark-tower-challenge.json',
    onMount: (mounted) => {
      // The shared quick reference says that forge() returns a message and a tag. In this lab it returns a list.
      for (const item of mounted.querySelectorAll('#student-python-reference li')) {
        const text = item.textContent ?? '';
        if (text.includes('return annotation')) item.innerHTML = QUICK_REFERENCE;
        else if (text.includes('byte format on the card')) item.remove();
      }
    },
  });
}
