import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';

/**
 * Windows are singletons per app, so closing one and reopening it from the
 * launcher should restore the size and position you left it at — not snap back
 * to the centred default. Geometry is remembered per app in `windowPrefs`,
 * written on move/resize and read by `openWindow`. (In the node test env there
 * is no DOM, so the viewport clamp is a no-op and coordinates pass through
 * unchanged — which is exactly what makes these assertions deterministic.)
 */
describe('window prefs — remembered size/position per app', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  const g = () => useGameStore.getState();

  it('restores a moved + resized window when the app is reopened', () => {
    const id = g().openWindow('terminal', 'console.exe');
    g().moveWindow(id, 640, 360);
    g().resizeWindow(id, 900, 500);
    g().closeWindow(id);
    expect(g().windows.find((w) => w.app === 'terminal')).toBeUndefined();

    const id2 = g().openWindow('terminal', 'console.exe');
    const win = g().windows.find((w) => w.id === id2)!;
    expect(win.x).toBe(640);
    expect(win.y).toBe(360);
    expect(win.width).toBe(900);
    expect(win.height).toBe(500);
  });

  it('records geometry on move and on resize independently', () => {
    const id = g().openWindow('vault', 'vault.exe');
    g().moveWindow(id, 300, 200);
    expect(g().windowPrefs.vault).toMatchObject({ x: 300, y: 200 });
    g().resizeWindow(id, 720, 480);
    expect(g().windowPrefs.vault).toMatchObject({
      x: 300,
      y: 200,
      width: 720,
      height: 480,
    });
  });

  it('lets an explicit caller (e.g. the boot cockpit) override the remembered geometry', () => {
    const id = g().openWindow('netmap', 'netmap.exe');
    g().moveWindow(id, 500, 500);
    g().closeWindow(id);

    const id2 = g().openWindow('netmap', 'netmap.exe', {
      x: 10,
      y: 20,
      width: 300,
      height: 200,
    });
    const win = g().windows.find((w) => w.id === id2)!;
    expect([win.x, win.y, win.width, win.height]).toEqual([10, 20, 300, 200]);
  });

  it('clears prefs on hardReset, so a fresh identity starts on the stock layout', () => {
    const id = g().openWindow('terminal', 'console.exe');
    g().resizeWindow(id, 900, 500);
    expect(g().windowPrefs.terminal).toBeDefined();

    g().hardReset();
    expect(g().windowPrefs).toEqual({});
  });
});
