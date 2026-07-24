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
  /** Current allegiance: -1 = one faction, 0 = uncommitted, 1 = the other. */
  loyalty: -1 | 0 | 1;
  /** Passive action-gate flags — a scene reads these to pick its variant. */
  flags: Record<string, boolean>;
  /** Post an in-fiction mail. */
  mail: (m: { from: string; subject: string; body: string }) => void;
  /** Push a news-ticker headline (player-caused = false — this is the world). */
  news: (headline: string) => void;
  /** Apply persistent heat — a beat's mechanical consequence (e.g. a dead-man). */
  heat: (n: number) => void;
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
    next: [{ act: 2, scene: 1, delay: 260, spread: 120 }],
  },
  '2.1': {
    title: 'Recruitment',
    // Branches on the player's allegiance — the "we noticed you" variant if they
    // have already thrown in with a side, a two-way tease if still uncommitted.
    run: (api) => {
      if (api.loyalty === -1) {
        api.mail({
          from: 'HELIX Acquisitions',
          subject: 'we saw what you did',
          body:
            "you've been running our contracts. good. we protect our own, and PHANTOM is a HELIX problem now.\n\nkeep the offshore boxes warm. we'll be in touch when it matters.",
        });
      } else if (api.loyalty === 1) {
        api.mail({
          from: 'VANCE Strategy',
          subject: 'a mutual interest',
          body:
            "your record speaks for itself, and it speaks VANCE. the phantom node on your gateway is leverage — ours, now.\n\nstay useful. the season turns soon.",
        });
      } else {
        api.mail({
          from: 'SHARD',
          subject: 'two envelopes',
          body:
            "HELIX and VANCE are both circling your gateway. neither will say why. take a contract from one and you've chosen — that's how it works down here.\n\npick a side. or don't, and watch them pick for you.",
        });
      }
    },
    next: [{ act: 2, scene: 2, delay: 300, spread: 120 }],
  },
  '2.2': {
    title: 'The season turns',
    // NPC fallback: if you never committed, a rival forces the issue and the
    // arc resolves around you — you read about it rather than drive it.
    run: (api) => {
      if (api.loyalty === 0) {
        api.news('Rival operator moves on the phantom node as the offshore war escalates');
        api.mail({
          from: 'ECHO_3',
          subject: 'you sat it out',
          body:
            "while you were deciding, someone else made a move on PHANTOM. the season's turning without you.\n\nnot too late to matter. but the wire remembers who showed up.",
        });
      } else {
        api.mail({
          from: '[unsigned]',
          subject: 'the switch',
          body:
            "your side is committed, so hear this: the previous owner left a dead-man's switch wired into their old backdoor. if it trips, everything they knew goes public — and your name is in it.\n\nride their own backdoor back in and kill it before it fires.",
        });
      }
    },
    next: [{ act: 2, scene: 3, delay: 360, spread: 140 }],
  },
  '2.3': {
    title: "The previous owner's insurance",
    // Dead-man's switch: defused if you rode the previous owner's own backdoor
    // (usedBackdoor flag); otherwise it fires — heat + a public leak.
    run: (api) => {
      if (api.flags.usedBackdoor) {
        api.mail({
          from: 'ECHO_3',
          subject: 're: the switch',
          body:
            "you rode their backdoor in and cut the dead-man before it tripped. clean. the previous owner would've been impressed, if they were still around to be.",
        });
      } else {
        api.news("Anonymous data dump exposes an offshore hacker network — a dead operator's 'insurance' goes public");
        api.mail({
          from: 'ECHO_3',
          subject: 're: the switch',
          body:
            "it tripped. the dead-man dumped everything the previous owner had — and your handle was in the ledger. lie low. this one leaves a mark.",
        });
        api.heat(20);
      }
    },
  },
};
