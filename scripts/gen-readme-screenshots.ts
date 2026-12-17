/**
 * Capture the screenshots the README shows (docs/screenshots/).
 *
 * Same approach as gen-manual-screenshots.ts: a real Chromium at the 1600×900
 * design reference, state driven through the app's live store singletons
 * (resolved off the resource list — a naked `import('/src/store/x.ts')` gets a
 * second, unrelated store instance). No timed minigame is played; the hack
 * shot enters its phase through `setPhase`, which is how CLAUDE.md documents
 * reaching in-hack UI from a script.
 *
 *   npm run dev              # in another shell
 *   tsx scripts/gen-readme-screenshots.ts
 */
import { chromium, type Page } from 'playwright';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const APP_URL = process.env.README_APP_URL ?? 'http://localhost:5173';
const OUT_DIR = path.resolve('docs/screenshots');
const VIEWPORT = { width: 1600, height: 900 } as const;

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('[browser]', m.text());
  });

  console.log(`→ ${APP_URL}`);
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await primeStores(page);
  await page.waitForTimeout(1500);

  // ── 1. power-on menu ──────────────────────────────────────────────────────
  await shoot(page, 'menu.png');

  // ── 2. the boot cockpit ───────────────────────────────────────────────────
  await page.evaluate(async () => {
    const g = await window.getStore('gameStore', 'useGameStore');
    g.getState().hardReset();
    g.getState().setAppScreen('playing');
  });
  await page.waitForTimeout(1500);
  await shoot(page, 'desktop.png');

  // ── 3. the netmap with a live bounce route to the first contract ─────────
  const missionId = await page.evaluate(async () => {
    const g = await window.getStore('gameStore', 'useGameStore');
    const n = await window.getStore('networkStore', 'useNetworkStore');
    type M = { id: string; accepted: boolean; completed: boolean; targetServerId: string };
    const known: string[] = n.getState().discoveredServerIds;
    const open = (g.getState().missions as M[]).filter((m) => !m.accepted && !m.completed);
    const mission = open.find((m) => known.includes(m.targetServerId)) ?? open[0]!;
    g.getState().acceptMission(mission.id);
    const st = n.getState();
    const hops = st.discoveredServerIds
      .filter((id: string) => id !== 'gateway' && id !== mission.targetServerId)
      .slice(0, 2);
    for (const id of [...hops, mission.targetServerId]) n.getState().selectServer(id);
    return mission.id as string;
  });
  await isolateAppLarge(page, 'netmap');
  await page.waitForTimeout(800);
  await shoot(page, 'netmap.png');

  // ── 4. mid-breach: the proxy cipher under a live trace ───────────────────
  await page.evaluate(async (id) => {
    const g = await window.getStore('gameStore', 'useGameStore');
    const n = await window.getStore('networkStore', 'useNetworkStore');
    n.getState().startHack(id, g.getState().clock.tick);
    n.getState().setPhase('proxies');
  }, missionId);
  await page.waitForTimeout(2500);
  await shoot(page, 'hack.png');
  await page.evaluate(async () => {
    const n = await window.getStore('networkStore', 'useNetworkStore');
    n.getState().abandonHack();
  });
  await page.waitForTimeout(800);

  // ── 5. terminal ──────────────────────────────────────────────────────────
  await isolateAppLarge(page, 'terminal');
  await page.waitForTimeout(400);
  for (const cmd of ['help', 'ls', 'cat readme.txt']) {
    await page.keyboard.type(cmd, { delay: 15 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(600);
  await shoot(page, 'terminal.png');

  await browser.close();
  console.log('done.');
}

async function isolateAppLarge(page: Page, app: string) {
  await page.evaluate(async (name) => {
    const useGameStore = await window.getStore('gameStore', 'useGameStore');
    const g = useGameStore.getState();
    for (const w of [...g.windows]) g.closeWindow(w.id);
    g.openWindow(name, `${name}.exe`, {
      id: `${name}-readme`,
      x: 40,
      y: 44,
      width: 1240,
      height: 780,
    });
    useGameStore.getState().focusWindow(`${name}-readme`);
  }, app);
  await page.waitForTimeout(250);
}

async function primeStores(page: Page) {
  await page.waitForFunction(
    () => (document.querySelector('#root')?.children.length ?? 0) > 0,
  );
  await page.evaluate(async () => {
    window.getStore = async (moduleTail: string, exportName: string) => {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const hit = entries.find((e) => e.name.includes(`/src/store/${moduleTail}`));
      if (!hit) throw new Error(`store not loaded: ${moduleTail}`);
      const mod = await import(/* @vite-ignore */ hit.name);
      return mod[exportName];
    };
  });
}

async function shoot(page: Page, file: string) {
  await page.screenshot({ path: path.join(OUT_DIR, file), fullPage: false, type: 'png' });
  console.log(`  ${file}`);
}

declare global {
  interface Window {
    getStore: (moduleTail: string, exportName: string) => Promise<any>;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
