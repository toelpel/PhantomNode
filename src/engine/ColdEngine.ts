import type { WorldServer } from '../types/network';
import type {
  ColdImage,
  ColdLink,
  ColdOutcome,
  FactKind,
  FlawKind,
  ImageFile,
  ImageProc,
  ImageService,
  ImageUser,
  PayoutKind,
  SystemImage,
} from '../types/cold';
import { mulberry32, hashString } from './rng';
import { ArchetypeEngine, type ServerArchetype } from './ArchetypeEngine';

/**
 * The Cold Approach engine — pure, seeded, no React and no store access, like
 * `LanEngine` and `PhishingEngine`. It generates a *system*, resolves what the
 * player has found, and answers the recon shell's queries. It decides nothing
 * about the trace, heat or credentials; callers do that.
 *
 * The design promise is in `types/cold.ts`: generate the system, never the
 * puzzle. A flaw library is composed into a chain by the seed, and every
 * concrete artifact — paths, users, hosts, versions, key material — is procgen.
 * There is no authored answer to memorise, only the vocabulary.
 *
 * The chain is solvable by construction: link 0 is always a surface flaw
 * (reachable from a plain listing, a service banner or the process table), and
 * every later link is planted with the previous link's token in its body, so
 * `grep <token>` always reaches it. That guarantee is the counterpart to
 * `LanEngine`'s entry→objective spine, and is asserted the same way.
 */

type Rng = () => number;

// ── Tunables ────────────────────────────────────────────────────────────────

/** Ticks before a pulled image no longer reflects the live host. Generous: the
 *  cold approach is unhurried planning by definition, so this is a shelf life,
 *  not a whip. */
export const IMAGE_STALE_TICKS = 900;

/** Heat charged for pulling an image — quiet, but not free. */
export const IMAGE_PULL_HEAT = 3;

/** How many reconstructions may run at once — enough to plan a night ahead. */
export const COLD_JOB_CAP = 3;

/**
 * Noise thresholds. Enumeration noise is the only pressure in a room with no
 * trace bar: reading everything is *possible*, and that is the point — it is
 * simply loud. Following the facts you learn is quiet. Crossing a threshold
 * costs heat; crossing the ceiling burns the image.
 */
export const NOISE_THRESHOLDS: ReadonlyArray<{ at: number; heat: number }> = [
  { at: 45, heat: 4 },
  { at: 75, heat: 8 },
];
export const NOISE_BURN = 100;
/** Heat charged when a sweep gets loud enough that the host rotates on you. */
export const NOISE_BURN_HEAT = 12;

/**
 * The price list, and the whole balance of the mode.
 *
 * Reading the entire image IS allowed — that is the honest answer to "can I
 * just brute-force it", and no hidden state pretends otherwise. Listing is
 * free, because punishing someone for looking around is how you teach them not
 * to explore.
 */
const VERB_NOISE = {
  ls: 0,
  cat: 3,
  strings: 4,
  grep: 2,
  grep_global: 6,
  find: 3,
  ps: 1,
  netstat: 1,
  users: 1,
} as const;

/**
 * Reads get more expensive the more of them you have made against one image.
 *
 * Flat per-read pricing was measured against a real sec-5 host and it did not
 * work: nineteen files at three apiece handed over the whole chain for 57 noise
 * and 7 heat, so hammering every file beat deduction outright and the mode's
 * central choice evaporated. The escalation is also the more honest model —
 * what lights up an intrusion detector is not any single read, it is a scraper
 * working steadily through the disk. A handful of files costs what it always
 * did; the twentieth costs three times the first.
 */
const READ_ESCALATION_EVERY = 2;

export function readEscalation(readsSoFar: number): number {
  return Math.floor(Math.max(0, readsSoFar) / READ_ESCALATION_EVERY);
}

export type ColdVerb = keyof typeof VERB_NOISE;

// ── Generation pools ────────────────────────────────────────────────────────

const APPS = [
  'atlas', 'orion', 'vesper', 'halcyon', 'kestrel', 'meridian',
  'obsidian', 'quarry', 'riptide', 'sable', 'talus', 'lantern',
];
const SVC_USERS = [
  'svc_backup', 'svc_deploy', 'svc_index', 'svc_relay', 'svc_report',
  'svc_sync', 'svc_mail', 'svc_batch',
];
const PEOPLE = [
  'r.vaziri', 'j.okonkwo', 'm.hallberg', 'p.duarte', 'a.lindqvist',
  't.marchetti', 'k.oyelaran', 'n.bergström', 'd.acheampong', 's.kowalczyk',
];
const INT_HOSTS = [
  'build02.internal', 'vault-01.corp', 'ldap.internal', 'jump03.dmz',
  'nas-02.local', 'ci-runner-7.internal', 'pg-primary.corp', 'relay04.dmz',
];
const OS_NAMES = [
  'Debian GNU/Linux 11 (bullseye)',
  'Ubuntu 20.04.6 LTS',
  'CentOS Linux 7 (Core)',
  'Alpine Linux v3.16',
  'Red Hat Enterprise Linux 8.6',
];
const SHELLS = ['/bin/bash', '/bin/sh', '/usr/sbin/nologin', '/bin/zsh'];

const WORDS = [
  'granite', 'lantern', 'ferrite', 'oxide', 'trellis', 'cobalt', 'juniper',
  'anvil', 'marlin', 'pyre', 'saltire', 'vellum', 'harrow', 'nimbus',
];

const HEX = '0123456789ABCDEF';

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}
function num(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min));
}
function hex(rng: Rng, n: number): string {
  let out = '';
  for (let i = 0; i < n; i++) out += HEX[Math.floor(rng() * 16)];
  return out;
}
/** A passphrase a tired admin would actually pick. */
function secretOf(rng: Rng): string {
  const style = Math.floor(rng() * 3);
  const w = pick(rng, WORDS);
  const cap = w[0]!.toUpperCase() + w.slice(1);
  if (style === 0) return `${cap}${num(rng, 10, 99)}!`;
  if (style === 1) return `${w}-${pick(rng, WORDS)}-${num(rng, 100, 999)}`;
  return `${cap}_${num(rng, 2019, 2027)}`;
}

/** Mint the token a link hands on, in the shape its `yieldKind` promises. */
function mintFact(rng: Rng, kind: FactKind, ctx: GenCtx): string {
  switch (kind) {
    case 'user':
      return pick(rng, rng() < 0.5 ? SVC_USERS : PEOPLE);
    case 'host':
      return pick(rng, INT_HOSTS);
    case 'path':
      return `/opt/${ctx.app}/${pick(rng, ['releases', 'shared', 'vendor', 'runtime', 'jobs'])}`;
    case 'key':
      return `${pick(rng, ['KEY', 'AKIA', 'TOK', 'DEP'])}-${hex(rng, 6)}`;
    case 'secret':
      return secretOf(rng);
  }
}

interface GenCtx {
  app: string;
  hostname: string;
  people: string[];
  svcUser: string;
}

// ── The flaw library ────────────────────────────────────────────────────────

interface PlantInput {
  rng: Rng;
  ctx: GenCtx;
  /** Token that must appear in this artifact's body so `grep` reaches it. */
  needle: string;
  /** Token this artifact hands on. Empty on the last link. */
  yields: string;
  yieldKind: FactKind;
  /** The last link's payload is the credential itself. */
  cred: { user: string; secret: string } | null;
}

interface Planted {
  file: ImageFile;
  verb: 'cat' | 'strings';
  fact: string;
  label: string;
  services?: ImageService[];
  procs?: ImageProc[];
  users?: ImageUser[];
}

interface FlawDef {
  kind: FlawKind;
  /** May be the first link — findable without a token in hand. */
  surface: boolean;
  plant: (i: PlantInput) => Planted;
}

/** The line a link's body carries so the previous token finds it. */
function backref(needle: string, phrasing: string): string {
  return needle ? `${phrasing} ${needle}` : '';
}

/** The payload line — either the next token or the final credential. */
function payload(i: PlantInput, phrasing: string): string {
  if (i.cred) return `${phrasing} ${i.cred.user} / ${i.cred.secret}`;
  return `${phrasing} ${i.yields}`;
}

function factLine(i: PlantInput, what: string): string {
  if (i.cred) return `${what} — login ${i.cred.user} : ${i.cred.secret}`;
  return `${what} — ${i.yields}`;
}

const FLAWS: FlawDef[] = [
  {
    kind: 'exposed_vcs',
    surface: true,
    plant: (i) => {
      const branch = pick(i.rng, ['main', 'release/prod', 'hotfix/tls', 'develop']);
      const path = `/srv/www/${i.ctx.app}/.git/config`;
      return {
        file: {
          path,
          owner: 'www-data',
          mode: 'rw-r--r--',
          sizeKb: 2,
          contents: [
            '[core]',
            '\trepositoryformatversion = 0',
            '\tfilemode = true',
            '[remote "origin"]',
            `\turl = https://${i.ctx.hostname}/git/${i.ctx.app}-web.git`,
            '\tfetch = +refs/heads/*:refs/remotes/origin/*',
            `[branch "${branch}"]`,
            '\tremote = origin',
            '',
            '# deploy notes (do not commit — committed anyway, 2 yrs ago)',
            backref(i.needle, '# provisioning ticket:'),
            payload(i, '# credential store moved to'),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'The webroot serves its own .git'),
        label: 'exposed VCS directory',
      };
    },
  },
  {
    kind: 'env_file',
    surface: true,
    plant: (i) => {
      const path = `/srv/www/${i.ctx.app}/.env`;
      return {
        file: {
          path,
          owner: 'www-data',
          mode: 'rw-rw-r--',
          sizeKb: 1,
          contents: [
            'APP_ENV=production',
            'APP_DEBUG=false',
            `APP_KEY=base64:${hex(i.rng, 24)}`,
            `DB_HOST=${pick(i.rng, INT_HOSTS)}`,
            `DB_DATABASE=${i.ctx.app}_prod`,
            backref(i.needle, '# migrated from'),
            payload(i, i.cred ? 'DB_LOGIN=' : 'DB_CREDENTIAL_REF='),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'World-readable .env in the webroot'),
        label: 'environment file',
      };
    },
  },
  {
    kind: 'backup_leak',
    surface: true,
    plant: (i) => {
      const base = pick(i.rng, ['nginx.conf', 'app.ini', 'settings.yml', 'pool.conf']);
      const path = `/etc/${i.ctx.app}/${base}.bak`;
      return {
        file: {
          path,
          owner: 'root',
          mode: 'rw-r--r--',
          sizeKb: num(i.rng, 3, 9),
          contents: [
            `# ${base} — kept before the ${num(i.rng, 2022, 2026)} rotation`,
            '# TODO: delete this. (dated 14 months ago)',
            '',
            `listen = 0.0.0.0:${num(i.rng, 8000, 9999)}`,
            `worker_user = ${i.ctx.svcUser}`,
            backref(i.needle, '# superseded by'),
            payload(i, i.cred ? 'admin_login =' : 'secret_ref ='),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'A pre-rotation backup still holds the live value'),
        label: 'stale config backup',
      };
    },
  },
  {
    kind: 'history_leak',
    surface: false,
    plant: (i) => {
      const who = pick(i.rng, i.ctx.people);
      const path = `/home/${who}/.bash_history`;
      return {
        file: {
          path,
          owner: who,
          mode: 'rw-------',
          sizeKb: 4,
          contents: [
            'cd /var/log',
            'tail -f syslog',
            'sudo systemctl restart ' + i.ctx.app,
            backref(i.needle, 'ssh -o StrictHostKeyChecking=no'),
            'df -h',
            payload(i, i.cred ? 'mysql -u' : 'export DEPLOY_REF='),
            'history -c',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'A secret typed on the command line, then `history -c`'),
        label: 'shell history',
      };
    },
  },
  {
    kind: 'key_in_config',
    surface: false,
    plant: (i) => {
      const path = `/opt/${i.ctx.app}/conf/${pick(i.rng, ['runtime', 'agent', 'sync'])}.yaml`;
      return {
        file: {
          path,
          owner: i.ctx.svcUser,
          mode: 'rw-r--r--',
          sizeKb: num(i.rng, 2, 6),
          contents: [
            `service: ${i.ctx.app}-agent`,
            `interval: ${num(i.rng, 30, 900)}s`,
            backref(i.needle, 'issued_for:'),
            'transport:',
            '  tls: true',
            `  fingerprint: ${hex(i.rng, 4)}:${hex(i.rng, 4)}:${hex(i.rng, 4)}`,
            'auth:',
            payload(i, i.cred ? '  basic:' : '  token:'),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'Long-lived key checked into a service config'),
        label: 'key in config',
      };
    },
  },
  {
    kind: 'verbose_error',
    surface: true,
    plant: (i) => {
      const path = `/var/log/${i.ctx.app}/error.log`;
      return {
        file: {
          path,
          owner: 'www-data',
          mode: 'rw-r--r--',
          sizeKb: num(i.rng, 40, 900),
          contents: [
            `[${num(i.rng, 10, 28)}/Mar/2026:0${num(i.rng, 1, 9)}:12:44] 500 GET /api/v2/export`,
            'Traceback (most recent call last):',
            `  File "/opt/${i.ctx.app}/lib/export.py", line ${num(i.rng, 40, 400)}, in _dump`,
            '    conn = connect(dsn)',
            backref(i.needle, 'OperationalError: could not translate host name'),
            payload(i, i.cred ? 'DSN in frame locals: login=' : 'DSN in frame locals: ref='),
            '  [frame locals dumped — DEBUG left on in production]',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'Debug left on: the stack trace dumps frame locals'),
        label: 'verbose error log',
      };
    },
  },
  {
    kind: 'world_writable_job',
    surface: true,
    plant: (i) => {
      const path = `/opt/${i.ctx.app}/jobs/${pick(i.rng, ['nightly', 'rollup', 'reindex', 'purge'])}.sh`;
      return {
        file: {
          path,
          owner: 'root',
          // The mode IS the flaw: root runs it, anyone may rewrite it.
          mode: 'rwxrwxrwx',
          sizeKb: 1,
          contents: [
            '#!/bin/sh',
            '# run from root crontab @ 03:15 — see /etc/crontab',
            'set -e',
            backref(i.needle, '# owner of record:'),
            `cd /opt/${i.ctx.app}`,
            payload(i, i.cred ? '. ./creds.env  # login' : 'REMOTE_TARGET='),
            'exec ./bin/run "$@"',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'Root cron runs a world-writable script'),
        label: 'world-writable root job',
        procs: [
          { pid: 0, user: 'root', cmd: `/bin/sh ${path}` },
        ],
      };
    },
  },
  {
    kind: 'suid_binary',
    surface: false,
    plant: (i) => {
      const name = pick(i.rng, ['netcheck', 'logrotate-helper', 'mailq-wrap', 'diskstat']);
      const path = `/usr/local/bin/${name}`;
      return {
        file: {
          path,
          owner: 'root',
          mode: 'rwsr-xr-x',
          sizeKb: num(i.rng, 12, 90),
          binary: true,
          contents: [
            `${name} 1.${num(i.rng, 0, 9)}.${num(i.rng, 0, 9)}`,
            'GCC: (Debian 10.2.1-6) 10.2.1 20210110',
            '/bin/sh -c',
            'usage: %s [-v] <target>',
            backref(i.needle, 'context='),
            payload(i, i.cred ? 'fallback_login=' : 'helper_path='),
            'error: refusing to drop privileges',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'strings',
        fact: factLine(i, 'A SUID helper with a hardcoded value in its rodata'),
        label: 'SUID binary',
      };
    },
  },
  {
    kind: 'stale_authorized_key',
    surface: false,
    plant: (i) => {
      const who = pick(i.rng, i.ctx.people);
      const path = `/home/${who}/.ssh/authorized_keys`;
      return {
        file: {
          path,
          owner: who,
          mode: 'rw-r--r--',
          sizeKb: 2,
          contents: [
            `ssh-rsa AAAAB3NzaC1yc2E${hex(i.rng, 20)}... ${who}@laptop`,
            backref(i.needle, `ssh-ed25519 AAAAC3NzaC1lZDI1${hex(i.rng, 12)}...`),
            `# ${who} left the company — key never revoked`,
            payload(i, i.cred ? '# emergency account:' : '# forwards to'),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, "A leaver's key is still authorised"),
        label: 'stale authorized_keys',
        users: [
          { name: who, uid: 0, shell: '/bin/bash', home: `/home/${who}`, note: 'inactive 400+ days' },
        ],
      };
    },
  },
  {
    kind: 'debug_port',
    surface: true,
    plant: (i) => {
      const port = num(i.rng, 4000, 9600);
      const path = `/etc/${i.ctx.app}/debug.conf`;
      return {
        file: {
          path,
          owner: 'root',
          mode: 'rw-r--r--',
          sizeKb: 1,
          contents: [
            '# enabled during the incident, never turned back off',
            'debug.listen = 0.0.0.0:' + port,
            'debug.auth = none',
            backref(i.needle, '# opened for'),
            payload(i, i.cred ? 'debug.console_login =' : 'debug.dump_target ='),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'An unauthenticated debug listener is still up'),
        label: 'unauthenticated debug port',
        services: [
          {
            port,
            proto: 'tcp',
            name: `${i.ctx.app}-debug`,
            version: `0.${num(i.rng, 1, 9)}`,
            banner: `${i.ctx.app} debug console — no auth configured (see /etc/${i.ctx.app}/debug.conf)`,
          },
        ],
      };
    },
  },
  {
    kind: 'mount_leak',
    surface: false,
    plant: (i) => {
      const path = '/etc/fstab';
      const share = pick(i.rng, ['backups', 'exports', 'archive', 'dumps']);
      return {
        file: {
          path,
          owner: 'root',
          mode: 'rw-r--r--',
          sizeKb: 2,
          contents: [
            '# <file system>  <mount point>  <type>  <options>  <dump>  <pass>',
            'UUID=' + hex(i.rng, 8) + '  /  ext4  defaults  0  1',
            `${pick(i.rng, INT_HOSTS)}:/srv/${share}  /mnt/${share}  nfs  rw,no_root_squash  0  0`,
            backref(i.needle, '# mounted for'),
            payload(i, i.cred ? '# smb fallback login:' : '# credentials file:'),
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'An NFS export mounted no_root_squash'),
        label: 'permissive mount',
      };
    },
  },
  {
    kind: 'cred_reuse',
    surface: false,
    plant: (i) => {
      const path = `/opt/${i.ctx.app}/shared/.netrc`;
      return {
        file: {
          path,
          owner: i.ctx.svcUser,
          mode: 'rw-r--r--',
          sizeKb: 1,
          contents: [
            `machine ${pick(i.rng, INT_HOSTS)}`,
            `  login ${i.ctx.svcUser}`,
            backref(i.needle, '  account'),
            `machine ${i.ctx.hostname}`,
            payload(i, i.cred ? '  login' : '  password_ref'),
            '# same password as the console. it is fine. nobody uses the console.',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        verb: 'cat',
        fact: factLine(i, 'The service password is reused on the console'),
        label: 'credential reuse',
      };
    },
  },
];

const SURFACE_FLAWS = FLAWS.filter((f) => f.surface);

// ── Payout kinds ────────────────────────────────────────────────────────────

/**
 * What the exploit is worth is decided by the flaw the chain ENDS on. Every
 * flaw maps to exactly one door, and the three doors are all reachable. This
 * is the only place a flaw is bound to a payout kind — nothing downstream
 * switches on a specific flaw, consistent with the part-1 rule that the flaw
 * library is free to grow.
 *
 *   auth  — the flaw hands over a credential (a login).
 *   proxy — the flaw exposes the perimeter (a debug listener, a served VCS).
 *   file  — the flaw leaks operational data that names a document of record.
 */
const PAYOUT_BY_FLAW: Record<FlawKind, PayoutKind> = {
  cred_reuse: 'auth',
  history_leak: 'auth',
  stale_authorized_key: 'auth',
  suid_binary: 'auth',
  debug_port: 'proxy',
  exposed_vcs: 'proxy',
  world_writable_job: 'proxy',
  verbose_error: 'file',
  backup_leak: 'file',
  key_in_config: 'file',
  env_file: 'file',
  mount_leak: 'file',
};

/** Flaws grouped by the door they open — the pool the terminal pick draws from. */
const FLAWS_BY_PAYOUT: Record<PayoutKind, FlawDef[]> = {
  auth: FLAWS.filter((f) => PAYOUT_BY_FLAW[f.kind] === 'auth'),
  proxy: FLAWS.filter((f) => PAYOUT_BY_FLAW[f.kind] === 'proxy'),
  file: FLAWS.filter((f) => PAYOUT_BY_FLAW[f.kind] === 'file'),
};

/**
 * How much weight each archetype puts on each door. A `maze` is thin-shelled
 * and internal, so its images lean toward the perimeter and its documents; a
 * `fortress` guards a hard front door, so imaging it more often yields the
 * login that skips it. Never zero — every door stays reachable on every
 * archetype, this only tilts the odds. One table, the whole balance surface.
 */
const PAYOUT_BIAS: Record<ServerArchetype, Record<PayoutKind, number>> = {
  fortress: { auth: 3, proxy: 1, file: 1 },
  maze: { auth: 1, proxy: 3, file: 2 },
  watched: { auth: 1, proxy: 1, file: 3 },
  legacy: { auth: 1, proxy: 1, file: 2 },
  adaptive: { auth: 2, proxy: 2, file: 1 },
};

/** Weighted pick of a payout kind for an archetype. */
function pickPayoutKind(rng: Rng, archetype: ServerArchetype): PayoutKind {
  const w = PAYOUT_BIAS[archetype];
  const total = w.auth + w.proxy + w.file;
  let r = rng() * total;
  if ((r -= w.auth) < 0) return 'auth';
  if ((r -= w.proxy) < 0) return 'proxy';
  return 'file';
}

// ── Decoys ──────────────────────────────────────────────────────────────────

/**
 * Filler the image would plausibly hold. Deliberately never carries a chain
 * token: a decoy is something to *read past*, not a red herring that could
 * break the grep guarantee.
 */
function buildDecoys(rng: Rng, ctx: GenCtx): ImageFile[] {
  const out: ImageFile[] = [];
  const add = (
    path: string,
    owner: string,
    mode: string,
    sizeKb: number,
    contents: string,
  ) => out.push({ path, owner, mode, sizeKb, contents });

  add('/etc/hostname', 'root', 'rw-r--r--', 1, ctx.hostname);
  add(
    '/etc/hosts',
    'root',
    'rw-r--r--',
    1,
    ['127.0.0.1\tlocalhost', `127.0.1.1\t${ctx.hostname}`, '::1\tip6-localhost'].join('\n'),
  );
  add(
    '/etc/resolv.conf',
    'root',
    'rw-r--r--',
    1,
    ['search corp', `nameserver 10.${num(rng, 1, 250)}.0.1`, 'options timeout:2'].join('\n'),
  );
  add(
    '/etc/motd',
    'root',
    'rw-r--r--',
    1,
    [
      '  Authorised use only. All sessions are recorded.',
      `  ${ctx.hostname} — managed by Infrastructure. Tickets, not DMs.`,
    ].join('\n'),
  );
  add(
    '/etc/crontab',
    'root',
    'rw-r--r--',
    2,
    [
      'SHELL=/bin/sh',
      'PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin',
      '17 *\t* * *\troot\tcd / && run-parts --report /etc/cron.hourly',
      `15 3\t* * *\troot\t/opt/${ctx.app}/jobs/nightly.sh`,
      `*/5 *\t* * *\t${ctx.svcUser}\t/opt/${ctx.app}/bin/heartbeat`,
    ].join('\n'),
  );
  add(
    `/srv/www/${ctx.app}/index.html`,
    'www-data',
    'rw-r--r--',
    num(rng, 3, 30),
    [
      '<!doctype html>',
      `<title>${ctx.app} — internal</title>`,
      '<h1>Nothing to see here</h1>',
      '<!-- built by the pipeline. do not edit by hand. (edited by hand) -->',
    ].join('\n'),
  );
  add(
    `/opt/${ctx.app}/README`,
    'root',
    'rw-r--r--',
    num(rng, 2, 12),
    [
      `${ctx.app} runtime`,
      '='.repeat(20),
      'Start:  systemctl start ' + ctx.app,
      'Logs:   /var/log/' + ctx.app,
      'Config: /etc/' + ctx.app,
      '',
      'If it breaks at 3am, page Infra. Do not restart the agent yourself.',
    ].join('\n'),
  );
  add(
    '/var/log/auth.log',
    'root',
    'rw-r-----',
    num(rng, 200, 4000),
    [
      `Mar ${num(rng, 10, 28)} 04:11:02 ${ctx.hostname} sshd[${num(rng, 1000, 9999)}]: Accepted publickey for ${ctx.svcUser}`,
      `Mar ${num(rng, 10, 28)} 04:11:02 ${ctx.hostname} sshd[${num(rng, 1000, 9999)}]: pam_unix(sshd:session): session opened`,
      `Mar ${num(rng, 10, 28)} 09:40:55 ${ctx.hostname} sudo:  ${pick(rng, ctx.people)} : TTY=pts/1 ; PWD=/ ; COMMAND=/usr/bin/tail`,
      '... (rotated)',
    ].join('\n'),
  );
  add(
    '/etc/passwd',
    'root',
    'rw-r--r--',
    2,
    [
      'root:x:0:0:root:/root:/bin/bash',
      'daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin',
      'www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin',
      `${ctx.svcUser}:x:${num(rng, 900, 999)}:${num(rng, 900, 999)}::/opt/${ctx.app}:/bin/sh`,
      ...ctx.people.map(
        (p, k) => `${p}:x:${1000 + k}:${1000 + k}::/home/${p}:/bin/bash`,
      ),
    ].join('\n'),
  );

  for (const p of ctx.people) {
    add(
      `/home/${p}/.profile`,
      p,
      'rw-r--r--',
      1,
      ['# ~/.profile', 'umask 022', `export EDITOR=${pick(rng, ['vim', 'nano', 'emacs'])}`].join('\n'),
    );
  }

  add(
    `/var/log/${ctx.app}/access.log`,
    'www-data',
    'rw-r--r--',
    num(rng, 900, 9000),
    [
      `10.0.${num(rng, 1, 250)}.${num(rng, 1, 250)} - - "GET /health HTTP/1.1" 200 2`,
      `10.0.${num(rng, 1, 250)}.${num(rng, 1, 250)} - - "GET /api/v2/status HTTP/1.1" 200 411`,
      '... (' + num(rng, 40, 900) + ' thousand more lines)',
    ].join('\n'),
  );
  add(
    '/tmp/.X11-unix/README',
    'root',
    'rw-r--r--',
    1,
    'nothing here. somebody always looks.',
  );

  return out;
}

// ── Image assembly ──────────────────────────────────────────────────────────

/** How many links the chain runs, by security level. */
function chainLengthFor(sec: number): number {
  return Math.max(2, Math.min(5, 1 + Math.round(sec * 0.8)));
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

function buildImage(server: WorldServer, worldSeed: number): SystemImage {
  // Same mixing as FileSystemEngine.buildFiles: stable within a save, different
  // across identities, so nobody's notes survive a reroll.
  const rng = mulberry32((hashString(`cold:${server.id}`) ^ 0x2545f491) + worldSeed);
  const sec = Math.max(1, Math.min(5, server.securityLevel));

  const app = pick(rng, APPS);
  const hostname = `${app}-${pick(rng, ['web', 'app', 'core', 'edge', 'db'])}0${num(rng, 1, 9)}`;
  const svcUser = pick(rng, SVC_USERS);
  const peopleCount = num(rng, 2, 5);
  const people: string[] = [];
  while (people.length < peopleCount) {
    const p = pick(rng, PEOPLE);
    if (!people.includes(p)) people.push(p);
  }
  const ctx: GenCtx = { app, hostname, people, svcUser };

  // ── Compose the chain ────────────────────────────────────────────────────
  // Link 0 is always a surface flaw, so an image is never a locked box; every
  // later link is planted carrying the previous token, so `grep` always reaches
  // it. Solvability is a property of construction, not of a search.
  //
  // The chain's *last* flaw is chosen deliberately, because it decides the
  // payout (see PAYOUT_BY_FLAW). The door is drawn per archetype so a fortress
  // more often yields the login that skips its hard front door and a maze more
  // often opens its perimeter — but every door stays reachable everywhere.
  const len = chainLengthFor(sec);
  const archetype = ArchetypeEngine.resolve(server);
  const payoutKind = pickPayoutKind(rng, archetype);

  const terminal = pick(rng, FLAWS_BY_PAYOUT[payoutKind]);
  const surface = pick(
    rng,
    SURFACE_FLAWS.filter((f) => f.kind !== terminal.kind),
  );
  const usedKinds = new Set<FlawKind>([surface.kind, terminal.kind]);
  const middle = FLAWS.filter((f) => !usedKinds.has(f.kind))
    .map((f) => ({ f, k: rng() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.f);

  const order: FlawDef[] = [surface];
  for (let i = 0; i < len - 2; i++) order.push(middle[i]!);
  if (len >= 2) order.push(terminal);

  const finalCred = {
    user: rng() < 0.45 ? svcUser : pick(rng, people),
    secret: secretOf(rng),
  };

  const chain: ColdLink[] = [];
  const files: ImageFile[] = [];
  const extraServices: ImageService[] = [];
  const extraProcs: ImageProc[] = [];
  const extraUsers: ImageUser[] = [];

  let needle = '';
  for (let i = 0; i < order.length; i++) {
    const def = order[i]!;
    const isLast = i === order.length - 1;
    const yieldKind: FactKind = pick(rng, ['user', 'host', 'path', 'key'] as FactKind[]);
    const yields = isLast ? '' : mintFact(rng, yieldKind, ctx);

    const planted = def.plant({
      rng,
      ctx,
      needle,
      yields,
      yieldKind,
      cred: isLast ? finalCred : null,
    });

    chain.push({
      id: `l${i}`,
      flaw: def.kind,
      path: planted.file.path,
      verb: planted.verb,
      needle,
      yields,
      yieldKind,
      fact: planted.fact,
      label: planted.label,
    });
    files.push(planted.file);
    if (planted.services) extraServices.push(...planted.services);
    if (planted.procs) extraProcs.push(...planted.procs);
    if (planted.users) extraUsers.push(...planted.users);

    needle = yields;
  }

  // ── Surface: users, services, processes ──────────────────────────────────
  const users: ImageUser[] = [
    { name: 'root', uid: 0, shell: '/bin/bash', home: '/root' },
    { name: 'www-data', uid: 33, shell: '/usr/sbin/nologin', home: '/var/www' },
    { name: svcUser, uid: num(rng, 900, 999), shell: '/bin/sh', home: `/opt/${app}` },
    ...people.map((p, k) => ({
      name: p,
      uid: 1000 + k,
      shell: pick(rng, SHELLS),
      home: `/home/${p}`,
    })),
  ];
  for (const u of extraUsers) {
    const at = users.findIndex((x) => x.name === u.name);
    if (at >= 0) users[at] = { ...users[at]!, note: u.note };
    else users.push({ ...u, uid: 1000 + users.length });
  }

  const services: ImageService[] = [
    {
      port: 22,
      proto: 'tcp',
      name: 'ssh',
      version: `OpenSSH ${num(rng, 6, 9)}.${num(rng, 0, 9)}p1`,
      banner: `SSH-2.0-OpenSSH_${num(rng, 6, 9)}.${num(rng, 0, 9)}`,
    },
    {
      port: 80,
      proto: 'tcp',
      name: 'http',
      version: pick(rng, ['nginx/1.18.0', 'Apache/2.4.41', 'nginx/1.14.2']),
      // The surface always points somewhere: the webroot is named here, which
      // is how a player with no token in hand knows where to start.
      banner: `serving /srv/www/${app}`,
    },
    ...extraServices,
  ];
  if (rng() < 0.6) {
    services.push({
      port: pick(rng, [3306, 5432, 6379, 27017]),
      proto: 'tcp',
      name: pick(rng, ['mysql', 'postgres', 'redis', 'mongod']),
      version: `${num(rng, 3, 14)}.${num(rng, 0, 9)}`,
      banner: 'bound to 0.0.0.0 — firewall assumed',
    });
  }

  const procs: ImageProc[] = [
    { pid: 1, user: 'root', cmd: '/sbin/init' },
    { pid: num(rng, 400, 900), user: 'root', cmd: '/usr/sbin/sshd -D' },
    {
      pid: num(rng, 900, 1400),
      user: 'www-data',
      cmd: `nginx: worker process (/srv/www/${app})`,
    },
    {
      pid: num(rng, 1400, 2200),
      user: svcUser,
      cmd: `/opt/${app}/bin/agent --config /etc/${app}`,
    },
    ...extraProcs.map((p) => ({ ...p, pid: num(rng, 2200, 9000) })),
  ];

  files.push(...buildDecoys(rng, ctx));
  // Home directories for anyone the chain named but the decoys did not cover.
  files.sort((a, b) => a.path.localeCompare(b.path));

  return {
    serverId: server.id,
    hostname,
    os: pick(rng, OS_NAMES),
    kernel: `${num(rng, 3, 5)}.${num(rng, 4, 19)}.0-${num(rng, 20, 190)}`,
    users,
    services,
    procs,
    files,
    chain,
    payoutKind,
  };
}

// ── Cache ───────────────────────────────────────────────────────────────────

const cache = new Map<string, SystemImage>();
const cacheKey = (id: string, seed: number) => `${id}:${seed}`;

// ── Public API ──────────────────────────────────────────────────────────────

export const ColdEngine = {
  /**
   * Which targets can be imaged: all of them but your own gateway. Every
   * machine has a disk, users and listening services, so there is no host a
   * cold approach makes no sense against — and `securityLevel` already scales
   * the chain, so a soft box is a short read rather than a forbidden one.
   *
   * This deliberately does NOT gate on the archetype. The first version excluded
   * `legacy`, reasoning that a box which yields information rather than a hard
   * front door is not worth imaging. That was wrong twice over: `isp` and
   * `darknet` both default to `legacy`, so the button vanished from every target
   * a new agent can actually reach — and `legacy` is described in
   * `ArchetypeEngine` as the *read-the-files* archetype, which makes it the best
   * fit for this mode rather than the worst.
   */
  hasImage(server: WorldServer): boolean {
    return server.type !== 'gateway';
  },

  /** The generated host. Cached per (server, seed); stable within a save. */
  imageFor(server: WorldServer, worldSeed: number): SystemImage {
    const key = cacheKey(server.id, worldSeed);
    const hit = cache.get(key);
    if (hit) return hit;
    const built = buildImage(server, worldSeed);
    cache.set(key, built);
    return built;
  },

  /** Drop the cache — call when the world seed changes (new identity / load). */
  clearCache(): void {
    cache.clear();
  },

  chainLengthFor,

  // ── Partial capture ────────────────────────────────────────────────────────

  /**
   * How complete a reconstruction your `scanner` produces, 0..1. You never
   * scrape the live host — your rig assembles a picture from what leaks, and a
   * better rig assembles more. Monotone in scanner level; even the stock board
   * reconstructs enough to start, a maxed one reconstructs the whole disk.
   */
  completenessForScanner(scannerLevel: number): number {
    const table: Record<number, number> = {
      0: 0.35,
      1: 0.45,
      2: 0.6,
      3: 0.72,
      4: 0.85,
      5: 1,
    };
    const lvl = Math.max(0, Math.min(5, Math.floor(scannerLevel)));
    return table[lvl] ?? 1;
  },

  /**
   * How long a reconstruction takes, in ticks, by scanner level. Mirrors the
   * scanner probe's shape (a better rig assembles the picture faster) but runs
   * longer — this is a whole disk image, not resolving one ghost. Monotone:
   * a higher scanner is never slower. The shortest is a brief wait, the longest
   * a "start it and go do something else," never a wall.
   */
  reconstructionTicksFor(scannerLevel: number): number {
    const table: Record<number, number> = {
      0: 70,
      1: 55,
      2: 42,
      3: 30,
      4: 22,
      5: 16,
    };
    const lvl = Math.max(0, Math.min(5, Math.floor(scannerLevel)));
    return table[lvl] ?? 55;
  },

  /**
   * How many chain links a capture of the given completeness reconstructs — a
   * contiguous prefix from link 0. Always at least 1 (the surface flaw is what
   * makes a capture worth opening), never more than the whole chain.
   */
  capturedDepthFor(chainLength: number, completeness: number): number {
    if (chainLength <= 0) return 0;
    const c = Math.max(0, Math.min(1, completeness));
    return Math.max(1, Math.min(chainLength, Math.round(c * chainLength)));
  },

  /**
   * The capture the player actually holds: the full image narrowed to what
   * their reconstruction reached. The `chain` stays whole (so the reward tiers
   * against the real length, and the window can show "3 of 5"), but the FILES
   * of links beyond the captured depth are removed — you cannot read what your
   * rig never reconstructed, so those links can't be banked offline. The
   * surface (services / procs / users) is always fully present.
   *
   * A full completeness (or a raw ground-truth image) returns an equivalent
   * capture with `capturedDepth === chain.length`, so nothing changes for a
   * maxed scanner.
   */
  capturedView(image: SystemImage, completeness: number): SystemImage {
    const depth = this.capturedDepthFor(image.chain.length, completeness);
    if (depth >= image.chain.length) {
      return { ...image, capturedDepth: image.chain.length };
    }
    // Paths of the chain artifacts beyond the captured depth — the files your
    // rig did not reconstruct.
    const beyond = new Set(image.chain.slice(depth).map((l) => l.path));
    return {
      ...image,
      files: image.files.filter((f) => !beyond.has(f.path)),
      capturedDepth: depth,
    };
  },

  /** Is this chain link inside the captured prefix (readable offline)? */
  linkInCapture(image: SystemImage, linkIndex: number): boolean {
    return linkIndex < (image.capturedDepth ?? image.chain.length);
  },

  isStale(image: ColdImage, currentTick: number): boolean {
    return currentTick - image.acquiredTick >= IMAGE_STALE_TICKS;
  },

  remainingTicks(image: ColdImage, currentTick: number): number {
    return Math.max(0, IMAGE_STALE_TICKS - (currentTick - image.acquiredTick));
  },

  // ── Noise ────────────────────────────────────────────────────────────────

  /** What a verb costs. A sweep across the whole tree is the expensive one. */
  noiseCost(verb: ColdVerb, broad = false): number {
    if (verb === 'grep') return broad ? VERB_NOISE.grep_global : VERB_NOISE.grep;
    return VERB_NOISE[verb];
  },

  /**
   * What THIS read costs, given how many you have already made against this
   * image. Searches stay flat — it is the volume of files pulled that gives you
   * away, not the fact that you looked something up.
   */
  readCost(verb: 'cat' | 'strings', readsSoFar: number): number {
    return VERB_NOISE[verb] + readEscalation(readsSoFar);
  },

  /**
   * Heat charged for crossing a noise threshold between two readings. Returns 0
   * when no line was crossed, so the caller can apply it unconditionally.
   */
  noiseHeat(prev: number, next: number): number {
    let heat = 0;
    for (const t of NOISE_THRESHOLDS) {
      if (prev < t.at && next >= t.at) heat += t.heat;
    }
    return heat;
  },

  isBurned(noise: number): boolean {
    return noise >= NOISE_BURN;
  },

  // ── Chain resolution ─────────────────────────────────────────────────────

  /** The link an artifact path belongs to, if any. */
  linkAtPath(chain: ColdLink[], path: string): ColdLink | undefined {
    return chain.find((l) => l.path === path);
  },

  /**
   * Evidence is banked in whatever order you find it. There is deliberately no
   * ordering lock: if a lucky sweep turns up the last artifact, you have read
   * it, and pretending otherwise is the kind of hidden state that makes a
   * simulation feel like a quiz.
   *
   * The chain is protected by the *scoring* instead — `outcomeFor` counts how
   * many flaws you hold, so shortcutting to the end yields one link out of
   * five, which is a `fail`. The only way to a full credential is to have the
   * whole picture, by deduction (cheap) or by reading everything (loud).
   */
  canBank(found: string[], linkId: string): boolean {
    return !found.includes(linkId);
  },

  /**
   * Tier the chain. A complete chain is a privileged login; getting halfway is
   * a real but lesser account, which is why it still pre-solves part of the
   * auth phase. Mirrors PhishingEngine.outcomeFor's shape exactly.
   */
  outcomeFor(chain: ColdLink[], found: string[]): ColdOutcome {
    const total = chain.length;
    const n = chain.filter((l) => found.includes(l.id)).length;
    if (total === 0) return { tier: 'fail', quality: 0, found: 0, total: 0 };
    if (n >= total) return { tier: 'full', quality: 1, found: n, total };
    if (n >= Math.ceil(total / 2)) return { tier: 'partial', quality: 0.5, found: n, total };
    return { tier: 'fail', quality: 0, found: n, total };
  },

  /** The door a flaw opens. The single binding of flaw → payout. */
  payoutKindForFlaw(flaw: FlawKind): PayoutKind {
    return PAYOUT_BY_FLAW[flaw];
  },

  /** The door this chain opens — decided by the flaw it ends on. */
  payoutKindFor(chain: ColdLink[]): PayoutKind {
    const last = chain[chain.length - 1];
    return last ? PAYOUT_BY_FLAW[last.flaw] : 'auth';
  },

  /** A one-line, player-facing description of what a finished exploit opens. */
  payoutLabel(kind: PayoutKind): string {
    switch (kind) {
      case 'auth':
        return 'a login — pre-solves the password phase';
      case 'proxy':
        return 'the perimeter — pre-decodes the proxy layer';
      case 'file':
        return 'the target document — skips the search inside';
    }
  },

  /** The short tag for the payout, for tight readouts. */
  payoutTag(kind: PayoutKind): string {
    return kind === 'auth' ? 'LOGIN' : kind === 'proxy' ? 'PERIMETER' : 'DOCUMENT';
  },

  /** The credential the finished chain spells out — for the exploit readout. */
  finalCredential(chain: ColdLink[]): { user: string; secret: string } | null {
    const last = chain[chain.length - 1];
    if (!last) return null;
    const m = last.fact.match(/login ([^\s:]+) : (.+)$/);
    return m ? { user: m[1]!, secret: m[2]! } : null;
  },

  // ── Queries the shell and the browser both run ───────────────────────────

  /** Directory entries: immediate child dirs (with a trailing /) then files. */
  listDir(image: SystemImage, path: string): { dirs: string[]; files: ImageFile[] } {
    const base = path === '/' ? '' : path.replace(/\/+$/, '');
    const dirs = new Set<string>();
    const files: ImageFile[] = [];
    for (const f of image.files) {
      if (!f.path.startsWith(base + '/')) continue;
      const rest = f.path.slice(base.length + 1);
      const slash = rest.indexOf('/');
      if (slash === -1) files.push(f);
      else dirs.add(rest.slice(0, slash));
    }
    return { dirs: [...dirs].sort(), files: files.sort((a, b) => a.path.localeCompare(b.path)) };
  },

  /** Every directory in the image, for the tree browser. */
  allDirs(image: SystemImage): string[] {
    const set = new Set<string>(['/']);
    for (const f of image.files) {
      const parts = f.path.split('/').filter(Boolean);
      for (let i = 1; i < parts.length; i++) set.add('/' + parts.slice(0, i).join('/'));
    }
    return [...set].sort();
  },

  readFile(image: SystemImage, path: string): ImageFile | undefined {
    return image.files.find((f) => f.path === path);
  },

  /**
   * Content search. Scoped to a subtree when a path is given — which is the
   * cheap version, and the reason knowing *where* to look is worth something.
   */
  grep(
    image: SystemImage,
    term: string,
    path?: string,
  ): Array<{ path: string; line: string }> {
    const needle = term.toLowerCase();
    if (!needle) return [];
    const scope = path && path !== '/' ? path.replace(/\/+$/, '') : null;
    const out: Array<{ path: string; line: string }> = [];
    for (const f of image.files) {
      if (scope && !(f.path === scope || f.path.startsWith(scope + '/'))) continue;
      for (const line of f.contents.split('\n')) {
        if (line.toLowerCase().includes(needle)) out.push({ path: f.path, line: line.trim() });
      }
    }
    return out;
  },

  /** Path search — `find` looks at names, `grep` looks at bodies. */
  findPath(image: SystemImage, term: string): string[] {
    const needle = term.toLowerCase().replace(/^\*+|\*+$/g, '');
    if (!needle) return [];
    return image.files
      .filter((f) => f.path.toLowerCase().includes(needle))
      .map((f) => f.path);
  },

  /** What `cat` shows for a binary — the bytes, not the strings. */
  binaryNoise(file: ImageFile): string {
    const rng = mulberry32(hashString(file.path));
    const glyphs = '^@^A^B^C^D\\0\\x7f?????????ELF><@';
    let out = '';
    for (let i = 0; i < 220; i++) out += glyphs[Math.floor(rng() * glyphs.length)];
    return out;
  },

  dirOf,
};
