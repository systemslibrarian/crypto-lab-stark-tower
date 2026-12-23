import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const program = (path: string): string =>
  readFileSync(new URL(`../python/${path}`, import.meta.url), 'utf8');

/* ---------- This lab ---------- */

const LAB = {
  kind: 'Forge',
  level: 'Advanced',
  kit: 'stark-tower-python-kit.zip',
  reading: '#further-reading',
  readingItems: 6,
  define: 'def forge(oracle) -> list:',
  /** Programs that break a rule of the game, and words the error must contain. */
  misuse: [
    { body: 'return oracle.info("positions")', says: /Call oracle\.info\(\) with nothing between the parentheses/ },
    { body: 'return [oracle.info() for _ in range(9)]', says: /at most 8 calls/ },
    { body: 'return "final"', says: /must return the final layer: a list of 8 whole numbers from 0 to 3221225472/ },
    { body: 'return [3221225473] * 8', says: /The final layer must contain whole numbers from 0 to 3221225472 only/ },
    {
      body: 'c = oracle.commit_trace([1, 1, 2, 3, 5, 9, 13, 21])["composition"]; [oracle.commit_layer(c[:64 >> r]) for r in range(4)]',
      says: /Over budget: this game allows 4 oracle calls/,
    },
    {
      body: 'oracle.commit_trace([1, 1, 2, 3, 5, 9, 13, 21]); return [1] * 8',
      says: /Commit the trace and all 3 layers before you return the final layer/,
    },
  ],
};

const ANNOUNCED_SOLUTION = program('solutions/announced_queries.py');

/**
 * The control interpolates through positions 0 to 7 instead of the announced ones. It wins only when all 8 announced
 * positions are among them: (1/8)^8, about 6 in 100 million per game. The starter's final values always differ.
 */
const EXERCISES = [
  {
    id: 'stark-announced-queries',
    starter: program('starters/announced_queries.py'),
    solution: ANNOUNCED_SOLUTION,
    control: ANNOUNCED_SOLUTION.replace('chosen = sorted(set(info["positions"]))', 'chosen = list(range(8))'),
    controlSays: 'Layer 0 does not match your trace',
  },
];

/** In the second exercise the worked program wins only at the predicted rate, so the shared loop does not fit it. */
const FRESH = {
  id: 'stark-fresh-queries',
  starter: program('starters/fresh_queries.py'),
  solution: program('solutions/fresh_queries.py'),
  /** The lab's own verifier checks 8 positions: (1/8)^8 per game. */
  eight: program('solutions/fresh_queries.py').replace('QUERIES = 1 ', 'QUERIES = 8 '),
  /** Layer 0 is still of low degree, but it agrees with the composition values nowhere. */
  nowhere: program('solutions/fresh_queries.py').replace('[composition[j] for j in chosen]', '[0 for j in chosen]'),
};

/** The page header stays at the top of the window, so the panel must start below it, near the top. */
async function expectLanding(page: Page): Promise<void> {
  const space = () => page.evaluate(() =>
    document.querySelector('#challenge')!.getBoundingClientRect().top
      - document.querySelector('.cl-topbar')!.getBoundingClientRect().bottom);
  await expect.poll(space).toBeLessThan(60);
  expect(await space()).toBeGreaterThanOrEqual(0);
}

test.describe('Python Challenge in this lab', () => {
  test.describe.configure({ timeout: 300_000 });

  test('when the verifier chooses after the answer, the cheat wins at the predicted rate', async ({ page }) => {
    expect(EXERCISES[0]!.control).not.toBe(EXERCISES[0]!.solution);
    expect(FRESH.eight).not.toBe(FRESH.solution);
    expect(FRESH.nowhere).not.toBe(FRESH.solution);

    await page.goto('./#challenge');
    await page.locator('#student-exercise').selectOption(FRESH.id);
    await expect(page.locator('#student-code')).toHaveValue(FRESH.starter);
    expect(FRESH.starter).toContain(LAB.define);
    expect(await wins(page, FRESH.starter)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('The final values differ');
    expect(await wins(page, FRESH.nowhere, 20)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('Layer 0 does not match your trace');

    // 200 games with one position: 25 wins expected. A correct page has fewer than 6 or more than 52 wins
    // in about 5 of 10 million runs (exact binomial sums).
    await page.locator('#student-prediction').fill('12.5');
    const one = await wins(page, FRESH.solution, 200);
    expect(one).toBeGreaterThanOrEqual(6);
    expect(one).toBeLessThanOrEqual(52);
    await expect(page.locator('#student-comparison')).toContainText('Your predicted success: 12.50%');
    await expect(page.locator('#student-interval')).toContainText('Wilson 95% interval for success');
    // 50 games with the 8 positions of the lab's own verifier: any win has chance 3 in a million.
    expect(await wins(page, FRESH.eight, 50)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('Layer 0 does not match your trace');

    // The program of the first exercise does not choose a number of positions, and this verifier announces none.
    await expectError(page, ANNOUNCED_SOLUTION, 'Call oracle.choose_queries(q) before oracle.commit_trace(trace).');
    await expectError(page, `${LAB.define}\n    oracle.choose_queries(9)\n`, 'oracle.choose_queries(q) takes one whole number from 1 to 8.');
    await expectError(page, `${LAB.define}\n    oracle.choose_queries(2); oracle.choose_queries(2)\n`, 'You already chose the number of positions in this game.');

    await page.locator('#student-worked summary').click();
    await expect(page.locator('#student-worked-code')).toHaveText(FRESH.solution);
  });

  test('the quick reference says that forge returns the final layer', async ({ page }) => {
    await page.goto('./#challenge');
    const reference = page.locator('#student-python-reference');
    await reference.locator('summary').click();
    await expect(reference.locator('li').first()).toContainText('forge(oracle) returns the final layer: a list of 8 whole numbers');
    await expect(reference).not.toContainText('return m, t');
    await expect(reference).not.toContainText('returns bytes');
  });

  test('a student’s program survives every use of the exhibits', async ({ page }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill('# my own program');
    await page.locator('#air-tamper').click();
    await page.locator('#q-tamper').click();
    await page.locator('#fri-trace-tamper').check();
    await expect(page.locator('#fri-verdict')).toContainText('FINAL-CODE MEMBERSHIP FAILED');
    await page.locator('#e2e-corrupt').click();
    await expect(page.locator('#e2e-status')).toContainText('TAMPERED trace', { timeout: 60_000 });
    await page.locator('#e2e-verify').click();
    await expect(page.locator('#e2e-status')).toContainText('REJECTED', { timeout: 60_000 });
    await page.locator('#zk-run').click();
    await expect(page.locator('#student-code')).toHaveValue('# my own program');
  });

  test('a direct link and a share link land on the panel, below the page header', async ({ page, context }) => {
    await page.goto('./#challenge');
    await expectLanding(page);
    await page.locator('#student-share').click();
    const shared = await context.newPage();
    await shared.goto(await page.locator('#student-share-link').inputValue());
    await expect(shared).toHaveURL(/#share=/);
    await expectLanding(shared);
  });

  test('the menu of exhibits ends with a link to the Challenge', async ({ page }) => {
    await page.goto('.');
    // The exhibit strip ends with the Challenge. Its number is hidden from assistive technology, so the link is
    // named by its title alone.
    const last = page.locator('nav.exhibit-strip a.exhibit-strip-item').last();
    await expect(last).toHaveAccessibleName('Challenge');
    await expect(last.locator('.exhibit-strip-num')).toHaveText('07');
    await expect(last).toHaveAttribute('href', '#challenge');
    await last.click();
    await expect(page).toHaveURL(/#challenge$/);
    await expectLanding(page);
  });
});

/* ---------- The same in every lab ---------- */

const FIRST = EXERCISES[0]!;
const RUNTIME = { timeout: 120_000 };

/** Start a run and wait for that run, not an earlier one, to finish. */
async function run(page: Page, source: string, trials = 10): Promise<string> {
  const state = page.locator('#student-state');
  const previous = await state.getAttribute('data-run-id');
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(state).not.toHaveAttribute('data-run-id', previous ?? '', RUNTIME);
  await expect(state).toHaveAttribute('data-state', /^(complete|error)$/, RUNTIME);
  return (await state.getAttribute('data-state'))!;
}

async function wins(page: Page, source: string, trials = 10): Promise<number> {
  const state = await run(page, source, trials);
  expect(state, await page.locator('#student-state').innerText()).toBe('complete');
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

async function expectError(page: Page, source: string, says: string | RegExp): Promise<void> {
  expect(await run(page, source)).toBe('error');
  await expect(page.locator('#student-state')).toContainText(says);
  await expect(page.locator('#student-wins')).toHaveText('0');
}

test.describe('Python Challenge', () => {
  test.describe.configure({ timeout: 180_000 });

  test('the panel has the shared layout and loads no Python before the first run', async ({ page }) => {
    const runtimeRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) runtimeRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('#challenge h2').first()).toBeInViewport();
    await expect(page.locator('.challenge-kind')).toHaveText(LAB.kind);
    await expect(page.locator('.challenge-level')).toHaveText(LAB.level);
    // The panel stands after every exhibit and before the page's footer and its reading list.
    expect(await page.evaluate((reading) => {
      const panel = document.querySelector('#challenge')!;
      const before = (selector: string) =>
        Boolean(panel.compareDocumentPosition(document.querySelector(selector)!) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { count: document.querySelectorAll('#challenge').length, footer: before('footer'), reading: before(reading) };
    }, LAB.reading)).toEqual({ count: 1, footer: true, reading: true });
    // The reading list keeps every entry that it had. Later additions are welcome.
    expect(await page.locator(`${LAB.reading} li`).count()).toBeGreaterThanOrEqual(LAB.readingItems);
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.10.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);

    for (const exercise of EXERCISES) {
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      await expect(page.locator('#student-code')).toHaveValue(exercise.starter);
      expect(exercise.starter).toContain(LAB.define);
    }
    const kit = page.locator('#student-python-kit a');
    await expect(kit).toHaveAttribute('href', LAB.kit);
    const file = await page.request.get(new URL(LAB.kit, page.url()).href);
    expect(file.status()).toBe(200);
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK');
    expect(runtimeRequests).toEqual([]);
  });

  test('earlier Challenge links open the same panel', async ({ page }) => {
    for (const anchor of ['student-adversary', 'attack-challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#challenge h2').first()).toBeInViewport();
    }
    await page.evaluate(() => { location.hash = '#attack-challenge'; });
    await expect(page).toHaveURL(/#challenge$/);
  });

  for (const exercise of EXERCISES) {
    test(`${exercise.id}: the solution wins every game, the starter and the control win none`, async ({ page }) => {
      await page.goto('./#challenge');
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      expect(await wins(page, exercise.starter)).toBe(0);
      expect(await wins(page, exercise.control)).toBe(0);
      await expect(page.locator('#student-trial')).toContainText(exercise.controlSays);
      expect(await wins(page, exercise.solution)).toBe(10);
      await expect(page.locator('#student-success')).toHaveText(/100/);

      // The solution on the page is the program that was just measured.
      await page.locator('#student-worked summary').click();
      await expect(page.locator('#student-worked-code')).toHaveText(exercise.solution);
      await page.locator('#student-load-worked').click();
      await expect(page.locator('#student-code')).toHaveValue(exercise.solution);
    });
  }

  test('a result stays until the program really changes, and every run is new', async ({ page }) => {
    await page.goto('./#challenge');
    const state = page.locator('#student-state');
    expect(await wins(page, FIRST.solution)).toBe(10);
    const first = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(state).toHaveAttribute('data-state', 'complete');
    await expect(state).toHaveAttribute('data-run-id', first);

    await page.locator('#student-code').fill(`${FIRST.solution}\n# a real change\n`);
    await expect(state).toHaveAttribute('data-state', 'retired');
    await expect(state).toContainText('Run again');

    await page.locator('#student-run').click();
    await expect(state).not.toHaveAttribute('data-run-id', first);
    const second = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-run').dispatchEvent('click');
    await expect(state).toHaveAttribute('data-state', 'complete', RUNTIME);
    await expect(state).toHaveAttribute('data-run-id', second);
  });

  test('breaking a rule of the game is an error, never a win, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    for (const { body, says } of LAB.misuse) {
      await expectError(page, `${LAB.define}\n    ${body}\n`, says);
    }
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('exceptions, missing answers and endless loops are named, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    await expectError(page, `${LAB.define}\n    raise RuntimeError("student marker")\n`, 'student marker');
    await expectError(page, `${LAB.define}\n    pass\n`, 'finished without returning anything');
    await expectError(page, `${LAB.define}\n    while True:\n        pass\n`, 'exceeded its 4000 ms time limit');
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('when Python cannot load, the page says so and still offers the kit', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.abort());
    await page.goto('./#challenge');
    await expectError(page, FIRST.solution, 'Python could not be loaded');
    await expect(page.locator('#student-python-kit a')).toBeVisible();
  });

  test('shared links carry the program without running it, and bad links are refused', async ({ page, context }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(FIRST.control);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').evaluate((node) =>
      (node as HTMLInputElement).value || (node as HTMLAnchorElement).href || node.textContent || '',
    );
    expect(link).toContain('#share=');

    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${FIRST.control}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
    await expect(page.locator('#student-share-link')).toBeHidden();

    for (const [url, opened] of [[link, true], [`${page.url().split('#')[0]}#share=not-really-base64!!`, false]] as const) {
      const other = await context.newPage();
      const requested: string[] = [];
      other.on('request', (request) => requested.push(request.url()));
      await other.goto(url);
      if (opened) await expect(other.locator('#student-code')).toHaveValue(FIRST.control);
      else await expect(other.locator('#student-share-status')).toContainText('damaged');
      await expect(other.locator('#student-completed')).toHaveText('0');
      expect(requested.some((request) => request.includes('/pyodide/'))).toBe(false);
      await other.close();
    }
  });

  for (const [name, width] of [['desktop', 1280], ['phone', 380], ['small phone', 320]] as const) {
    test(`the finished panel passes axe and fits a ${name} screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./#challenge');
      expect(await wins(page, FIRST.solution)).toBe(10);
      await page.locator('#student-worked summary').click();
      const results = await new AxeBuilder({ page }).include('#challenge').include(LAB.reading).analyze();
      expect(results.violations).toEqual([]);
      const tooWide = await page.locator(`#challenge, ${LAB.reading}`).evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.id),
      );
      expect(tooWide).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
