import { create } from 'zustand';
import { LegalEngine, type LegalStage } from '../engine/LegalEngine';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { useNetworkStore } from './networkStore';
import { SoundEngine } from '../engine/SoundEngine';
import { useUIStore } from './uiStore';

/**
 * The legal ladder's live state (see LegalEngine). A single case at a time; it
 * escalates on timers and is escapable until the raid fires. Persisted per
 * identity so the reckoning survives a reload — you can't dodge it by quitting.
 */
export interface LegalState {
  stage: LegalStage;
  /** Severity (0..1) of the traced intrusion that opened the case. */
  severity: number;
  /** Credits owed once the case reaches `fined`. */
  fineAmount: number;
  /** Tick the current stage advances (warned→fined, fined→raid). */
  transitionTick: number;
  /** Tick the raid fires (only meaningful in `raid`). */
  raidAtTick: number | null;

  /** Open a case from a tracer catch. No-op if a case is already live. */
  openCase: (severity: number, tick: number) => void;
  /** Advance the state machine to `tick`. */
  tickLegal: (tick: number) => void;
  /** Pay the fine to clear the case (only in `fined`). Returns success. */
  payFine: () => boolean;
  /** Go dark during the raid countdown — clear the case for a near-miss reward. */
  goDark: () => boolean;
  /** Wipe the case (new identity). */
  reset: () => void;
}

const CLEAR = {
  stage: 'clear' as LegalStage,
  severity: 0,
  fineAmount: 0,
  transitionTick: 0,
  raidAtTick: null as number | null,
};

export const useLegalStore = create<LegalState>((set, get) => ({
  ...CLEAR,

  openCase: (severity, tick) => {
    if (get().stage !== 'clear') return; // one case at a time
    // Being traced home writes a conviction onto your own record — heat gets a
    // diegetic face on the Criminal Database.
    usePlayerStore.getState().addConviction('Unauthorised systems access', tick);
    set({
      stage: 'warned',
      severity,
      fineAmount: LegalEngine.fineAmount(severity),
      transitionTick: tick + LegalEngine.stageDelay(LegalEngine.WARN_TO_FINE_TICKS, severity),
      raidAtTick: null,
    });
    SoundEngine.traceWarning();
    useGameStore.getState().addMail({
      from: 'Federal Cyber-Crimes Unit',
      subject: '[NOTICE] Intrusion traced to your gateway',
      body: `We have traced an unauthorised intrusion to your gateway. A formal penalty is being prepared. Expect a fine shortly — settle it promptly or face escalation.`,
      read: false,
      faction: 'neutral',
    });
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'CASE OPENED',
      body: 'The Feds traced a hack to you. A fine is coming — watch your mail.',
      ttl: 6000,
    });
  },

  tickLegal: (tick) => {
    const s = get();
    if (s.stage === 'clear') return;

    if (s.stage === 'warned' && tick >= s.transitionTick) {
      set({
        stage: 'fined',
        transitionTick: tick + LegalEngine.stageDelay(LegalEngine.FINE_DEADLINE_TICKS, s.severity),
      });
      SoundEngine.traceWarning();
      useGameStore.getState().addMail({
        from: 'Federal Cyber-Crimes Unit',
        subject: `[FINE] ¢${get().fineAmount.toLocaleString()} due`,
        body: `A penalty of ¢${get().fineAmount.toLocaleString()} is now due. Pay it from the LEGAL notice before the deadline, or a warrant will be issued and agents dispatched to your gateway.`,
        read: false,
        faction: 'neutral',
      });
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'FINE ISSUED',
        body: `¢${get().fineAmount.toLocaleString()} due. Pay it or a raid follows.`,
        ttl: 7000,
      });
      return;
    }

    if (s.stage === 'fined' && tick >= s.transitionTick) {
      set({
        stage: 'raid',
        raidAtTick: tick + LegalEngine.stageDelay(LegalEngine.RAID_COUNTDOWN_TICKS, s.severity),
      });
      SoundEngine.gatewaySeized();
      useGameStore.getState().addMail({
        from: 'Federal Cyber-Crimes Unit',
        subject: '[WARRANT] Agents en route',
        body: `The fine went unpaid. A warrant is issued and agents are en route to your gateway. GO DARK now from the LEGAL notice to escape — or the gateway is seized.`,
        read: false,
        faction: 'neutral',
      });
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'RAID INCOMING',
        body: 'Agents en route. GO DARK from the LEGAL notice — last chance.',
        ttl: 8000,
      });
      return;
    }

    if (s.stage === 'raid' && s.raidAtTick != null && tick >= s.raidAtTick) {
      // Terminal: the raid lands on the current gateway → the existing game-over.
      set({ ...CLEAR });
      useNetworkStore.setState((n) => ({
        trace: { ...n.trace, progress: 100, gatewaySeized: true, active: false },
      }));
    }
  },

  payFine: () => {
    const s = get();
    if (s.stage !== 'fined') return false;
    if (!useGameStore.getState().deductCredits(s.fineAmount)) return false;
    set({ ...CLEAR });
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'FINE PAID',
      body: 'The case is closed. Lie low for a while.',
      ttl: 5000,
    });
    return true;
  },

  goDark: () => {
    const s = get();
    if (s.stage !== 'raid') return false;
    set({ ...CLEAR });
    // Near-miss: you burned the gateway's cover to vanish — underground cred up,
    // corp standing down. Mirrors Uplink's gateway-near-miss.
    usePlayerStore.getState().shiftEthics(LegalEngine.NEAR_MISS_ETHICS);
    usePlayerStore.getState().gainRating(LegalEngine.NEAR_MISS_RATING);
    SoundEngine.traceWarning();
    useUIStore.getState().pushToast({
      kind: 'event',
      title: 'GONE DARK',
      body: 'You vanished before the raid landed. The street noticed. The corps did too.',
      ttl: 6000,
    });
    return true;
  },

  reset: () => set({ ...CLEAR }),
}));
