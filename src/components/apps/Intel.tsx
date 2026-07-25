import { useMemo, useState } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { useNetworkStore } from '../../store/networkStore';
import { useGameStore } from '../../store/gameStore';
import { getPopulation } from '../../engine/IdentityEngine';
import { getServerById } from '../../data/servers';
import { IntelEngine } from '../../engine/IntelEngine';
import { PhishingEngine } from '../../engine/PhishingEngine';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';
import type { CapturedFact, IntelDossier } from '../../types/intel';
import type { Credential } from '../../types/phishing';
import type { RecordKind } from '../../types/identity';

const FACT_KIND: Record<CapturedFact['kind'], { label: string; color: string }> = {
  login: { label: 'LOGIN', color: 'text-primary' },
  host: { label: 'HOST', color: 'text-accent' },
  token: { label: 'TOKEN', color: 'text-[#e0a020]' },
};

/**
 * FACTS — the discrete things you learned that aren't a person. Cold Approach
 * logins (the ones the game used to throw away), internal hosts and tokens,
 * grouped by host; plus the credentials you hold, shown as active or rotated.
 */
function FactsTab({
  facts,
  credentials,
  tick,
  q,
  setQ,
}: {
  facts: CapturedFact[];
  credentials: Credential[];
  tick: number;
  q: string;
  setQ: (v: string) => void;
}) {
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? facts.filter(
        (f) =>
          f.serverName.toLowerCase().includes(needle) ||
          f.value.toLowerCase().includes(needle) ||
          f.label.toLowerCase().includes(needle),
      )
    : facts;
  // Group by host, freshest fact first within a host.
  const byServer = new Map<string, CapturedFact[]>();
  for (const f of [...shown].sort((a, b) => b.tick - a.tick)) {
    const list = byServer.get(f.serverId);
    if (list) list.push(f);
    else byServer.set(f.serverId, [f]);
  }
  const credFor = (serverId: string) =>
    credentials.find((c) => c.serverId === serverId);

  if (facts.length === 0) {
    return (
      <EmptyState
        glyph="terminal"
        title="No facts yet"
        body="Work a target with the Cold Approach — the login you deduce, and the internal hosts and tokens the flaw chain hands over, are kept here. Held credentials show up too."
        action={{ label: 'Enable it in settings', app: 'netmap' }}
        footnote="The login you earn is finally something you keep, not a boolean."
      />
    );
  }

  return (
    <div className="flex-1 overflow-y-auto pr-1">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="search host / value…"
        className="mb-2 w-full bg-background border border-border px-2 py-1 text-[11px] text-text placeholder:text-muted/60 outline-none focus:border-primary"
      />
      {[...byServer.entries()].map(([serverId, list]) => {
        const cred = credFor(serverId);
        const fresh = cred && PhishingEngine.credentialFresh(cred, tick);
        return (
          <div key={serverId} className="mb-3 border-l-2 border-border pl-2">
            <div className="flex items-center justify-between mb-1">
              <span className="type-micro text-primary tracking-[0.2em]">
                {list[0]!.serverName}
              </span>
              {cred && (
                <span
                  className={`type-micro tracking-widest ${fresh ? 'text-primary' : 'text-muted'}`}
                  title={fresh ? 'A credential for this host is still active — auth is pre-solved.' : 'The credential rotated — the fact you learned stands, but you would need to re-pull to use it.'}
                >
                  {fresh ? '◈ CRED ACTIVE' : '◌ CRED ROTATED'}
                </span>
              )}
            </div>
            {list.map((f, i) => (
              <div key={i} className="flex items-baseline gap-2 text-[11px] mb-0.5">
                <span className={`type-micro tracking-widest ${FACT_KIND[f.kind].color}`}>
                  [{FACT_KIND[f.kind].label}]
                </span>
                <span className="text-text break-all">{f.value}</span>
                <span className="text-muted/60 ml-auto shrink-0">{f.label}</span>
              </div>
            ))}
          </div>
        );
      })}
      {shown.length === 0 && (
        <div className="text-muted italic text-[10px] px-1 py-2">no match</div>
      )}
    </div>
  );
}

const KIND_LABEL: Record<RecordKind, string> = {
  civil: 'CIVIL',
  criminal: 'CRIMINAL',
  academic: 'ACADEMIC',
  financial: 'FINANCIAL',
  telecom: 'TELECOM',
};

/** All record kinds in display order — one source so new kinds show everywhere. */
const RECORD_KINDS: readonly RecordKind[] = [
  'civil',
  'criminal',
  'academic',
  'financial',
  'telecom',
];

function serverName(id: string): string {
  return getServerById(id)?.name ?? id;
}

/** The record body for the selected kind, rendered plainly. */
function RecordBody({
  dossier,
  kind,
  nameOf,
  onOpen,
}: {
  dossier: IntelDossier;
  kind: RecordKind;
  /** Resolve a counterparty id to a captured person's name, or null if not read. */
  nameOf: (id: string) => string | null;
  onOpen: (identityId: string) => void;
}) {
  if (kind === 'civil' && dossier.civil) {
    const c = dossier.civil;
    return (
      <div className="space-y-0.5">
        <Row k="name" v={dossier.identity.name} />
        <Row k="citizen id" v={c.ssn} />
        <Row k="date of birth" v={c.dob} />
        <Row k="marital" v={c.marital} />
        <Row k="status" v={c.deceased ? 'DECEASED' : c.status} danger={c.deceased} />
      </div>
    );
  }
  if (kind === 'criminal' && dossier.criminal) {
    const cr = dossier.criminal;
    return cr.convictions.length === 0 ? (
      <div className="text-muted italic">no convictions on file</div>
    ) : (
      <div className="space-y-0.5">
        {cr.convictions.map((v, i) => (
          <Row key={i} k={String(v.year)} v={v.charge} />
        ))}
      </div>
    );
  }
  if (kind === 'academic' && dossier.academic) {
    const a = dossier.academic;
    return (
      <div className="space-y-0.5">
        <Row k="degree" v={a.hasDegree ? (a.degreeClass ?? 'yes') : 'none'} />
        {a.qualifications.map((q, i) => (
          <Row key={i} k={`${q.field} (${q.year})`} v={q.grade} />
        ))}
      </div>
    );
  }
  if (kind === 'financial' && dossier.financial) {
    const f = dossier.financial;
    return (
      <div className="space-y-0.5">
        <Row k="bank" v={serverName(f.bankServerId)} />
        <Row k="balance" v={`¢${f.balance.toLocaleString()}`} />
        <Row k="loan" v={f.loan > 0 ? `¢${f.loan.toLocaleString()}` : '—'} />
        <div className="pt-1 text-muted type-micro tracking-widest">TRANSFER HISTORY</div>
        {f.history.length === 0 ? (
          <div className="text-muted italic">no transfers on file</div>
        ) : (
          f.history.slice(0, 12).map((t, i) => {
            // Follow the money: a counterparty whose record you've read resolves
            // to their name and jumps to their dossier; one you haven't stays a
            // raw id — go hack them to find out who it is.
            const name = nameOf(t.counterpartyId);
            return (
              <div key={i} className="text-[11px] text-muted tabular-nums">
                {t.direction === 'to' ? '→' : '←'} ¢{t.amount.toLocaleString()}{' '}
                {name ? (
                  <button
                    type="button"
                    onClick={() => onOpen(t.counterpartyId)}
                    className="text-primary hover:underline"
                    title="open this person's dossier"
                  >
                    {name}
                  </button>
                ) : (
                  <span className="text-muted/70">{t.counterpartyId}</span>
                )}
              </div>
            );
          })
        )}
      </div>
    );
  }
  if (kind === 'telecom' && dossier.telecom) {
    const t = dossier.telecom;
    return (
      <div className="space-y-0.5">
        <Row k="number" v={t.number} />
        <Row k="home city" v={t.homeCity} />
        <div className="pt-1 text-muted type-micro tracking-widest">MOVEMENT TRAIL</div>
        {t.trail.length === 0 ? (
          <div className="text-muted italic">no location pings on file</div>
        ) : (
          t.trail.map((p, i) => (
            <div key={i} className="text-[11px] text-muted tabular-nums">
              <span className="text-muted/70">#{p.tick}</span>{' '}
              <span className={p.place === t.homeCity ? 'text-muted' : 'text-text'}>
                {p.place}
              </span>
              {p.place !== t.homeCity && (
                <span className="text-accent/70"> · away</span>
              )}
            </div>
          ))
        )}
      </div>
    );
  }
  return <div className="text-muted italic">record not captured</div>;
}

function Row({ k, v, danger }: { k: string; v: string; danger?: boolean }) {
  return (
    <div className="flex justify-between gap-3 text-[11px]">
      <span className="text-muted">{k}</span>
      <span className={danger ? 'text-danger' : 'text-text'}>{v}</span>
    </div>
  );
}

/**
 * The Intel app — a dossier of the people the player has actually seen. Records
 * read during hacks (peek / cat / steal a `.rec`) are captured automatically and
 * assembled here, threaded across the databases the player visited. It never
 * browses the whole population — only what has been observed.
 */
export function Intel() {
  const captured = usePlayerStore((s) => s.capturedIntel);
  const facts = usePlayerStore((s) => s.capturedFacts);
  const credentials = usePlayerStore((s) => s.credentials);
  const vault = usePlayerStore((s) => s.vault);
  const currentTick = useNetworkStore((s) => s.currentTick);
  const openApp = useGameStore((s) => s.toggleAppFromLauncher);
  const [tab, setTab] = useState<'people' | 'facts'>('people');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [kindFilter, setKindFilter] = useState<RecordKind | null>(null);

  const dossiers = useMemo(
    () => IntelEngine.dossiersFrom(captured, getPopulation()),
    [captured],
  );
  const byId = useMemo(
    () => new Map(dossiers.map((d) => [d.identity.id, d])),
    [dossiers],
  );
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return dossiers.filter(
      (d) =>
        (!kindFilter || d.seenKinds.includes(kindFilter)) &&
        (!needle ||
          d.identity.name.toLowerCase().includes(needle) ||
          d.hosts.some((h) => serverName(h).toLowerCase().includes(needle))),
    );
  }, [dossiers, q, kindFilter]);

  const selected =
    filtered.find((d) => d.identity.id === selectedId) ?? filtered[0] ?? null;

  // A counterparty resolves to a name only if you've read their record.
  const nameOf = (id: string) => byId.get(id)?.identity.name ?? null;
  const openDossier = (id: string) => {
    setTab('people');
    setSelectedId(id);
  };
  // A file you stole about this person, if any — inventory meets memory.
  const stolenAsset = selected
    ? vault.find((a) => a.identityId === selected.identity.id && !a.sold)
    : undefined;

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title="Intel" meta={`${dossiers.length} dossier${dossiers.length === 1 ? '' : 's'}`}>
        <HeaderPill tone="muted">WHAT YOU'VE SEEN</HeaderPill>
      </AppHeader>

      <div className="flex gap-1 border-b border-border mb-2">
        {(['people', 'facts'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={[
              'px-3 py-1 type-micro tracking-[0.2em] border-b-2',
              tab === t ? 'border-primary text-primary' : 'border-transparent text-muted',
            ].join(' ')}
          >
            {t.toUpperCase()}
            {t === 'people' && dossiers.length > 0 ? ` ${dossiers.length}` : ''}
            {t === 'facts' && facts.length > 0 ? ` ${facts.length}` : ''}
          </button>
        ))}
      </div>

      {tab === 'facts' ? (
        <FactsTab facts={facts} credentials={credentials} tick={currentTick} q={q} setQ={setQ} />
      ) : dossiers.length === 0 ? (
        <EmptyState
          glyph="leads"
          title="No intel yet"
          body="Read someone's record on a Civil Registry, Criminal Database, Academic Registry or a bank, and they'll be assembled into a dossier here — across every database you've seen them in."
          action={{ label: 'Find a target', app: 'netmap' }}
          footnote="You only ever see what you've read. This is memory, not omniscience."
        />
      ) : (
        <div className="flex-1 flex min-h-0">
          <div className="w-[220px] border-r border-border pr-2 flex flex-col">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="search name / host…"
              className="mb-1 w-full bg-background border border-border px-2 py-1 text-[11px] text-text placeholder:text-muted/60 outline-none focus:border-primary"
            />
            <div className="flex gap-0.5 mb-2">
              {([null, ...RECORD_KINDS] as const).map((k) => (
                <button
                  key={k ?? 'all'}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={[
                    'px-1 py-0.5 text-[9px] tracking-widest border',
                    kindFilter === k
                      ? 'border-primary text-primary'
                      : 'border-border text-muted hover:text-accent',
                  ].join(' ')}
                >
                  {k ? KIND_LABEL[k][0] : 'ALL'}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.map((d) => (
                <button
                  key={d.identity.id}
                  type="button"
                  onClick={() => setSelectedId(d.identity.id)}
                  className={[
                    'block w-full text-left px-1.5 py-1 mb-0.5 border-l-2',
                    d.identity.id === selected?.identity.id
                      ? 'border-primary bg-background text-primary'
                      : 'border-accent text-accent hover:text-primary',
                  ].join(' ')}
                >
                  <div className="text-[11px] truncate">
                    {d.identity.name}
                    {d.identity.isAgent && (
                      <span className="text-danger" title="rival operator"> ◈</span>
                    )}
                  </div>
                  <div className="text-[9px] text-muted truncate">
                    {d.seenKinds.map((k) => KIND_LABEL[k][0]).join('·')} · {d.hosts.length} host
                    {d.hosts.length === 1 ? '' : 's'}
                  </div>
                </button>
              ))}
              {filtered.length === 0 && (
                <div className="text-muted italic text-[10px] px-1 py-2">no match</div>
              )}
            </div>
          </div>

          <div className="flex-1 pl-3 overflow-y-auto">
            {selected ? (
              <>
                <div className="border-b border-border pb-2 mb-2">
                  <div className="text-primary tracking-widest">
                    {selected.identity.name}
                    {selected.identity.handle && (
                      <span className="text-danger"> · {selected.identity.handle}</span>
                    )}
                  </div>
                  <div className="text-[10px] text-muted">
                    seen on {selected.hosts.map(serverName).join(', ')}
                  </div>
                  {stolenAsset && (
                    <button
                      type="button"
                      onClick={() => openApp('vault')}
                      title="You hold a stolen file about this person — open the Vault"
                      className="mt-1 text-[10px] text-primary hover:underline"
                    >
                      ◆ stolen file held: {stolenAsset.filename} → Vault
                    </button>
                  )}
                </div>
                {selected.seenKinds.map((kind) => (
                  <div key={kind} className="mb-3">
                    <div className="type-micro text-accent tracking-[0.2em] mb-1">
                      {KIND_LABEL[kind]}
                    </div>
                    <RecordBody
                      dossier={selected}
                      kind={kind}
                      nameOf={nameOf}
                      onOpen={openDossier}
                    />
                  </div>
                ))}
                {RECORD_KINDS.filter(
                  (k) => !selected.seenKinds.includes(k),
                ).length > 0 && (
                  <div className="text-[10px] text-muted/60 italic border-t border-border pt-2">
                    not yet read:{' '}
                    {RECORD_KINDS.filter((k) => !selected.seenKinds.includes(k))
                      .map((k) => KIND_LABEL[k].toLowerCase())
                      .join(', ')}{' '}
                    — hack the right database to fill them in.
                  </div>
                )}
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-muted italic">
                Select a dossier.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
