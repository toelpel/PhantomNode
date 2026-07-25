import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';
import { NPC_HANDLES } from '../data/npc';
import { SOFTWARE_CATALOG } from '../data/software';
import { BrokerMarket } from './BrokerMarket';
import type { Sector } from '../types/sector';
import type { Software } from '../types/player';

interface EventDef {
  id: string;
  weight: number;
  fire: () => void;
}

/**
 * Choose what an anonymous darknet drop hands the player. Always something they
 * don't own yet (that's the whole joy), but never a leap: it's exactly the
 * *next tier up* from their current best tool in a category — or the v1 of a
 * category they own nothing in. Proxy-Bypass stays the signature drop; failing
 * that, the cheapest next-step tool. Returns undefined when every next step is
 * already owned (a fully-kitted agent falls back to a cash drop).
 */
function pickDarknetGift(): Software | undefined {
  const owned = usePlayerStore.getState().software;
  const bestVersion = (category: Software['category']): number =>
    owned.reduce(
      (max, s) => (s.category === category ? Math.max(max, s.version) : max),
      0,
    );

  const nextSteps = SOFTWARE_CATALOG.filter(
    (s) =>
      !owned.some((o) => o.id === s.id) &&
      s.version === bestVersion(s.category) + 1,
  );
  if (nextSteps.length === 0) return undefined;

  const proxy = nextSteps.find((s) => s.category === 'proxy_bypass');
  return proxy ?? nextSteps.sort((a, b) => a.price - b.price)[0];
}

const POOL: EventDef[] = [
  {
    id: 'npc_breach',
    weight: 4,
    fire: () => {
      const handle =
        NPC_HANDLES[Math.floor(Math.random() * NPC_HANDLES.length)] ?? 'ECHO_3';
      const headline = `Hacker collective ${handle} claims bank intrusion`;
      useGameStore.getState().addNews(headline, null, false);
      useUIStore.getState().pushToast({
        kind: 'event',
        title: 'WORLD',
        body: headline,
      });
    },
  },
  {
    id: 'stock_rumor',
    weight: 6,
    fire: () => {
      const stocks = usePlayerStore.getState().stocks;
      if (stocks.length === 0) return;
      const stock = stocks[Math.floor(Math.random() * stocks.length)]!;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const delta = (3 + Math.random() * 7) * dir;
      usePlayerStore.getState().shockStock(stock.companyId, -delta);
      const verb = dir > 0 ? 'surges' : 'tumbles';
      const headline = `${stock.name} ${verb} ${Math.abs(delta).toFixed(1)}% on insider chatter`;
      useGameStore.getState().addNews(headline, stock.companyId, false);
    },
  },
  {
    id: 'broker_spike',
    weight: 5,
    fire: () => {
      // Demand spikes are voiced by SHARD — the fence with a face. Each
      // spike comes with an in-character mail that names a deadline and a
      // reason, turning "hold or sell" into "do i trust SHARD on this?"
      const sectors: Sector[] = [
        'biotech',
        'finance',
        'energy',
        'crypto',
        'defense',
        'media',
        'insurance',
        'telecom',
        'identity',
        'ics',
        'gambling',
        'aerospace',
      ];
      const sector =
        sectors[Math.floor(Math.random() * sectors.length)] ?? 'biotech';
      const tick = useGameStore.getState().clock.tick;
      const duration = 450 + Math.floor(Math.random() * 250);
      BrokerMarket.spike(sector, tick + duration, 1.85);
      const headline = `Black market demand spikes for ${sector} assets`;
      useGameStore.getState().addNews(headline, null, false);
      const reasons: Record<string, string> = {
        biotech: 'an EU regulator just blinked on a patent ruling.',
        finance: 'someone leaked a regulatory dossier — anything with audit history is gold.',
        energy: 'two grid operators are about to merge. nobody wants their books seen.',
        crypto: 'an exchange is about to go offline. wallets are hot.',
        defense: 'a procurement contract is being re-tendered. names are worth money.',
        media: 'a tabloid blew an embargo. publishers are buying competitors\' drafts.',
        insurance: 'an actuarial firm is buying counter-fraud data at any price.',
        telecom: 'a carrier merger leaked — subscriber location logs are suddenly worth a fortune.',
        identity: 'an SSO breach is going public — federated directory dumps are red-hot before the reset.',
        ics: 'a regulator is auditing grid operators — anyone with SCADA logs wants them gone.',
        gambling: 'a casino group is under a money-laundering probe — chip ledgers are worth a mint.',
        aerospace: 'a satellite operator lost a bird — orbital telemetry and ground-station keys are trading hot.',
      };
      useGameStore.getState().addMail({
        from: 'SHARD',
        subject: `${sector} — buying for ${duration}t`,
        body: `phantom — ${reasons[sector] ?? "something popped, don't ask."}

i'll pay 1.85× baseline on any ${sector} file you bring me in the next ${duration} ticks. drop later than that and the window closes. i won't pay halfway.

clean files only. don't insult me with the ones the FSB already has.

— SHARD`,
        read: false,
        faction: 'independent',
      });
      useUIStore.getState().pushToast({
        kind: 'event',
        title: `SHARD buys ${sector.toUpperCase()}`,
        body: `1.85× for ${duration}t — read your mail`,
        ttl: 5000,
      });
    },
  },
  {
    id: 'fsb_sweep',
    weight: 2,
    fire: () => {
      useGameStore.getState().addNews(
        'FSB launches dragnet — traces accelerated on academic & ISP nodes',
        null,
        false,
      );
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'WORLD ALERT',
        body: 'Federal Surveillance Bureau is sweeping the academic & ISP backbone. Expect harsher traces.',
        ttl: 7000,
      });
    },
  },
  {
    id: 'darknet_drop',
    weight: 2,
    fire: () => {
      const player = usePlayerStore.getState();
      // One pending gift at a time — a drop should feel like a rare favour,
      // not a stockpile. Skip while an unclaimed gift is still sitting there.
      if (player.giftedSoftwareIds.length > 0) return;

      const gift = pickDarknetGift();
      if (!gift) {
        // Player already owns everything giftable — fall back to a cash drop.
        useGameStore.getState().addCredits(800);
        useGameStore.getState().addMail({
          from: 'darknet://anonymous',
          subject: 'Asset drop',
          body: 'Your gateway is already fully kitted, so an unknown patron wired ¢800 to your wallet instead. No strings.',
          read: false,
          faction: 'independent',
        });
        useUIStore.getState().pushToast({
          kind: 'success',
          title: 'DROP',
          body: 'Anonymous patron wired ¢800 to your gateway.',
        });
        return;
      }

      usePlayerStore.getState().grantGift(gift.id);
      useGameStore.getState().addMail({
        from: 'darknet://anonymous',
        subject: 'Asset drop',
        body: `A free ${gift.name} payload was air-dropped to your gateway by an unknown patron. Claim it from the GIFTED shelf in the Darknet Market.`,
        read: false,
        faction: 'independent',
      });
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'DROP',
        body: `${gift.name} is waiting on the GIFTED shelf — Darknet Market.`,
      });
    },
  },
  {
    id: 'helix_helps',
    weight: 1,
    fire: () => {
      const player = usePlayerStore.getState();
      if (player.faction !== 'helix' && player.rating < 20) return;
      useGameStore.getState().addCredits(1200);
      useGameStore.getState().addMail({
        from: 'HELIX Industries',
        subject: 'Bonus',
        body: 'Loyalty bonus. Keep it close. — HELIX',
        read: false,
        faction: 'helix',
      });
    },
  },
  {
    id: 'vance_helps',
    weight: 1,
    fire: () => {
      const player = usePlayerStore.getState();
      if (player.faction !== 'vance' && player.rating < 20) return;
      useGameStore.getState().addCredits(1200);
      useGameStore.getState().addMail({
        from: 'VANCE Corporation',
        subject: 'Retainer payment',
        body: 'Quarterly retainer disbursed. Maintain discretion. — VANCE',
        read: false,
        faction: 'vance',
      });
    },
  },
];

const TOTAL_WEIGHT = POOL.reduce((a, e) => a + e.weight, 0);

export function maybeFireWorldEvent() {
  // ~12% chance per check; called every 60 ticks ≈ 30 seconds.
  if (Math.random() > 0.12) return;
  let pick = Math.random() * TOTAL_WEIGHT;
  for (const e of POOL) {
    pick -= e.weight;
    if (pick <= 0) {
      e.fire();
      return;
    }
  }
}
