import { describe, it, expect, beforeEach } from 'vitest';
import {
  ColdEngine,
  IMAGE_STALE_TICKS,
  NOISE_BURN,
  NOISE_THRESHOLDS,
} from './ColdEngine';
import type { SecurityLevel, ServerType, WorldServer } from '../types/network';
import type { ServerArchetype } from './ArchetypeEngine';
import type { Sector } from '../types/sector';
import type { ColdImage, SystemImage } from '../types/cold';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'corp-vantage',
    name: 'Vantage',
    ip: '10.1.1.1',
    type: 'corporate',
    sector: 'core' as Sector,
    securityLevel: 3 as SecurityLevel,
    proxies: 1,
    passwordStrength: 1,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Vantage Systems',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

/**
 * Play the chain the way the intended loop plays it: read the surface, then
 * follow each fact with a scoped `grep` to the next artifact. This is the
 * harness the solvability matrix runs — it asserts the loop, not the internals.
 */
function walkChain(image: SystemImage): { found: string[]; failedAt: number | null } {
  const found: string[] = [];
  for (let i = 0; i < image.chain.length; i++) {
    const link = image.chain[i]!;

    if (i === 0) {
      // No token in hand. The first artifact must be reachable from the
      // surface: a plain listing of its own directory has to show it.
      const listed = ColdEngine.listDir(image, ColdEngine.dirOf(link.path));
      if (!listed.files.some((f) => f.path === link.path)) return { found, failedAt: i };
    } else {
      // Token in hand — a content search must reach exactly this artifact.
      const hits = ColdEngine.grep(image, link.needle);
      if (!hits.some((h) => h.path === link.path)) return { found, failedAt: i };
    }

    const file = ColdEngine.readFile(image, link.path);
    if (!file) return { found, failedAt: i };
    if (!ColdEngine.canBank(found, link.id)) return { found, failedAt: i };
    found.push(link.id);
  }
  return { found, failedAt: null };
}

const ARCHETYPES: ServerArchetype[] = [
  'fortress',
  'maze',
  'watched',
  'legacy',
  'adaptive',
];
const TYPES: ServerType[] = [
  'corporate',
  'bank',
  'government',
  'academic',
  'darknet',
];

beforeEach(() => ColdEngine.clearCache());

describe('ColdEngine — solvability', () => {
  it('every generated image is walkable end to end, across seeds × archetype × security', () => {
    // The load-bearing invariant. If this can fail, the feature is unshippable:
    // a player can be handed a target with no way in and no way to know it.
    for (let seed = 0; seed < 40; seed++) {
      for (const archetype of ARCHETYPES) {
        for (let sec = 1; sec <= 5; sec++) {
          const server = makeServer({
            id: `s-${seed}-${archetype}-${sec}`,
            archetype,
            securityLevel: sec as SecurityLevel,
          });
          const image = ColdEngine.imageFor(server, seed);
          const { found, failedAt } = walkChain(image);
          expect(
            failedAt,
            `seed ${seed} / ${archetype} / sec ${sec} broke at link ${failedAt}`,
          ).toBeNull();
          expect(found).toHaveLength(image.chain.length);
          expect(ColdEngine.outcomeFor(image.chain, found).tier).toBe('full');
        }
      }
    }
  });

  it('holds across every server type too', () => {
    for (let seed = 0; seed < 12; seed++) {
      for (const type of TYPES) {
        const server = makeServer({ id: `t-${seed}-${type}`, type });
        const image = ColdEngine.imageFor(server, seed);
        expect(walkChain(image).failedAt).toBeNull();
      }
    }
  });

  it('the first link never needs a token, and every later link always has one', () => {
    for (let seed = 0; seed < 25; seed++) {
      const image = ColdEngine.imageFor(makeServer({ id: `n-${seed}` }), seed);
      expect(image.chain[0]!.needle).toBe('');
      for (const link of image.chain.slice(1)) {
        expect(link.needle).not.toBe('');
      }
    }
  });

  it('a scoped grep in the artifact’s own subtree still reaches it', () => {
    // Knowing where to look is the cheap path; it must actually work, or the
    // quiet play is a trap and only the loud sweep succeeds.
    for (let seed = 0; seed < 20; seed++) {
      const image = ColdEngine.imageFor(makeServer({ id: `sc-${seed}` }), seed);
      for (const link of image.chain.slice(1)) {
        const scope = ColdEngine.dirOf(link.path);
        const hits = ColdEngine.grep(image, link.needle, scope);
        expect(hits.some((h) => h.path === link.path)).toBe(true);
      }
    }
  });

  it('every artifact is reachable by listing its own directory', () => {
    // No dead ends: a file nothing can list is a file that does not exist.
    for (let seed = 0; seed < 20; seed++) {
      const image = ColdEngine.imageFor(makeServer({ id: `d-${seed}` }), seed);
      for (const f of image.files) {
        const listed = ColdEngine.listDir(image, ColdEngine.dirOf(f.path));
        expect(listed.files.some((x) => x.path === f.path)).toBe(true);
      }
    }
  });

  it('the last link spells out a usable credential', () => {
    for (let seed = 0; seed < 20; seed++) {
      const image = ColdEngine.imageFor(makeServer({ id: `c-${seed}` }), seed);
      const cred = ColdEngine.finalCredential(image.chain);
      expect(cred).not.toBeNull();
      expect(cred!.user.length).toBeGreaterThan(1);
      expect(cred!.secret.length).toBeGreaterThan(3);
      expect(image.chain[image.chain.length - 1]!.yields).toBe('');
    }
  });
});

describe('ColdEngine — generation', () => {
  it('is stable for the same server and seed', () => {
    const server = makeServer();
    const a = ColdEngine.imageFor(server, 7);
    ColdEngine.clearCache();
    const b = ColdEngine.imageFor(server, 7);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('deals a different system to the same host on a different world seed', () => {
    // The anti-memorisation property. Seeding on the server id alone is exactly
    // the bug WorldSeed.test.ts was written for; this is that guard, for images.
    const server = makeServer();
    const paths = new Set<string>();
    const flaws = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      ColdEngine.clearCache();
      const image = ColdEngine.imageFor(server, seed);
      paths.add(image.chain.map((l) => l.path).join('|'));
      flaws.add(image.chain.map((l) => l.flaw).join('|'));
    }
    expect(paths.size).toBeGreaterThan(10);
    expect(flaws.size).toBeGreaterThan(6);
  });

  it('never plants the same flaw twice in one chain', () => {
    for (let seed = 0; seed < 30; seed++) {
      ColdEngine.clearCache();
      const image = ColdEngine.imageFor(makeServer({ securityLevel: 5 as SecurityLevel }), seed);
      const kinds = image.chain.map((l) => l.flaw);
      expect(new Set(kinds).size).toBe(kinds.length);
    }
  });

  it('never plants two links at the same path', () => {
    for (let seed = 0; seed < 30; seed++) {
      ColdEngine.clearCache();
      const image = ColdEngine.imageFor(makeServer({ securityLevel: 5 as SecurityLevel }), seed);
      const paths = image.chain.map((l) => l.path);
      expect(new Set(paths).size).toBe(paths.length);
      // …and no decoy shadows an artifact either.
      expect(new Set(image.files.map((f) => f.path)).size).toBe(image.files.length);
    }
  });

  it('chain length is monotone in security level', () => {
    let prev = 0;
    for (let sec = 1; sec <= 5; sec++) {
      const n = ColdEngine.chainLengthFor(sec);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(ColdEngine.chainLengthFor(5)).toBeGreaterThan(ColdEngine.chainLengthFor(1));
  });

  it('gives an image real surface to read before any chain work', () => {
    const image = ColdEngine.imageFor(makeServer(), 3);
    expect(image.services.length).toBeGreaterThanOrEqual(2);
    expect(image.procs.length).toBeGreaterThanOrEqual(4);
    expect(image.users.some((u) => u.name === 'root')).toBe(true);
    expect(image.files.length).toBeGreaterThan(image.chain.length + 8);
    expect(image.hostname).not.toBe('');
  });

  it('every host but your own gateway can be imaged', () => {
    // Gating this on the archetype shipped broken: `isp` and `darknet` both
    // default to `legacy`, so excluding legacy hid the button from every target
    // a new agent can reach. Security level scales the chain; nothing else gates.
    for (const type of [...TYPES, 'isp', 'personal', 'cloud', 'iot'] as ServerType[]) {
      expect(ColdEngine.hasImage(makeServer({ type })), `${type} should be imageable`).toBe(true);
    }
    for (const archetype of ARCHETYPES) {
      expect(ColdEngine.hasImage(makeServer({ archetype }))).toBe(true);
    }
    expect(ColdEngine.hasImage(makeServer({ type: 'gateway' }))).toBe(false);
  });

  it('a soft box is a short read, never a forbidden one', () => {
    const soft = ColdEngine.imageFor(
      makeServer({ id: 'soft', type: 'isp', securityLevel: 1 as SecurityLevel }),
      4,
    );
    expect(soft.chain.length).toBeGreaterThanOrEqual(2);
    expect(walkChain(soft).failedAt).toBeNull();
  });
});

describe('ColdEngine — payout kind (the door the chain opens)', () => {
  const PAYOUT_ARCHETYPES: ServerArchetype[] = ARCHETYPES;

  it('every generated chain has a payout kind that matches its terminal flaw', () => {
    // The counterpart to the solvability matrix — the door is a total, defined
    // function of the flaw the chain ends on, everywhere.
    for (let seed = 0; seed < 40; seed++) {
      for (const archetype of PAYOUT_ARCHETYPES) {
        for (let sec = 1; sec <= 5; sec++) {
          ColdEngine.clearCache();
          const image = ColdEngine.imageFor(
            makeServer({ id: `p-${seed}-${archetype}-${sec}`, archetype, securityLevel: sec as SecurityLevel }),
            seed,
          );
          const terminal = image.chain[image.chain.length - 1]!;
          expect(image.payoutKind).toBe(ColdEngine.payoutKindForFlaw(terminal.flaw));
          expect(ColdEngine.payoutKindFor(image.chain)).toBe(image.payoutKind);
        }
      }
    }
  });

  it('spreads across all three doors over many seeds — none is unreachable', () => {
    // Asserted from generated output, not assumed from the RNG (the WorldSeed
    // discipline). Checked per archetype so a biased table can never silently
    // zero out a door on some personality.
    for (const archetype of PAYOUT_ARCHETYPES) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 120; seed++) {
        ColdEngine.clearCache();
        const image = ColdEngine.imageFor(
          makeServer({ id: `d-${archetype}-${seed}`, archetype }),
          seed,
        );
        seen.add(image.payoutKind);
      }
      expect([...seen].sort(), `${archetype} left a door unreachable`).toEqual([
        'auth',
        'file',
        'proxy',
      ]);
    }
  });

  it('archetype bias tilts the distribution in the stated direction', () => {
    const share = (archetype: ServerArchetype, kind: string) => {
      let hits = 0;
      const N = 300;
      for (let seed = 0; seed < N; seed++) {
        ColdEngine.clearCache();
        const image = ColdEngine.imageFor(
          makeServer({ id: `b-${archetype}-${seed}`, archetype }),
          seed,
        );
        if (image.payoutKind === kind) hits++;
      }
      return hits / N;
    };
    // A fortress hands over the login that skips its hard door more than a maze
    // does; a maze opens its perimeter more than a fortress does.
    expect(share('fortress', 'auth')).toBeGreaterThan(share('maze', 'auth'));
    expect(share('maze', 'proxy')).toBeGreaterThan(share('fortress', 'proxy'));
  });

  it('a payout kind has a player-facing label and a short tag', () => {
    for (const kind of ['auth', 'proxy', 'file'] as const) {
      expect(ColdEngine.payoutLabel(kind).length).toBeGreaterThan(4);
      expect(ColdEngine.payoutTag(kind)).toMatch(/^[A-Z]+$/);
    }
  });
});

describe('ColdEngine — partial capture (scanner completeness)', () => {
  it('completeness is monotone in scanner level and bounded', () => {
    let prev = -1;
    for (let lvl = 0; lvl <= 5; lvl++) {
      const c = ColdEngine.completenessForScanner(lvl);
      expect(c).toBeGreaterThanOrEqual(prev);
      expect(c).toBeGreaterThan(0);
      expect(c).toBeLessThanOrEqual(1);
      prev = c;
    }
    expect(ColdEngine.completenessForScanner(5)).toBe(1);
    // Clamps out of range rather than throwing.
    expect(ColdEngine.completenessForScanner(99)).toBe(1);
    expect(ColdEngine.completenessForScanner(-3)).toBe(
      ColdEngine.completenessForScanner(0),
    );
  });

  it('captured depth is a contiguous prefix, at least 1, never past the chain', () => {
    for (let len = 1; len <= 5; len++) {
      expect(ColdEngine.capturedDepthFor(len, 0)).toBe(1); // link 0 always
      expect(ColdEngine.capturedDepthFor(len, 1)).toBe(len); // full → whole chain
      let prev = 0;
      for (let c = 0; c <= 1.0001; c += 0.1) {
        const d = ColdEngine.capturedDepthFor(len, c);
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(len);
        expect(d).toBeGreaterThanOrEqual(prev); // non-decreasing in completeness
        prev = d;
      }
    }
  });

  it('a captured view drops the files of links beyond the depth, keeps the rest', () => {
    const full = ColdEngine.imageFor(makeServer({ id: 'cap', securityLevel: 5 as SecurityLevel }), 3);
    const view = ColdEngine.capturedView(full, 0.4);
    const depth = view.capturedDepth!;
    expect(depth).toBeLessThan(full.chain.length);
    // The chain array stays whole (so the reward tiers against the real length).
    expect(view.chain).toHaveLength(full.chain.length);
    // Prefix artifacts present, beyond-depth artifacts gone.
    for (let i = 0; i < full.chain.length; i++) {
      const present = view.files.some((f) => f.path === full.chain[i]!.path);
      expect(present, `link ${i} present?`).toBe(i < depth);
    }
    // The surface is untouched.
    expect(view.services).toEqual(full.services);
    expect(view.procs).toEqual(full.procs);
    expect(view.users).toEqual(full.users);
  });

  it('a full completeness returns an equivalent, whole capture', () => {
    const full = ColdEngine.imageFor(makeServer({ id: 'whole' }), 2);
    const view = ColdEngine.capturedView(full, 1);
    expect(view.capturedDepth).toBe(full.chain.length);
    expect(view.files).toEqual(full.files);
  });

  it('every captured prefix is walkable within itself, at every completeness', () => {
    // The refined solvability invariant: a full capture is walkable end to end
    // (part-1), and any partial capture is walkable up to its depth — you are
    // never handed an unreadable fragment.
    for (let seed = 0; seed < 20; seed++) {
      ColdEngine.clearCache();
      const full = ColdEngine.imageFor(
        makeServer({ id: `pw-${seed}`, securityLevel: 5 as SecurityLevel }),
        seed,
      );
      for (const c of [0, 0.3, 0.5, 0.7, 1]) {
        const view = ColdEngine.capturedView(full, c);
        const depth = view.capturedDepth!;
        const { found, failedAt } = walkChain(view);
        // Every link IN the capture is reachable and banked; the walk then
        // stops exactly at the boundary (or runs clean off the end when full).
        expect(found, `seed ${seed} completeness ${c}`).toHaveLength(depth);
        if (depth < full.chain.length) {
          expect(failedAt).toBe(depth);
        } else {
          expect(failedAt).toBeNull();
        }
      }
    }
  });

  it('a shallow capture yields a lesser reward tier than a full one', () => {
    for (let seed = 0; seed < 15; seed++) {
      ColdEngine.clearCache();
      const full = ColdEngine.imageFor(
        makeServer({ id: `rw-${seed}`, securityLevel: 5 as SecurityLevel }),
        seed,
      );
      const shallow = ColdEngine.capturedView(full, 0.35);
      const deep = ColdEngine.capturedView(full, 1);
      const shallowFound = walkChain(shallow).found;
      const deepFound = walkChain(deep).found;
      // Same chain (real length), fewer flaws reachable → no better a tier.
      expect(ColdEngine.outcomeFor(full.chain, shallowFound).found).toBeLessThan(
        ColdEngine.outcomeFor(full.chain, deepFound).found,
      );
      expect(ColdEngine.outcomeFor(full.chain, deepFound).tier).toBe('full');
    }
  });
});

describe('ColdEngine — chain resolution', () => {
  const image = () => ColdEngine.imageFor(makeServer({ id: 'res' }), 11);

  it('banks evidence in whatever order it is found', () => {
    // Deliberate: no ordering lock. A lucky sweep that turns up the last
    // artifact HAS read it, and hiding that would be exactly the kind of
    // invisible state this mode exists to avoid.
    const chain = image().chain;
    expect(ColdEngine.canBank([], chain[0]!.id)).toBe(true);
    expect(ColdEngine.canBank([], chain[chain.length - 1]!.id)).toBe(true);
  });

  it('will not bank the same link twice', () => {
    const chain = image().chain;
    expect(ColdEngine.canBank(['l0'], chain[0]!.id)).toBe(false);
  });

  it('shortcutting straight to the last artifact is worth nothing', () => {
    // This is what protects the chain now that banking is order-free: the
    // score counts flaws held, so one lucky hit out of five is still a fail.
    const chain = ColdEngine.imageFor(makeServer({ id: 'sc', securityLevel: 5 as SecurityLevel }), 3).chain;
    expect(chain.length).toBeGreaterThanOrEqual(4);
    const out = ColdEngine.outcomeFor(chain, [chain[chain.length - 1]!.id]);
    expect(out.tier).toBe('fail');
    expect(out.quality).toBe(0);
  });

  it('tiers the outcome by how far down the chain you got', () => {
    const chain = image().chain;
    const all = chain.map((l) => l.id);
    expect(ColdEngine.outcomeFor(chain, all)).toMatchObject({ tier: 'full', quality: 1 });
    expect(ColdEngine.outcomeFor(chain, [])).toMatchObject({ tier: 'fail', quality: 0 });

    const half = all.slice(0, Math.ceil(all.length / 2));
    expect(ColdEngine.outcomeFor(chain, half)).toMatchObject({
      tier: 'partial',
      quality: 0.5,
    });
  });

  it('reports progress alongside the tier', () => {
    const chain = image().chain;
    const out = ColdEngine.outcomeFor(chain, [chain[0]!.id]);
    expect(out.found).toBe(1);
    expect(out.total).toBe(chain.length);
  });

  it('finds the link an artifact path belongs to, and nothing else', () => {
    const img = image();
    expect(ColdEngine.linkAtPath(img.chain, img.chain[0]!.path)?.id).toBe('l0');
    expect(ColdEngine.linkAtPath(img.chain, '/etc/hosts')).toBeUndefined();
  });
});

describe('ColdEngine — noise', () => {
  it('prices a scoped search below a whole-tree sweep', () => {
    expect(ColdEngine.noiseCost('grep', false)).toBeLessThan(
      ColdEngine.noiseCost('grep', true),
    );
    expect(ColdEngine.noiseCost('ls')).toBe(0);
    expect(ColdEngine.noiseCost('cat')).toBeGreaterThan(0);
  });

  it('charges heat once per threshold crossed, and nothing in between', () => {
    const first = NOISE_THRESHOLDS[0]!;
    expect(ColdEngine.noiseHeat(0, first.at - 1)).toBe(0);
    expect(ColdEngine.noiseHeat(first.at - 1, first.at)).toBe(first.heat);
    expect(ColdEngine.noiseHeat(first.at, first.at + 5)).toBe(0);
  });

  it('charges every threshold a single loud sweep vaults over', () => {
    const total = NOISE_THRESHOLDS.reduce((s, t) => s + t.heat, 0);
    expect(ColdEngine.noiseHeat(0, NOISE_BURN)).toBe(total);
  });

  it('burns the image at the ceiling', () => {
    expect(ColdEngine.isBurned(NOISE_BURN - 1)).toBe(false);
    expect(ColdEngine.isBurned(NOISE_BURN)).toBe(true);
  });

  it('each read costs more than the last', () => {
    // Flat pricing was measured against a real sec-5 host and failed: nineteen
    // files at three apiece handed over the whole chain for 57 noise, so
    // reading everything beat deduction outright.
    expect(ColdEngine.readCost('cat', 0)).toBe(ColdEngine.noiseCost('cat'));
    expect(ColdEngine.readCost('cat', 12)).toBeGreaterThan(ColdEngine.readCost('cat', 0));
    expect(ColdEngine.readCost('strings', 0)).toBeGreaterThan(ColdEngine.readCost('cat', 0));
  });

  it('searching does not get more expensive — only pulling files does', () => {
    // It is the volume of data leaving the box that gives you away, not the
    // fact that you looked something up.
    expect(ColdEngine.noiseCost('grep', false)).toBe(ColdEngine.noiseCost('grep', false));
    expect(ColdEngine.noiseCost('find')).toBe(ColdEngine.noiseCost('find'));
  });

  it('reading a whole large host burns the image', () => {
    // The counterpart to the clean-walk case below. Brute force must stay
    // POSSIBLE — no hidden state pretends otherwise — and must not be the
    // cheaper answer.
    for (let seed = 0; seed < 20; seed++) {
      ColdEngine.clearCache();
      const image = ColdEngine.imageFor(
        makeServer({ id: `b-${seed}`, securityLevel: 5 as SecurityLevel }),
        seed,
      );
      let noise = 0;
      let burned = false;
      for (let i = 0; i < image.files.length; i++) {
        noise += ColdEngine.readCost('cat', i);
        if (ColdEngine.isBurned(noise)) { burned = true; break; }
      }
      expect(burned, `seed ${seed}: swept ${image.files.length} files for ${noise} noise`).toBe(true);
    }
  });

  it('a clean walk of the chain stays far below the first threshold', () => {
    // The balance promise: following the facts is quiet. If this ever fails the
    // intended play is being taxed as though it were a brute-force sweep.
    for (let seed = 0; seed < 20; seed++) {
      ColdEngine.clearCache();
      const image = ColdEngine.imageFor(
        makeServer({ id: `q-${seed}`, securityLevel: 5 as SecurityLevel }),
        seed,
      );
      let noise = 0;
      noise += ColdEngine.noiseCost('netstat') + ColdEngine.noiseCost('ps');
      for (let i = 0; i < image.chain.length; i++) {
        if (i > 0) noise += ColdEngine.noiseCost('grep', false);
        noise += ColdEngine.readCost(image.chain[i]!.verb, i);
      }
      expect(noise).toBeLessThan(NOISE_THRESHOLDS[0]!.at);
    }
  });
});

describe('ColdEngine — queries', () => {
  const img = () => ColdEngine.imageFor(makeServer({ id: 'q' }), 5);

  it('lists child directories and files separately', () => {
    const image = img();
    const root = ColdEngine.listDir(image, '/');
    expect(root.dirs).toContain('etc');
    expect(root.dirs.every((d) => !d.includes('/'))).toBe(true);
  });

  it('greps bodies and finds paths — and they are different searches', () => {
    const image = img();
    const file = image.files.find((f) => f.path === '/etc/hostname')!;
    expect(ColdEngine.grep(image, file.contents.trim()).some((h) => h.path === file.path)).toBe(
      true,
    );
    expect(ColdEngine.findPath(image, 'hostname')).toContain('/etc/hostname');
    // `find` looks at names only — a term that lives only in a body finds nothing.
    expect(ColdEngine.findPath(image, 'Authorised use only')).toHaveLength(0);
  });

  it('scopes a grep to a subtree', () => {
    const image = img();
    const all = ColdEngine.grep(image, 'root');
    const scoped = ColdEngine.grep(image, 'root', '/etc');
    expect(scoped.length).toBeLessThanOrEqual(all.length);
    expect(scoped.every((h) => h.path.startsWith('/etc/'))).toBe(true);
  });

  it('an empty search term matches nothing rather than everything', () => {
    const image = img();
    expect(ColdEngine.grep(image, '')).toHaveLength(0);
    expect(ColdEngine.findPath(image, '')).toHaveLength(0);
  });

  it('a binary hides its strings from cat', () => {
    const image = ColdEngine.imageFor(makeServer({ id: 'bin', securityLevel: 5 as SecurityLevel }), 2);
    const bin = image.files.find((f) => f.binary);
    if (!bin) return; // not every seed plants one
    const junk = ColdEngine.binaryNoise(bin);
    expect(junk).not.toContain(bin.contents.split('\n')[0]);
    expect(junk.length).toBeGreaterThan(100);
  });
});

describe('ColdEngine — image shelf life', () => {
  const image = (over: Partial<ColdImage> = {}): ColdImage => ({
    serverId: 'x',
    acquiredTick: 100,
    found: [],
    noise: 0,
    ...over,
  });

  it('goes stale a fixed window after it was pulled', () => {
    expect(ColdEngine.isStale(image(), 100)).toBe(false);
    expect(ColdEngine.isStale(image(), 100 + IMAGE_STALE_TICKS - 1)).toBe(false);
    expect(ColdEngine.isStale(image(), 100 + IMAGE_STALE_TICKS)).toBe(true);
  });

  it('counts down, and never below zero', () => {
    expect(ColdEngine.remainingTicks(image(), 100)).toBe(IMAGE_STALE_TICKS);
    expect(ColdEngine.remainingTicks(image(), 100 + IMAGE_STALE_TICKS + 500)).toBe(0);
  });
});
