/**
 * Season 1 — "Phantom Node" — beat catalog. Each scene fires its content and
 * declares its successor(s); PlotEngine + plotStore schedule and run them. Prose
 * lives here; the machinery is in the engine/store. This opening chain is the
 * cold open — the previous owner's ghost stirring in your gateway; the loyalty
 * fork, number-race finale and the migration of the existing S1 mail land in
 * later slices.
 */

export interface PlotApi {
  tick: number;
  /** Post an in-fiction mail. */
  mail: (m: { from: string; subject: string; body: string }) => void;
  /** Push a news-ticker headline (player-caused = false — this is the world). */
  news: (headline: string) => void;
}

export interface S1Next {
  act: number;
  scene: number;
  /** Ticks after this beat fires before the successor runs. */
  delay: number;
  /** Seeded jitter spread on top of the delay. */
  spread?: number;
}

export interface S1Scene {
  title: string;
  run: (api: PlotApi) => void;
  next?: S1Next[];
}

/** Where the arc begins, and how long after the trigger the first beat lands. */
export const S1_OPENING = { act: 1, scene: 1, delay: 60, spread: 40 };

export const S1_SCENES: Record<string, S1Scene> = {
  '1.1': {
    title: 'Static on the wire',
    run: (api) =>
      api.news(
        'Uplink monitors report anomalous gateway signatures propagating through offshore relays',
      ),
    next: [{ act: 1, scene: 2, delay: 150, spread: 60 }],
  },
  '1.2': {
    title: 'ECHO_3 notices',
    run: (api) =>
      api.mail({
        from: 'ECHO_3',
        subject: 'that box of yours',
        body:
          "your gateway keeps talking when you're not typing. i've seen the pattern before — the last operator who ran it was good, and then he wasn't.\n\nthe previous owner of your gateway left something behind. you will find out.\n\n— ECHO_3",
      }),
    next: [{ act: 1, scene: 3, delay: 220, spread: 90 }],
  },
  '1.3': {
    title: 'A fragment surfaces',
    run: (api) =>
      api.mail({
        from: '[unsigned]',
        subject: 're: the phantom node',
        body:
          "PHANTOM is still running on your hardware. i put it there — no, that's not right. someone did.\n\nwhen the offers start coming, and they will, remember: trust is a weakness. pick a side anyway. everyone does.\n\n(this message will not send twice.)",
      }),
    // The opening ends here; Act 2 (recruitment + the loyalty fork) is a later
    // slice. Leaving `next` unset closes the cold open cleanly.
  },
};
