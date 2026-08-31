import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ShellEngine,
  type ShellLine,
  type ShellAction,
} from '../../engine/ShellEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { useShellCompletion } from '../../hooks/useShellCompletion';
import { useShellFx } from '../../hooks/useShellFx';
import { useFxStore } from '../../store/fxStore';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { SOFTWARE_CATALOG } from '../../data/software';

/**
 * Apply a shell action intent to the store call a button already uses (#208).
 * The mouse remains the source of truth — the shell just mirrors it — so every
 * kind here maps to an existing affordance. The engine has already validated;
 * the buy/upgrade paths still mirror the store's deduct-then-refund flow exactly.
 */
function dispatchShellAction(action: ShellAction) {
  const game = useGameStore.getState();
  const net = useNetworkStore.getState();
  const player = usePlayerStore.getState();
  switch (action.kind) {
    case 'openApp':
      game.openOrFocusApp(action.app);
      return;
    case 'acceptMission':
      game.acceptMission(action.id);
      return;
    case 'dropMission':
      game.dropActiveMission(action.id);
      return;
    case 'bounceAdd':
      net.selectServer(action.host);
      return;
    case 'bounceDrop':
      net.removeHop(action.host);
      return;
    case 'bounceClear':
      net.clearRoute();
      return;
    case 'connect':
      net.startHack(action.missionId, net.currentTick);
      return;
    case 'buySoftware': {
      const def = SOFTWARE_CATALOG.find((s) => s.id === action.id);
      if (!def) return;
      // The fence's price, from the same derivation the shop uses (#323).
      const price = player.vendorOffer(def.id)?.price ?? def.price;
      if (!game.deductCredits(price)) return;
      const r = player.buySoftware(action.id);
      if (!r.ok) game.addCredits(price); // refund on a lost race, or a refusal
      return;
    }
    case 'upgradeHardware': {
      const cost = player.hardwareUpgradeCost(action.slot);
      if (!game.deductCredits(cost)) return;
      const r = player.upgradeHardware(action.slot);
      if (!r.ok) game.addCredits(cost);
      return;
    }
    case 'scrub':
      net.scrubServerLogs(action.host);
      return;
    case 'startColdJob':
      player.startColdJob(action.host, net.currentTick);
      return;
    case 'setAlias':
      player.setAlias(action.name, action.body);
      return;
    case 'removeAlias':
      player.removeAlias(action.name);
      return;
    case 'deployDisrupt':
      net.deploySentinelDisrupt(action.version);
      return;
  }
}

const TONE_CLASS: Record<string, string> = {
  default: 'text-primary',
  muted: 'text-muted',
  accent: 'text-accent',
  primary: 'text-primary',
  danger: 'text-danger',
  egg: 'text-vance',
};

interface Entry {
  prompt?: string;
  lines: ShellLine[];
  /** Render one character at a time — the `whois_takeover` cue. */
  typing?: boolean;
  /** Reveal one line at a time — the `ping_stream` cue. */
  streaming?: boolean;
  /** Per-line wait, supplied by the engine that built the transcript. */
  gaps?: number[];
}

const BANNER: Entry = {
  lines: [
    { text: 'PHANTOM NODE OS v2.0.26', tone: 'muted' },
    { text: '(c) Black Market Systems — unauthorized access only', tone: 'muted' },
    { text: 'gateway acquired: gw-0001 · type `help` to begin', tone: 'accent' },
  ],
};

/**
 * How long the whole typed-out record takes. Read from the cue rather than
 * invented here, so the keyboard is never held for longer than the engine's
 * cap allows.
 */
const TYPE_TOTAL_MS = 9000;

export function Terminal() {
  const [entries, setEntries] = useState<Entry[]>([BANNER]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const playFx = useShellFx();
  const cue = useFxStore((s) => s.cue);
  const cueNonce = useFxStore((s) => s.nonce);

  // Terminal-scoped cues. These change how the shell BEHAVES rather than what
  // the desktop looks like, which is why the FX layer cannot do them from
  // outside: masked input and a self-typing record are properties of this
  // component's own render.
  const masked = cue?.id === 'asterisks';
  const typing = cue?.id === 'whois_takeover';
  const streaming = cue?.id === 'ping_stream';
  const keyboardHeld = !!cue?.holdsKeyboard;

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [entries]);

  // The takeover's parting shot. When `whois_takeover` releases the keyboard,
  // the cursor ends somewhere the player did not put it: his question is already
  // sitting in the prompt, unsent, in the previous owner's hand. Only when the
  // input is empty (never clobber what the player was mid-typing), and only when
  // the cue actually played — under reduced motion it printed at once and never
  // locked, so there is nothing to hand back. Focus is kept, not stolen.
  const prevCueId = useRef<string | null>(null);
  useEffect(() => {
    const wasTakeover = prevCueId.current === 'whois_takeover';
    prevCueId.current = cue?.id ?? null;
    if (wasTakeover && cue?.id !== 'whois_takeover') {
      setInput((cur) => (cur === '' ? 'whoami' : cur));
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        // The static full render replaces the typewriter without touching
        // `entries`, so scroll the climax + the pre-filled prompt into view.
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
    }
  }, [cue]);

  const { cycle, reset: resetCompletion } = useShellCompletion(
    input,
    setInput,
    { mode: 'gateway' },
    // Show the candidate list once when a menu opens, like a real shell.
    (typed, matches) =>
      setEntries((e) => [
        ...e,
        { prompt: typed, lines: [{ text: '  ' + matches.join('   '), tone: 'muted' }] },
      ]),
  );

  // Run one line through the pipeline, echoing the given prompt. An alias
  // expands to sub-commands run sequentially (depth-capped against recursion),
  // each executed AND dispatched in turn so a later command sees earlier
  // effects (`bounce add x; connect`).
  const execute = (raw: string, depth: number, prompt?: string) => {
    if (depth > 8) {
      setEntries((e) => [
        ...e,
        { prompt, lines: [{ text: 'alias: recursion too deep — stopped', tone: 'danger' }] },
      ]);
      return;
    }
    const res = ShellEngine.run(raw, { mode: 'gateway' });
    if (res.expand) {
      // Echo the alias invocation once, then run its body silently-prompted.
      if (prompt) {
        setEntries((e) => [...e, { prompt, lines: [] }]);
      }
      for (const sub of res.expand) execute(sub, depth + 1, `  ${sub}`);
      return;
    }
    if (res.action) dispatchShellAction(res.action);
    const verdict = playFx(res.fx);
    if (res.clear) {
      setEntries([]);
      return;
    }
    const played = verdict === 'play';
    setEntries((e) => [
      // Freeze every prior entry's animation flags. Only the newest entry may
      // own the FX slot. Without this, typing `ping` again while the previous
      // one is still animating re-fires ping_stream, bumps the fxStore nonce
      // and remounts every stale LineFeed — the whole earlier ping restarts
      // from line 0 alongside the new one and reads as duplicated output.
      // Same trap in Typewriter's nonce dep; strip both flags together.
      ...e.map((x) =>
        x.typing || x.streaming ? { ...x, typing: false, streaming: false } : x,
      ),
      {
        prompt,
        lines: res.lines,
        typing: played && res.fx === 'whois_takeover',
        streaming: played && res.fx === 'ping_stream',
        gaps: res.streamGaps,
      },
    ]);
  };

  const submit = () => {
    resetCompletion();
    const raw = input;
    SoundEngine.keyThock?.();
    execute(raw, 0, raw);
    if (raw.trim()) setHistory((h) => [...h, raw]);
    setHistIdx(-1);
    setInput('');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // One cue takes the keyboard, and only from the player. Nothing here can
    // outlive the cue: the FX layer holds a hard cap that clears it regardless.
    if (keyboardHeld) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      cycle(e.shiftKey); // Shift+Tab cycles backward
    } else if (e.key === 'Enter') {
      submit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      resetCompletion();
      if (history.length === 0) return;
      const idx = histIdx === -1 ? history.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(idx);
      setInput(history[idx] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      resetCompletion();
      if (histIdx === -1) return;
      const idx = histIdx + 1;
      if (idx >= history.length) {
        setHistIdx(-1);
        setInput('');
      } else {
        setHistIdx(idx);
        setInput(history[idx] ?? '');
      }
    }
  };

  return (
    <div
      className="font-mono text-xs h-full flex flex-col cursor-text"
      onClick={() => inputRef.current?.focus()}
    >
      <div ref={scrollRef} className="flex-1 overflow-y-auto leading-relaxed">
        {entries.map((entry, i) => (
          <div key={i} className="mb-0.5">
            {entry.prompt !== undefined && (
              <div>
                <span className="text-accent">phantom@gw-0001</span>
                <span className="text-muted"> :~ $ </span>
                <span className="text-primary">{entry.prompt}</span>
              </div>
            )}
            {entry.typing && typing ? (
              <Typewriter
                key={cueNonce}
                lines={entry.lines}
                nonce={cueNonce}
                scrollRef={scrollRef}
              />
            ) : entry.streaming && streaming ? (
              <LineFeed
                key={cueNonce}
                lines={entry.lines}
                gaps={entry.gaps}
                nonce={cueNonce}
                scrollRef={scrollRef}
              />
            ) : (
              entry.lines.map((l, j) => (
                <div key={j} className={TONE_CLASS[l.tone ?? 'default']}>
                  {l.text || ' '}
                </div>
              ))
            )}
          </div>
        ))}
        {/* Live process table — `top` refreshes rather than dumping, because
            that is what `top` does and a static snapshot is a different
            program with the same name. */}
        {cue?.id === 'procmon' && <ProcMonPulse />}
      </div>

      <div className="flex items-center pt-1 border-t border-border mt-1">
        <span className="text-accent">phantom@gw-0001</span>
        <span className="text-muted"> :~ $ </span>
        <input
          ref={inputRef}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          inputMode="text"
          enterKeyHint="send"
          value={input}
          readOnly={keyboardHeld}
          onChange={(e) => {
            resetCompletion();
            setInput(e.target.value);
          }}
          onKeyDown={onKeyDown}
          // Masked rendering only. The value underneath is untouched, so the
          // line still submits what the player actually typed — the joke is
          // played on them, not on their input.
          className={[
            'flex-1 bg-transparent outline-hidden ml-1 caret-primary',
            masked ? 'text-transparent' : 'text-primary',
          ].join(' ')}
          style={
            masked
              ? { WebkitTextSecurity: 'disc', textSecurity: 'disc' } as React.CSSProperties
              : undefined
          }
        />
        {keyboardHeld && (
          <span className="type-micro tracking-widest text-muted/70 ml-2 shrink-0">
            ⌁ INPUT HELD
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The record types itself out, and will not be hurried.
 *
 * The only place in the game where the machine takes the keyboard. It gets that
 * exception because being unable to interrupt IS the effect — a self-typing
 * monologue you can skip is a text box with extra steps — and it is bounded
 * three ways: this component's own schedule, the cue's duration, and the FX
 * layer's independent keyboard-hold cap.
 */
function Typewriter({
  lines,
  nonce,
  scrollRef,
}: {
  lines: ShellLine[];
  nonce: number;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [shown, setShown] = useState(0);
  const total = lines.reduce((n, l) => n + l.text.length + 1, 0);

  // No `setShown(0)` here: the call site keys this component on the cue nonce,
  // so a new cue remounts it and `shown` starts at 0 on its own.
  useEffect(() => {
    const perChar = Math.max(8, TYPE_TOTAL_MS / Math.max(1, total));
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setShown(n);
      if (n % 4 === 0) SoundEngine.keystroke();
      // Follow the typing: the scrollback does not change `entries` as the
      // record types, so nothing else scrolls it — and a monologue longer than
      // the window would type its last line (the payoff) below the fold, unseen.
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      if (n >= total) clearInterval(id);
    }, perChar);
    return () => clearInterval(id);
  }, [total, nonce, scrollRef]);

  // Character offset each line starts at, with a terminator entry, so a line
  // can be sliced straight from `shown`. The running total this replaces was a
  // plain `let` decremented from inside the map callback — a render-phase
  // mutation of an outer binding, which is only correct while React renders
  // exactly once per commit.
  const starts = useMemo(() => {
    const out = [0];
    for (const l of lines) out.push(out[out.length - 1]! + l.text.length + 1);
    return out;
  }, [lines]);

  return (
    <>
      {lines.map((l, j) => {
        const take = Math.max(0, Math.min(l.text.length, shown - starts[j]!));
        if (take === 0 && shown < starts[j + 1]!) return null;
        return (
          <div key={j} className={TONE_CLASS[l.tone ?? 'default']}>
            {l.text.slice(0, take) || ' '}
          </div>
        );
      })}
    </>
  );
}

/**
 * One line at a time, the way a ping actually reports.
 *
 * Not a typewriter: a ping does not type, it *replies*, and each reply lands
 * whole after a wait. The gaps are what carry the latency — the numbers in the
 * text quote a round trip, and the pacing has to agree with them or the reveal
 * is a separate fiction sitting on top of the reading.
 *
 * Which is why the waits come from the ENGINE that built the transcript rather
 * than from a script here: it measured them. The fallback below only covers a
 * caller that supplies none.
 */
function LineFeed({
  lines,
  gaps: supplied,
  nonce,
  scrollRef,
}: {
  lines: ShellLine[];
  gaps?: number[];
  nonce: number;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [shown, setShown] = useState(0);

  // Reset comes from the remount (keyed on the cue nonce at the call site).
  useEffect(() => {
    const timers: number[] = [];
    const gaps = supplied?.length ? supplied : [120, 420, 700, 980, 1300, 340, 180, 420, 380];
    let at = 0;
    lines.forEach((_, i) => {
      at += gaps[Math.min(i, gaps.length - 1)]!;
      timers.push(
        window.setTimeout(() => {
          setShown(i + 1);
          if (i < 5) SoundEngine.keystroke();
          // Follow the reveal. `entries` does not change while the transcript
          // arrives, so nothing else scrolls the window — and the payoff is at
          // the BOTTOM of a ping: the statistics line, and then whatever the
          // shell has to say about them. Without this the whole build-up plays
          // out below the fold. Same trap the typewriter documents above; this
          // one now matters more, because a transcript grew from nine lines to
          // as many as sixteen.
          const el = scrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        }, at),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, [lines, supplied, nonce, scrollRef]);

  return (
    <>
      {lines.slice(0, shown).map((l, j) => (
        <div key={j} className={TONE_CLASS[l.tone ?? 'default']}>
          {l.text || ' '}
        </div>
      ))}
      {shown < lines.length && <span className="text-muted cursor-blink">█</span>}
    </>
  );
}

/**
 * The live half of `top`: a load figure that moves and one process that
 * occasionally shows a spike where it has been claiming 0.0% all along.
 */
function ProcMonPulse() {
  const [tickN, setTickN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTickN((n) => n + 1), 700);
    return () => clearInterval(id);
  }, []);
  // Every seventh refresh it forgets to hide.
  const spike = tickN % 7 === 6;
  return (
    <div className="mt-1 border-t border-border/60 pt-1">
      <div className="text-muted">
        {'  ???  ?????     '}
        <span className={spike ? 'text-danger' : 'text-vance'}>
          {spike ? '31.8' : ' 0.0'}
        </span>
        {'   ?.?  [PHANTOM]'}
      </div>
    </div>
  );
}
