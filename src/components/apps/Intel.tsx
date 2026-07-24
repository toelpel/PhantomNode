import { useMemo, useState } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { getPopulation } from '../../engine/IdentityEngine';
import { getServerById } from '../../data/servers';
import { IntelEngine } from '../../engine/IntelEngine';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';
import type { IntelDossier } from '../../types/intel';
import type { RecordKind } from '../../types/identity';

const KIND_LABEL: Record<RecordKind, string> = {
  civil: 'CIVIL',
  criminal: 'CRIMINAL',
  academic: 'ACADEMIC',
  financial: 'FINANCIAL',
};

function serverName(id: string): string {
  return getServerById(id)?.name ?? id;
}

/** The record body for the selected kind, rendered plainly. */
function RecordBody({ dossier, kind }: { dossier: IntelDossier; kind: RecordKind }) {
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
          f.history.slice(0, 12).map((t, i) => (
            <div key={i} className="text-[11px] text-muted tabular-nums">
              {t.direction === 'to' ? '→' : '←'} ¢{t.amount.toLocaleString()}{' '}
              <span className="text-text">{t.counterpartyId}</span>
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
  const [tab, setTab] = useState<'people' | 'facts'>('people');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const dossiers = useMemo(
    () => IntelEngine.dossiersFrom(captured, getPopulation()),
    [captured],
  );
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return dossiers;
    return dossiers.filter(
      (d) =>
        d.identity.name.toLowerCase().includes(needle) ||
        d.hosts.some((h) => serverName(h).toLowerCase().includes(needle)),
    );
  }, [dossiers, q]);

  const selected =
    filtered.find((d) => d.identity.id === selectedId) ?? filtered[0] ?? null;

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
          </button>
        ))}
      </div>

      {tab === 'facts' ? (
        <div className="flex-1 flex items-center justify-center text-muted italic type-micro">
          Facts — Cold Approach logins &amp; credentials — arrive in the next build.
        </div>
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
              className="mb-2 w-full bg-background border border-border px-2 py-1 text-[11px] text-text placeholder:text-muted/60 outline-none focus:border-primary"
            />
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
                </div>
                {selected.seenKinds.map((kind) => (
                  <div key={kind} className="mb-3">
                    <div className="type-micro text-accent tracking-[0.2em] mb-1">
                      {KIND_LABEL[kind]}
                    </div>
                    <RecordBody dossier={selected} kind={kind} />
                  </div>
                ))}
                {(['civil', 'criminal', 'academic', 'financial'] as const).filter(
                  (k) => !selected.seenKinds.includes(k),
                ).length > 0 && (
                  <div className="text-[10px] text-muted/60 italic border-t border-border pt-2">
                    not yet read:{' '}
                    {(['civil', 'criminal', 'academic', 'financial'] as const)
                      .filter((k) => !selected.seenKinds.includes(k))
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
