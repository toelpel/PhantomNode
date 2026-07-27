import type { AssetUnlock, StolenAsset, AssetKind } from '../types/loot';
import type { MissionType } from '../types/game';
import type { ServerType, WorldServer } from '../types/network';
import type { ServerFile } from '../types/filesystem';
import { mulberry32, shortToken, hashString } from './rng';

/**
 * Infra / routing hosts plausibly hold a network map or manifest — stealing a
 * file off one can reveal a hidden neighbour (data as map knowledge). Other host
 * types yield credentials / keys instead (D2/D3). See LootForge.unlockFor.
 */
const MAP_SOURCE_TYPES: ReadonlySet<ServerType> = new Set([
  'isp',
  'darknet',
  'government',
  'mesh',
  'cloud',
]);

type Rng = () => number;

const FIRST_NAMES = [
  'Adisa', 'Briar', 'Caro', 'Demir', 'Elin', 'Fox', 'Gwen', 'Hadi',
  'Ines', 'Jana', 'Kai', 'Linh', 'Mara', 'Nori', 'Oren', 'Pia',
];
const LAST_NAMES = [
  'Vance', 'Helix', 'Korr', 'Lindgren', 'Okoro', 'Stein', 'Petrov',
  'Aalto', 'Chen', 'Dimas', 'Bellamy', 'Mwangi', 'Saito', 'Bonpartu',
];

const FILE_PREFIX: Record<string, string[]> = {
  bank: ['account_balance', 'wire_transfers', 'audit_q3', 'beneficiary'],
  government: ['classified_index', 'surveillance_q3', 'personnel', 'crypt_index'],
  academic: ['student_records', 'grades_2026', 'disciplinary', 'thesis_draft'],
  corporate: ['employee_records', 'executive_contracts', 'payroll_q3', 'rd_phase4'],
  isp: ['routing_table', 'session_log', 'peer_handshake', 'asn_map'],
  darknet: ['drop_manifest', 'broker_ledger', 'ghost_routes', 'safe_keys'],
};

const EXT_BY_TYPE: Record<string, string[]> = {
  bank: ['db', 'enc', 'csv'],
  government: ['enc', 'db', 'pgp'],
  academic: ['db', 'xls', 'pdf'],
  corporate: ['db', 'docx', 'enc'],
  isp: ['log', 'cfg', 'pcap'],
  darknet: ['onion', 'enc', 'bin'],
};

function pickRandom<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

function fakeName(rng: Rng) {
  return `${pickRandom(rng, FIRST_NAMES)} ${pickRandom(rng, LAST_NAMES)}`;
}

function fakeAmount(rng: Rng) {
  return (rng() * 480000 + 12000) | 0;
}

function fakeIBAN(rng: Rng) {
  const base = Math.floor(rng() * 1e16)
    .toString()
    .padStart(16, '0');
  return `CH${(10 + Math.floor(rng() * 89))} ${base.slice(0, 4)} ${base.slice(4, 8)} ${base.slice(8, 12)} ${base.slice(12, 16)}`;
}

function generateContent(
  rng: Rng,
  kind: AssetKind,
  server: WorldServer,
  filename: string,
): string {
  switch (kind) {
    case 'file': {
      if (server.type === 'bank') {
        const rows = Array.from({ length: 6 }, () => {
          return `  ${fakeIBAN(rng)}   ¢${fakeAmount(rng).toLocaleString().padStart(10, ' ')}   ${fakeName(rng)}`;
        }).join('\n');
        return `${filename}\n${'─'.repeat(60)}\nbank: ${server.owner}\n\nACCOUNT BALANCES\n${rows}\n\n${'─'.repeat(60)}\n(extracted via phantom_node toolkit)`;
      }
      if (server.type === 'government') {
        const lines = [
          'CLASSIFIED — DO NOT REDISTRIBUTE',
          `subject: ${fakeName(rng)}`,
          `clearance: ${pickRandom(rng, ['CONFIDENTIAL', 'SECRET', 'TOP-SECRET'])}`,
          `case: ${pickRandom(rng, ['DOMESTIC-INT', 'CYBER-FOREIGN', 'INSIDER-THREAT'])}-${(rng() * 99999) | 0}`,
          '',
          'summary:',
          '  subject of interest connected to known darknet broker',
          `  network. surveillance approved by judge ${fakeName(rng)}.`,
          '',
          'attachments:',
          '  - intercept_packet_43.pcap',
          '  - asset_correlation.db',
          '',
          'END-OF-DOC',
        ];
        return `${filename}\n${'─'.repeat(60)}\n${lines.join('\n')}`;
      }
      if (server.type === 'academic') {
        return `${filename}\n${'─'.repeat(60)}\nstudent records — ${server.owner}\n\nID            NAME                       PROGRAM       GPA\n${Array.from({ length: 7 })
          .map(
            () =>
              `${(rng() * 9e7 + 1e7).toFixed(0)}      ${fakeName(rng).padEnd(25, ' ')}  ${pickRandom(rng, ['CS', 'EE', 'BIO', 'CHEM', 'MATH'])}            ${(rng() * 2 + 2).toFixed(2)}`,
          )
          .join('\n')}`;
      }
      if (server.type === 'isp') {
        return `${filename}\n${'─'.repeat(60)}\n# routing snapshot — ${server.owner}\n# ${server.ip}\n${Array.from({ length: 8 })
          .map(() => {
            const ip = `${(rng() * 254) | 0}.${(rng() * 254) | 0}.${(rng() * 254) | 0}.${(rng() * 254) | 0}`;
            return `  peer ${ip.padEnd(16)} AS${((rng() * 60000) | 0)
              .toString()
              .padStart(5, '0')}    hops=${(rng() * 12) | 0 + 1}`;
          })
          .join('\n')}`;
      }
      if (server.type === 'darknet') {
        return `${filename}\n${'─'.repeat(60)}\n[encrypted manifest]\n\n  drop_id: ${(rng() * 1e9) | 0}\n  broker: ${pickRandom(rng, ['SHARD', 'TZAR', 'ECHO_3', 'OBLIVIA'])}\n  payload: ${pickRandom(rng, ['proxy-bypass-v4-warez', 'firstvault-keys', 'ghost-protocol-spec'])}\n  rendezvous: ${fakeIBAN(rng).slice(-12).replace(/ /g, '')}\n  signed: GHOST_7`;
      }
      const memoFrom = fakeName(rng);
      const memoTo = fakeName(rng);
      return `${filename}\n${'─'.repeat(60)}\nINTERNAL MEMO — ${server.owner}\nfrom: ${memoFrom} (board)\nto: ${memoTo} (legal)\nsubject: q3 strategic exposure\n\n  ${memoTo}, the merger committee has flagged three\n  irregular transactions on the ${server.owner} books.\n  We will not be deposing voluntarily. Have legal prepare\n  the privileged-communication shield.\n\n  Move the q4 forecast to off-cycle reporting.\n\n  — ${memoFrom}`;
    }
    case 'record_wipe':
      return `WIPE RECEIPT\n${'─'.repeat(60)}\n  source: ${server.name}\n  ip:     ${server.ip}\n  removed records:\n${Array.from({ length: 3 })
        .map(() => `    · ${fakeName(rng)}  — id ${(rng() * 9e6 + 1e6) | 0}`)
        .join('\n')}\n  signed-off: phantom`;
    case 'evidence':
      return `PLANTED PAYLOAD\n${'─'.repeat(60)}\n  on host: ${server.name}\n  target person: ${fakeName(rng)}\n  files placed:\n    · forged_invoice_${(rng() * 9999) | 0}.pdf\n    · backdated_signature.sig\n    · "private" email thread (synthetic)\n  hand-off contact: dropbox://broker-${(rng() * 99) | 0}`;
    case 'transfer':
      return `TRANSFER CONFIRMATION\n${'─'.repeat(60)}\n  from: ${fakeIBAN(rng)}\n  to:   ${fakeIBAN(rng)} (dead-drop wallet)\n  amount: ¢${fakeAmount(rng).toLocaleString()}\n  via: ${server.name}\n  laundered through ${(rng() * 3 + 2) | 0} mule accounts`;
    case 'sabotage':
      return `SABOTAGE REPORT\n${'─'.repeat(60)}\n  host: ${server.name}\n  service: ${pickRandom(rng, ['scheduler', 'auth-gateway', 'dns-cache', 'kernel-bus'])}\n  downtime expected: ${(rng() * 80) | 0 + 20} hours\n  cover story: hardware failure`;
    case 'trace':
      return `TRACE DOSSIER\n${'─'.repeat(60)}\n  subject: ${pickRandom(rng, ['GHOST_7', 'SHARD', 'ECHO_3', 'OBLIVIA'])}\n  last known bounce route:\n${['gw-unknown', server.id, 'isp-?', 'corp-?']
        .map((s) => '    → ' + s)
        .join('\n')}\n  delivered to: tipline://anon-fsb`;
    // A cold_dump asset is built directly from the leaked `.img` file (see
    // AccessTerminal.grabDump), never forged here — its body is the dump's own.
    case 'cold_dump':
      return `FULL-DISK DUMP\n${'─'.repeat(60)}\n  captured on: ${server.name}`;
    // A code_card is likewise built from the file it was lifted off (see
    // AccessTerminal), never forged here — its body is the card's own grid.
    case 'code_card':
      return `AUTHENTICATION CODE CARD\n${'─'.repeat(60)}\n  lifted from: ${server.name}`;
  }
}

function kindForMission(type: MissionType | null): AssetKind {
  if (!type) return 'file';
  return (
    {
      steal_file: 'file',
      delete_record: 'record_wipe',
      plant_evidence: 'evidence',
      bank_transfer: 'transfer',
      sabotage: 'sabotage',
      trace_hacker: 'trace',
      // Phishing produces credentials, not a vault asset — never forged, but the
      // map stays exhaustive.
      phish: 'file',
      // LAN infiltration's loot is whatever sits on the mainframe — a file.
      lan_infil: 'file',
      // Tracing a transfer delivers a person's record — a file.
      trace_transfer: 'file',
      // Record-edit verbs resolve in-place on the registry (no vault asset), but
      // the map stays exhaustive.
      clear_record: 'record_wipe',
      boost_transcript: 'file',
      mark_deceased: 'record_wipe',
      resurrect: 'file',
      // Framing plants evidence + falsifies a log — resolves in world, no vault
      // asset, but the map stays exhaustive.
      frame_user: 'evidence',
    } satisfies Record<MissionType, AssetKind>
  )[type];
}

let SEQ = 0;

export const LootForge = {
  forge(opts: {
    server: WorldServer;
    missionType: MissionType | null;
    tick: number;
    missionId?: string | null;
  }): StolenAsset {
    const kind = kindForMission(opts.missionType);
    const prefixes = FILE_PREFIX[opts.server.type] ?? FILE_PREFIX.corporate!;
    const exts = EXT_BY_TYPE[opts.server.type] ?? EXT_BY_TYPE.corporate!;
    const seqId = ++SEQ;
    // One seeded RNG per asset — replayable across save/load.
    const rng = mulberry32(opts.tick * 1009 + seqId * 17 + opts.server.id.length * 31);
    const filename = `${pickRandom(rng, prefixes)}_${(rng() * 9000 + 1000) | 0}.${pickRandom(rng, exts)}`;
    return {
      id: `asset-${seqId}-${shortToken(opts.tick * 1009 + seqId * 17)}`,
      kind,
      filename,
      sourceServerId: opts.server.id,
      sourceServerName: opts.server.name,
      acquiredTick: opts.tick,
      contents: generateContent(rng, kind, opts.server, filename),
      saleValue: Math.round(
        300 + opts.server.securityLevel * 280 + rng() * 220,
      ),
      sold: false,
      fromMissionType: opts.missionType,
      forMissionId: opts.missionId ?? null,
    };
  },

  /**
   * Forge a stolen asset from a *specific* file the player chose to download.
   * Unlike {@link forge}, the filename and contents are not invented — they
   * come straight off the server's deterministic file table, so what you
   * `cat` is exactly what lands in the vault.
   */
  fromFile(opts: {
    server: WorldServer;
    file: ServerFile;
    tick: number;
    missionType: MissionType | null;
    missionId?: string | null;
    /**
     * This exact file was already exfiltrated from this host. The broker won't
     * pay for a leak it already has — the asset is worthless (saleValue 0) and
     * flagged so the Vault can say so. It can still satisfy a *contract* the
     * first time, but re-grabbing to resell is a dead end.
     */
    flooded?: boolean;
  }): StolenAsset {
    const seqId = ++SEQ;
    // Kind follows the verb (record_wipe / evidence / transfer / trace …) when a
    // mission type is known, so acting on a record produces the right receipt;
    // falls back to the file's own kind for freelance grabs.
    return {
      id: `asset-${seqId}-${shortToken(opts.tick * 1009 + seqId * 17)}`,
      kind: opts.missionType ? kindForMission(opts.missionType) : opts.file.kind,
      filename: opts.file.name,
      sourceServerId: opts.server.id,
      sourceServerName: opts.server.name,
      acquiredTick: opts.tick,
      contents: opts.file.contents,
      saleValue: opts.flooded ? 0 : opts.file.saleValue,
      sold: false,
      fromMissionType: opts.missionType,
      forMissionId: opts.missionId ?? null,
      sourceFileName: opts.file.name,
      flooded: opts.flooded || undefined,
      // Carry the record's identity so a trace_transfer contract can validate
      // the delivered record against the traced receiver.
      identityId: opts.file.identityId,
    };
  },

  /**
   * What a stolen asset unlocks beyond cash — the "sell now vs keep as the key"
   * choice. Deterministic per asset. D1: a network-map file off an infra/routing
   * host reveals a hidden neighbour (prefers an undiscovered one when the caller
   * passes `discoveredIds`). D2/D3 extend this to credentials + contract keys.
   */
  unlockFor(
    asset: StolenAsset,
    server: WorldServer | undefined,
    discoveredIds?: Set<string>,
  ): AssetUnlock | null {
    if (asset.sold || asset.delivered || asset.used || asset.flooded) return null;
    return this.structuralUnlock(asset, server, discoveredIds);
  },

  /**
   * The unlock an asset *would* have from its kind + source host, ignoring
   * whether it has since been spent. `unlockFor` layers the resolved-flag guard
   * on top; the Vault's lane classification needs the structural answer so a
   * used recon asset still reads as recon rather than falling back to sell.
   */
  structuralUnlock(
    asset: StolenAsset,
    server: WorldServer | undefined,
    discoveredIds?: Set<string>,
  ): AssetUnlock | null {
    if (!server) return null;
    if (asset.kind !== 'file' || server.connections.length === 0) return null;
    const conns = server.connections;

    // D1 — infra/routing host → a network map that reveals a hidden neighbour.
    if (MAP_SOURCE_TYPES.has(server.type)) {
      const hidden = discoveredIds
        ? conns.filter((id) => !discoveredIds.has(id))
        : conns;
      const pool = hidden.length > 0 ? hidden : conns;
      return { kind: 'reveal', targetId: pool[hashString(asset.id) % pool.length] };
    }

    // D2 — a credential dump off a non-infra org: creds for a connected partner
    // that pre-solve that partner's auth phase (prefer one you can already reach).
    const known = discoveredIds
      ? conns.filter((id) => discoveredIds.has(id))
      : conns;
    const pool = known.length > 0 ? known : conns;
    return { kind: 'credential', targetId: pool[hashString(`${asset.id}:cred`) % pool.length] };
  },

  /**
   * Which Vault shelf an asset belongs to — the "what do I do with this" split
   * that the flat list hid. Precedence is total and deterministic:
   *   contract > recon > sell.
   * A contract-wanted asset is always `contract` (you must not sell the thing
   * that completes a job, even if it would otherwise sell). An asset with a
   * non-cash use — a cold dump, a leaked map, a credential dump — is `recon`
   * (a tool, not cash). Everything else is `sell`. Pure: the caller passes the
   * two booleans it alone can compute (open-contract match; structural use).
   */
  assetLane(
    _asset: StolenAsset,
    opts: { wantedByContract: boolean; hasNonCashUse: boolean },
  ): 'sell' | 'contract' | 'recon' {
    if (opts.wantedByContract) return 'contract';
    if (opts.hasNonCashUse) return 'recon';
    return 'sell';
  },
};
