import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * The Investigation Board — leads pulled from hacks pin up here. Following one
 * reveals its target on the NetMap and drops a linked contract onto the board.
 * B1: a lightweight list (open leads + followed history). The corkboard/thread
 * presentation + mobile surface land in B4.
 */
export function Investigation() {
  const leads = useGameStore((s) => s.leads);
  const followLead = useGameStore((s) => s.followLead);

  const open = leads.filter((l) => !l.followed);
  const followed = leads.filter((l) => l.followed);

  return (
    <div className="h-full overflow-y-auto p-3 text-[12px] text-primary/90">
      <div className="text-accent tracking-[0.3em] text-[11px] mb-3">
        INVESTIGATION BOARD
      </div>

      {leads.length === 0 && (
        <div className="text-muted text-[11px] leading-relaxed">
          No open threads. Steal a file or trace a handle — what you take can
          point at where to go next.
        </div>
      )}

      {open.length > 0 && (
        <div className="mb-4">
          <div className="text-muted text-[10px] tracking-widest mb-2">
            OPEN LEADS · {open.length}
          </div>
          <div className="flex flex-col gap-2">
            {open.map((lead) => (
              <div
                key={lead.id}
                className="border border-border bg-surface p-2 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-primary tracking-wide truncate">
                    {lead.subject}
                  </div>
                  <div className="text-muted text-[11px] mt-0.5">{lead.hint}</div>
                </div>
                <button
                  type="button"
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
                className="border border-border/50 px-2 py-1 text-muted text-[11px] flex items-center justify-between"
              >
                <span className="truncate">{lead.subject}</span>
                <span className="text-[10px] tracking-widest text-accent/60">
                  TRAIL FOLLOWED
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
