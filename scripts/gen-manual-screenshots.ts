/**
 * Capture the four screenshots the Field Manual embeds.
 *
 * Boots the app in a real Chromium at 1600×900 (the design reference — this is
 * what `useScreenZoom` targets, so a shot taken at that viewport carries no
 * zoom scaling and matches the layout tests). For each shot, seeds a fresh
 * identity via the StartMenu, then drives the shell into the state the manual
 * wants to show — no scripted hacks, so nothing timed-and-flaky.
 *
 * Reaches into the app's live store singletons by resolving their module URL
 * from `performance.getEntriesByType('resource')` first (Vite adds a `?v=`
 * query; a naked `import('/src/store/x.ts')` gets a second, unrelated store —
 * the harness gotcha CLAUDE.md warns about).
 *
 *   npm run dev              # in another shell
 *   tsx scripts/gen-manual-screenshots.ts
 */
import { chromium } from 'playwright';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const APP_URL = process.env.MANUAL_APP_URL ?? 'http://localhost:5173';
const OUT_DIR = path.resolve('public/manual');
const VIEWPORT = { width: 1600, height: 900 } as const;

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce', // freeze the drifting substrate for legible shots
    colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('[browser]', m.text());
  });

  console.log(`→ ${APP_URL}`);
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });

  // Skip the boot sequence + land in the menu quickly. `appScreen` transitions
  // are driven by the game store; drive them directly rather than waiting for
  // wall-clock time to advance boot animations.
  await primeStores(page);

  // ── 1. desktop cockpit — the boot layout, unchanged ─────────────────────
  await startFreshRun(page);
  await page.waitForTimeout(600);
  await shoot(page, 'desktop.png');

  // ── 2. contracts — sole large window ────────────────────────────────────
  await isolateAppLarge(page, 'missions');
  await page.waitForTimeout(300);
  await shoot(page, 'contracts.png');

  // ── 3. netmap — big window, live route ──────────────────────────────────
  await isolateAppLarge(page, 'netmap');
  await buildDemoRoute(page);
  await page.waitForTimeout(600);
  await shoot(page, 'netmap.png');

  // ── 4. hardware manager ─────────────────────────────────────────────────
  await isolateAppLarge(page, 'hardware');
  await page.waitForTimeout(300);
  await shoot(page, 'hardware.png');

  // ── 5. market terminal (sparklines need history) ────────────────────────
  await isolateAppLarge(page, 'stocks');
  await page.evaluate(async () => {
    const g = await window.getStore('gameStore', 'useGameStore');
    for (let i = 0; i < 40; i++) g.getState().tick();
  });
  await page.waitForTimeout(300);
  await shoot(page, 'market.png');

  await browser.close();
  console.log('done.');
}

/**
 * Close every open window, then reopen one large so the shot is a portrait of
 * a single app rather than three windows tiled in the corners.
 */
async function isolateAppLarge(page: import('playwright').Page, app: string) {
  await page.evaluate(async (name) => {
    const useGameStore = await window.getStore('gameStore', 'useGameStore');
    const g = useGameStore.getState();
    for (const w of [...g.windows]) g.closeWindow(w.id);
    g.openWindow(name, `${name}.exe`, {
      id: `${name}-manual`,
      x: 40,
      y: 44,
      width: 1240,
      height: 780,
    });
    // Refresh so windowPrefs doesn't stomp the placement on next open.
    useGameStore.getState().focusWindow(`${name}-manual`);
  }, app);
  await page.waitForTimeout(220);
}

/** Load the store singletons via their Vite-served URL and expose helpers. */
async function primeStores(page: import('playwright').Page) {
  await page.waitForFunction(
    () => (document.querySelector('#root')?.children.length ?? 0) > 0,
  );
  await page.evaluate(async () => {
    // Resolve the real module URL for each store off the resource list — Vite
    // serves them under a versioned query, so a naked import path gets a
    // duplicate module instance and the store on screen never sees the update.
    window.getStore = async (moduleTail: string, exportName: string) => {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const hit = entries.find((e) =>
        e.name.includes(`/src/store/${moduleTail}`),
      );
      if (!hit) throw new Error(`store not loaded: ${moduleTail}`);
      const mod = await import(/* @vite-ignore */ hit.name);
      return mod[exportName];
    };
  });
}

async function startFreshRun(page: import('playwright').Page) {
  await page.evaluate(async () => {
    const useGameStore = await window.getStore('gameStore', 'useGameStore');
    // Deterministic seed for the shots — a fresh identity picks its own world
    // otherwise and the layout of the netmap would move between captures.
    useGameStore.getState().hardReset();
    useGameStore.getState().setAppScreen('playing');
  });
  await page.waitForTimeout(400);
}

async function buildDemoRoute(page: import('playwright').Page) {
  await page.evaluate(async () => {
    const useNetworkStore = await window.getStore('networkStore', 'useNetworkStore');
    const st = useNetworkStore.getState();
    // The gateway hop is a fixed id ('gateway'); route through the first three
    // discovered non-gateway servers by calling selectServer for each one.
    const hops = st.discoveredServerIds
      .filter((id: string) => id !== 'gateway')
      .slice(0, 3);
    for (const id of hops) st.selectServer(id);
  });
}

async function shoot(page: import('playwright').Page, file: string) {
  const out = path.join(OUT_DIR, file);
  await page.screenshot({ path: out, fullPage: false, type: 'png' });
  console.log(`  ${file}`);
}

// Extend the window type for the eval helpers.
declare global {
  interface Window {
    getStore: (moduleTail: string, exportName: string) => Promise<any>;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
