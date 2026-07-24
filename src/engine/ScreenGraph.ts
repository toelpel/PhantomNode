import type { WorldServer } from '../types/network';

/**
 * A hacked host is a small graph of screens you navigate, not one flat scroll
 * (Uplink's remote systems). This pure model says which screens a given host
 * offers and which are locked — the ConnectionView renders it as a tab bar and
 * shows a locked door dimmed rather than hiding it (a visible goal). Pure, so it
 * unit-tests like components/os/layout.ts.
 */

export type ScreenId = 'files' | 'logs' | 'links' | 'admin';

export interface ScreenNode {
  id: ScreenId;
  label: string;
  /** A door you can see but can't open yet (rendered dimmed, not clickable). */
  locked: boolean;
}

export const ScreenGraph = {
  /** The screens a host surfaces, in tab order. */
  screensFor(server: Pick<WorldServer, 'recordDb' | 'connections'>): ScreenNode[] {
    const screens: ScreenNode[] = [
      // A registry host's "files" ARE its records — label it accordingly.
      { id: 'files', label: server.recordDb ? 'RECORDS' : 'FILES', locked: false },
      { id: 'logs', label: 'LOGS', locked: false },
    ];
    if (server.connections.length > 0) {
      screens.push({ id: 'links', label: 'LINKS', locked: false });
    }
    // Admin is the deepest room — the host's administrator (a real person in the
    // identity graph). Reachable once you're root/escalated (i.e. at access).
    screens.push({ id: 'admin', label: 'ADMIN', locked: false });
    return screens;
  },

  /** The default screen a connection opens on. */
  defaultScreen(): ScreenId {
    return 'files';
  },
};
