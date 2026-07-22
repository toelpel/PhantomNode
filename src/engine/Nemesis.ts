import { useNemesisStore } from '../store/nemesisStore';
import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';
import { getServerById } from '../data/servers';

/**
 * GHOST_7 — multi-stage adversarial NPC. She gets noisier with every hack.
 *
 * Ladder (observedHacks):
 *   • 3  → first contact mail commenting on your route pattern.
 *   • 7  → mockery mail — calls your style boring.
 *   • 12 → first counter-strike: disable a tool for N ticks (scales with hostility).
 *   • 18 → "I'm bored of you" — a follow-up tool disable + flavour.
 *   • 25 → endgame mail unlocking the implication for the S1 finale.
 *
 * The ladder is one-way: stages are sticky.
 */

interface LadderStage {
  threshold: number;
  flag: keyof Pick<
    ReturnType<typeof useNemesisStore.getState>,
    'contacted' | 'retaliated' | 'mockedAt7' | 'patchedAt18' | 'endgameAt25'
  >;
  fire: () => void;
}

const STAGES: LadderStage[] = [
  {
    threshold: 3,
    flag: 'contacted',
    fire: () => firstContact(),
  },
  {
    threshold: 7,
    flag: 'mockedAt7',
    fire: () => mockery(),
  },
  {
    threshold: 12,
    flag: 'retaliated',
    fire: () => firstStrike(),
  },
  {
    threshold: 18,
    flag: 'patchedAt18',
    fire: () => secondStrike(),
  },
  {
    threshold: 25,
    flag: 'endgameAt25',
    fire: () => endgameHook(),
  },
];

export function notifyNemesis(route: string[], maskedHops: string[] = []) {
  const nemesis = useNemesisStore.getState();
  nemesis.observeHack(route, maskedHops);
  const s = useNemesisStore.getState();
  for (const stage of STAGES) {
    if (s.observedHacks >= stage.threshold && !s[stage.flag]) {
      stage.fire();
      useNemesisStore.getState().setStage(stage.flag);
    }
  }
}

function topHopNames(n: number): string[] {
  return useNemesisStore
    .getState()
    .topHops(n)
    .map((id) => getServerById(id)?.name ?? id)
    .filter(Boolean);
}

function firstContact() {
  const names = topHopNames(2);
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 'you always pivot through ' + (names[0] ?? 'the same hops'),
    body: `you don't see me yet. that's fine.

you pivot through ${names.join(' and ')} on every job. it's a tell. i could draw your route blindfolded.

i'm not turning you in. i'm just bored. mix it up before i lose interest.

— G_7`,
    read: false,
    faction: 'neutral',
  });
  useUIStore.getState().pushToast({
    kind: 'event',
    title: 'GHOST_7 noticed you',
    body: 'check your inbox.',
    ttl: 5500,
  });
}

function mockery() {
  const names = topHopNames(3);
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 'predictable',
    body: `seven jobs. same three hops: ${names.join(', ')}. you can do worse than predictable in this business but not much.

a friendly tip: the FSB traffic team has a heuristic for repeated bounce-route fingerprints. it ages slow. you have maybe twenty more jobs on this pattern before they pull you out of a database somewhere.

i still won't turn you in. i'm starting to think i should. — G_7`,
    read: false,
    faction: 'neutral',
  });
}

function firstStrike() {
  const sw = usePlayerStore.getState().software;
  if (sw.length === 0) return;
  const candidates = sw.filter(
    (x) =>
      x.category === 'password_cracker' || x.category === 'proxy_bypass',
  );
  const pick =
    candidates[Math.floor(Math.random() * Math.max(1, candidates.length))] ??
    sw[Math.floor(Math.random() * sw.length)]!;
  const tick = useGameStore.getState().clock.tick;
  const hostility = useNemesisStore.getState().hostility;
  const duration = 60 + Math.floor(hostility / 2); // 60..110 ticks
  useNemesisStore.getState().startCounter(pick.id, tick + duration);
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 'patched out your favourite tool',
    body: `i pushed a quiet update through your ${pick.name} package. it will eat its own keys for the next ${duration} ticks. think of it as a tap on the shoulder.

your next move tells me whether you adapt or you panic. — G_7`,
    read: false,
    faction: 'neutral',
  });
  useUIStore.getState().pushToast({
    kind: 'warning',
    title: 'COUNTER-HACK',
    body: `${pick.name} disabled for ${duration} ticks by GHOST_7`,
    ttl: 6000,
  });
  // She rips out any footholds you were coasting on — no more free re-entry.
  const burned = useNetworkStore.getState().closeAllBackdoors();
  if (burned > 0) {
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'FOOTHOLDS BURNED',
      body: `GHOST_7 pulled ${burned} of your implants — those hosts want the front door again.`,
      ttl: 6000,
    });
  }
}

function secondStrike() {
  const sw = usePlayerStore.getState().software;
  if (sw.length === 0) return;
  // Picks a *different* tool than the first strike — preferring log_deleter
  // this time, which hits the disconnect phase, not the entry phase.
  const lastDisabled =
    useNemesisStore.getState().counterStrike.disabledSoftwareId;
  const candidates = sw.filter(
    (x) => x.category === 'log_deleter' && x.id !== lastDisabled,
  );
  const pick =
    candidates[0] ??
    sw.find((x) => x.id !== lastDisabled) ??
    sw[0]!;
  const tick = useGameStore.getState().clock.tick;
  useNemesisStore.getState().startCounter(pick.id, tick + 120);
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 'now your scrubber',
    body: `you didn't change anything. you kept pivoting through ${topHopNames(1)[0] ?? 'the same hop'}.

i poisoned your ${pick.name} this time. enjoy disconnecting with logs intact. you have 120 ticks before it self-heals. spend them well — clean a backup hop or eat the trace.

i'm done warning you. — G_7`,
    read: false,
    faction: 'neutral',
  });
  useUIStore.getState().pushToast({
    kind: 'warning',
    title: 'SCRUBBER DISABLED',
    body: `${pick.name} sabotaged · 120 ticks`,
    ttl: 6500,
  });
}

function endgameHook() {
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 're: the gateway you inherited',
    body: `25 hacks. i know who you are now. so do they.

your gateway used to belong to someone who was good at this. they were also good at making enemies. one of those enemies is on the FSB stack — the same stack you'll have to climb if you ever want to know the previous owner's name.

i can help. or i can finish them with you. choose carefully. the finale unlocks at rating 50 and the moment you pick a side (HELIX or VANCE — it doesn't matter which).

— G_7`,
    read: false,
    faction: 'neutral',
  });
}

/**
 * Hooked from gameStore.acceptMission — fires only when the S1 finale is taken.
 */
export function nemesisOnFinaleAccept() {
  if (useNemesisStore.getState().mockedFinale) return;
  useNemesisStore.getState().setStage('mockedFinale');
  useGameStore.getState().addMail({
    from: 'GHOST_7',
    subject: 'so you took it',
    body: `m-S1-finale. gov-fsb. of course you took it.

i'm not going to stop you. i'm going to watch.

if you make it out, scroll the loot to the last entry. there's a name there. take it to the [REDACTED] backdoor on darknet-void. i'll meet you there.

if you don't make it out — well. it was nice not knowing you.

— G_7`,
    read: false,
    faction: 'neutral',
  });
  useUIStore.getState().pushToast({
    kind: 'event',
    title: 'GHOST_7 is watching the finale',
    body: 'mail incoming',
    ttl: 5500,
  });
}

/** Called every tick — clears counter when timer expires. */
export function tickNemesis(currentTick: number) {
  const s = useNemesisStore.getState();
  if (!s.counterStrike.active) return;
  if (currentTick >= s.counterStrike.untilTick) {
    s.clearCounter();
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'TOOL RESTORED',
      body: 'GHOST_7 lifted the patch.',
      ttl: 3500,
    });
  }
}

export function disabledToolId(): string | null {
  const s = useNemesisStore.getState();
  return s.counterStrike.active ? s.counterStrike.disabledSoftwareId : null;
}
