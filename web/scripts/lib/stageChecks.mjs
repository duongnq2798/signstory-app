// What a smoke can measure on a screen with a clip stage. It returns numbers and true or false, and prints nothing.

const sizes = (list) => list.map(([width, height]) => ({ width, height }));
export const SIZES = sizes([[1366, 633], [1440, 789], [810, 1080], [390, 664]]);
const LAPTOPS = sizes([[1366, 633], [1280, 577]]);
/** Two laptops at 400% zoom. */
const ZOOMED = sizes([[320, 256], [341, 158]]);

const named = (page, name) => page.getByRole('button', { name, exact: true });
const video = (page) => page.locator('video');

/** The part of the picture, from 0 to 1, that is inside the window with nothing on top of it. */
export const pictureInView = (page) => video(page).evaluate((v) => {
  const POINTS = 20;
  const box = v.getBoundingClientRect();
  let seen = 0;
  for (let x = 0.5; x < POINTS; x++) {
    for (let y = 0.5; y < POINTS; y++) {
      if (document.elementFromPoint(box.left + (x / POINTS) * box.width, box.top + (y / POINTS) * box.height) === v) seen++;
    }
  }
  return seen / POINTS ** 2;
});

/** Can a person press every button of the stage on a laptop as soon as the screen is there? */
export async function stageFitsLaptops(page) {
  let fits = true;
  for (const size of LAPTOPS) {
    await page.setViewportSize(size);
    fits = await page.evaluate(() => {
      scrollTo(0, 0);
      return [...document.querySelectorAll('[data-stage] button')].every((b) => b.getBoundingClientRect().bottom <= innerHeight);
    }) && fits;
  }
  return fits;
}

/** The part of the window, from 0 to 1, that the stage takes at 400% zoom from a person who reads the last sentence. */
export async function windowTakenAtZoom(page) {
  let most = 0;
  for (const size of ZOOMED) {
    await page.setViewportSize(size);
    most = Math.max(most, await page.evaluate(() => {
      scrollTo(0, document.body.scrollHeight);
      return Math.max(0, document.querySelector('[data-stage]').getBoundingClientRect().bottom / innerHeight);
    }));
  }
  return most;
}

/** How many buttons have a name that another button on the screen has too. */
export async function sharedNames(page) {
  const names = [...(await page.locator('body').ariaSnapshot()).matchAll(/- button "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  if (names.length === 0) throw new Error('no buttons');
  return names.length - new Set(names).size;
}

/** Plays a page to its end. Returns the moment, in ms, where the video then stands. */
export async function playToEnd(page, n) {
  await named(page, `Play page ${n}`).click();
  await named(page, `Playing page ${n}`).waitFor();
  await named(page, `Play page ${n}`).waitFor({ timeout: 10_000 });
  return video(page).evaluate((v) => (v.paused ? v.currentTime * 1000 : NaN));
}

/** Asks for page `first`, and for page `second` while the video still seeks. Then watches the video until it stops. */
export const secondPlayInMidSeek = (page, first, second) => video(page).evaluate(async (v, names) => {
  const press = (name) => document.querySelector(`button[aria-label="${name}"]`).click();
  const midSeek = await new Promise((resolve) => {
    v.addEventListener('seeking', () => { resolve(v.seeking); press(names[1]); }, { once: true });
    press(names[0]);
  });
  let earliestMs = Infinity;
  while (v.paused ? earliestMs === Infinity : true) {
    await new Promise(requestAnimationFrame);
    if (!v.paused) earliestMs = Math.min(earliestMs, v.currentTime * 1000);
  }
  return { midSeek, earliestMs, stoppedMs: v.currentTime * 1000 };
}, [`Play page ${first}`, `Play page ${second}`]);

/** Plays a page with Repeat on, until it goes back. Returns between which moments it played, and where it began again. */
export const oneLap = (page, n) => video(page).evaluate(async (v, name) => {
  document.querySelector(`button[aria-label="${name}"]`).click();
  while (v.paused) await new Promise(requestAnimationFrame);
  let againMs;
  v.addEventListener('seeked', () => { againMs = v.currentTime * 1000; }, { once: true });
  let earliestMs = Infinity;
  let latestMs = 0;
  while (againMs === undefined) {
    if (!v.seeking) {
      earliestMs = Math.min(earliestMs, v.currentTime * 1000);
      latestMs = Math.max(latestMs, v.currentTime * 1000);
    }
    await new Promise(requestAnimationFrame);
  }
  return { earliestMs, latestMs, againMs };
}, `Play page ${n}`);

const focused = (page) => page.evaluate(() => {
  const at = document.activeElement;
  return at?.getAttribute('aria-label') ?? at?.textContent?.trim() ?? '';
});

/** Presses Tab until the button with this name has the focus. */
export async function tabTo(page, name) {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    if (await focused(page) === name) return true;
  }
  return false;
}

/** Moves the focus from one button of the pinned stage to the next. Returns how far the page jumps under it, in px. */
export async function jumpUnderStage(page) {
  await named(page, 'Slow').focus();
  const before = await page.evaluate(() => { scrollTo(0, 500); return scrollY; });
  await page.keyboard.press('Tab');
  return Math.abs((await page.evaluate(() => scrollY)) - before);
}

/** Walks through the whole screen with Tab and back again. Counts the stops that the pinned stage covers. */
export async function stopsBehindStage(page) {
  let stops = 0;
  let behind = 0;
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 300; i++) {
      await page.keyboard.press(key);
      const at = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return 'end';
        const stage = document.querySelector('video').closest('[data-stage]');
        if (stage.contains(el)) return 'stage';
        const box = el.getBoundingClientRect();
        const cover = stage.getBoundingClientRect();
        return box.top < cover.bottom && box.bottom > cover.top ? 'behind' : 'clear';
      });
      if (at === 'end') break;
      stops++;
      if (at === 'behind') behind++;
    }
  }
  return { stops, behind };
}
