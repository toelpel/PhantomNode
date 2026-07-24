import { useGameStore } from '../../store/gameStore';
import { useLegalStore } from '../../store/legalStore';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * The legal ladder's persistent notice — the diegetic "agents at the door".
 * Appears only when a case is live (warned / fined / raid) and carries the one
 * escape the current stage allows: PAY the fine, or GO DARK before the raid
 * lands. Pointer-transparent except the panel itself (§8a.18).
 */
export function LegalNotice() {
  const stage = useLegalStore((s) => s.stage);
  const fineAmount = useLegalStore((s) => s.fineAmount);
  const raidAtTick = useLegalStore((s) => s.raidAtTick);
  const transitionTick = useLegalStore((s) => s.transitionTick);
  const payFine = useLegalStore((s) => s.payFine);
  const goDark = useLegalStore((s) => s.goDark);
  const tick = useGameStore((s) => s.clock.tick);
  const credits = useGameStore((s) => s.credits);

  if (stage === 'clear') return null;

  const line =
    stage === 'warned'
      ? 'A case has been opened against you — a fine is being prepared.'
      : stage === 'fined'
        ? `Federal fine: ¢${fineAmount.toLocaleString()} · deadline in ${Math.max(0, transitionTick - tick)}t`
        : `WARRANT ACTIVE — agents en route · seizure in ${Math.max(0, (raidAtTick ?? tick) - tick)}t`;

  return (
    <div
      className="fixed top-2 left-1/2 -translate-x-1/2 z-[24000] pointer-events-none"
      style={{ animation: 'fade-in 0.4s ease forwards' }}
    >
      <div
        className={`pointer-events-auto flex items-center gap-3 border px-3 py-1.5 text-[11px] tracking-widest bg-surface ${
          stage === 'raid' ? 'border-danger text-danger glow-text-red' : 'border-[#e0a020] text-[#e0a020]'
        }`}
      >
        <span className="font-bold">⚖ LEGAL</span>
        <span className="text-text">{line}</span>
        {stage === 'fined' && (
          <button
            type="button"
            disabled={credits < fineAmount}
            onClick={() => {
              SoundEngine.uiClick();
              payFine();
            }}
            className="px-2 py-0.5 border border-[#e0a020] text-[#e0a020] hover:brightness-125 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            [PAY ¢{fineAmount.toLocaleString()}]
          </button>
        )}
        {stage === 'raid' && (
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              goDark();
            }}
            className="px-2 py-0.5 border border-danger text-danger hover:brightness-125 animate-pulse"
          >
            [GO DARK]
          </button>
        )}
      </div>
    </div>
  );
}
