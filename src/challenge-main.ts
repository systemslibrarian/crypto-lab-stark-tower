// Mounts the Student Challenge below the exhibits. It is a separate entry from main.ts, because
// scripts/test.mjs bundles main.ts with esbuild for the jsdom smoke test, and the Challenge
// imports the Python programs as raw text through Vite.
import { mountStarkTowerChallenge } from './student-challenge';

const OLD_LINKS = ['#student-adversary', '#attack-challenge'];

/** Three exhibits above draw part of themselves after asynchronous work. */
function exhibitsDrawn(): boolean {
  return Boolean(
    document.querySelector('#fri-viz svg')
      && document.querySelector('#zk-viz .zk-hist')
      && /\d/.test(document.getElementById('size-measured')?.textContent ?? ''),
  );
}

/** Wait until the page above has its final height, so that a link to the panel lands on it. */
async function exhibitsSettled(limitMs = 5_000): Promise<void> {
  const start = performance.now();
  while (!exhibitsDrawn() && performance.now() - start < limitMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const challenge = document.getElementById('challenge');
if (challenge) {
  void exhibitsSettled().then(() => {
    mountStarkTowerChallenge(challenge);

    // Earlier Challenge links in the Crypto Lab catalog used these two names.
    const openLinks = (): void => {
      if (OLD_LINKS.includes(location.hash)) {
        history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
      }
      if (location.hash === '#challenge') challenge.scrollIntoView({ block: 'start' });
    };
    openLinks();
    window.addEventListener('hashchange', openLinks);
  });
}
