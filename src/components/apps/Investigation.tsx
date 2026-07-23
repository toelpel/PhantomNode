import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { getServerById } from '../../data/servers';
import type { Lead } from '../../types/lead';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';

/**
 * The Investigation Board — leads pulled from hacks pin up here as a corkboard,
 * grouped by the thread (investigation) they belong to. Following one reveals
 * its target on the NetMap and drops a linked contract onto the board.
 */

/** A friendly label for a thread — the authored S1 arc gets a name. */
function threadLabel(lead: Lead): string {
  if (lead.threadId === 'phantom-node') return 'PHANTOM NODE · S1';
  return 'FIELD LEAD';
}

function serverName(id: string): string {
  return getServerById(id)?.name ?? id;
}

export function Investigation() {
  const leads = useGameStore((s) => s.leads);
  const followLead = useGameStore((s) => s.followLead);

  const open = leads.filter((l) => !l.followed);
  const openLeads = open.length;
  const followed = leads.filter((l) => l.followed);

  // Group open leads by thread so a chain reads as one investigation.
  const threads = new Map<string, Lead[]>();
  for (const lead of open) {
    const arr = threads.get(lead.threadId) ?? [];
    arr.push(lead);
    threads.set(lead.threadId, arr);
  }

  return (
    <div className="h-full flex flex-col font-mono text-[12px] text-text">
      <AppHeader
        title="Investigation"
        meta={
          leads.some((l) => !l.followed)
            ? 'follow a lead → reveals its target and drops a contract'
            : undefined
        }
      >
        <HeaderPill tone={openLeads > 0 ? 'accent' : 'muted'}>
          {openLeads} OPEN
        </HeaderPill>
      </AppHeader>

      <div className="flex-1 overflow-y-auto pr-1">
      {leads.length === 0 && (
        <EmptyState
          glyph="leads"
          title="No open threads"
          body="What you steal points at where to go next. Copy a file or trace a handle, and the thread shows up here."
          action={{ label: 'Open the NetMap', app: 'netmap' }}
        />
      )}

      {threads.size > 0 && (
        <div className="flex flex-col gap-3 mb-4">
          {[...threads.entries()].map(([threadId, group]) => (
            <div key={threadId} className="border border-border bg-surface">
              {/* Pinned thread header — the investigation this lead belongs to. */}
              <div className="flex items-center justify-between px-2 py-1 border-b border-border/60 bg-background/40">
                <span className="text-accent/80 tracking-[0.25em] text-[10px]">
                  ⌖ {threadLabel(group[0]!)}
                </span>
                <span className="text-muted text-[10px] tracking-widest truncate ml-2">
                  {group[0]!.subject}
                </span>
              </div>
              {group
                .sort((a, b) => a.step - b.step)
                .map((lead) => (
                  <div
                    key={lead.id}
                    className="px-2 py-2 flex items-start justify-between gap-3 border-t border-border/30 first:border-t-0"
                  >
                    <div className="min-w-0">
                      <div className="text-muted text-[11px]">{lead.hint}</div>
                      <div className="text-[10px] text-muted/70 mt-1 tracking-wide">
                        STEP {lead.step} · {serverName(lead.fromServerId)} →{' '}
                        <span className="text-accent/70">
                          {serverName(lead.revealServerId)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      title={`Reveal ${serverName(lead.revealServerId)} on the NetMap and add a contract for it`}
                      onClick={() => {
                        SoundEngine.uiClick();
                        followLead(lead.id);
                      }}
                      className="shrink-0 px-3 py-1 text-[10px] tracking-[0.3em] uppercase border border-primary text-primary hover:bg-primary hover:text-background"
                    >
                      [ Follow ]
                    </button>
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}

      {followed.length > 0 && (
        <div>
          <div className="text-muted text-[10px] tracking-widest mb-2">
            FOLLOWED · {followed.length}
          </div>
          <div className="flex flex-col gap-1">
            {followed.map((lead) => (
              <div
                key={lead.id}
                className="border border-border/50 px-2 py-1 text-muted text-[11px] flex items-center justify-between gap-2"
              >
                <span className="truncate">
                  <span className="text-muted/60">STEP {lead.step} · </span>
                  {lead.subject}
                </span>
                <span className="text-[10px] tracking-widest text-accent/60 shrink-0">
                  TRAIL FOLLOWED
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
