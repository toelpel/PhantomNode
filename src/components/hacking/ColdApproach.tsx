import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { usePlayerStore } from '../../store/playerStore';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { ShellEngine, type ShellLine } from '../../engine/ShellEngine';
import {
  ColdEngine,
  NOISE_BURN,
  NOISE_THRESHOLDS,
} from '../../engine/ColdEngine';
import { useShellCompletion } from '../../hooks/useShellCompletion';
import type { SystemImage } from '../../types/cold';

const TONE_CLASS: Record<string, string> = {
  default: 'text-text',
  muted: 'text-muted',
  accent: 'text-accent',
  primary: 'text-primary',
  danger: 'text-danger',
  egg: 'text-[#e0a020]',
};

interface Entry {
  prompt?: string;
  lines: ShellLine[];
}

type Tab = 'files' | 'proc' | 'net' | 'users' | 'evidence';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'files', label: 'FILES' },
  { id: 'proc', label: 'PROC' },
  { id: 'net', label: 'PORTS' },
  { id: 'users', label: 'USERS' },
  { id: 'evidence', label: 'NOTES' },
];

/** Stable identity for "no evidence yet", so the shell context memo holds. */
const NO_EVIDENCE: string[] = [];

/** A mode that is worth reading at a glance — the tell you learn to spot. */
function modeTone(mode: string): string {
  if (mode.includes('s')) return 'text-[#e0a020]'; // setuid / setgid
  if (mode.slice(6).includes('w')) return 'text-[#e0a020]'; // world-writable
  return 'text-muted';
}

/**
 * The Cold Approach — the expert path onto a target.
 *
 * A captured system image, taken apart offline. There is no trace bar here and
 * no clock: the only pressure is enumeration noise, which the loud way of
 * working runs into and the deductive way does not. A finished chain of flaws
 * builds into an ordinary `Credential`, which the auth phase already knows how
 * to spend — this window adds a door and changes nothing about the break-in.
 *
 * The browser on the left and the shell on the right are one interface, not
 * two: every click issues the command it is equivalent to, into the same
 * scrollback. That is what keeps House Rule #1 (mouse-first) honest without
 * making the shell decorative — and it teaches the verbs to anyone who starts
 * out clicking.
 */
export function ColdApproach() {
  const targetId = useUIStore((s) => s.coldTargetId);
  const close = useUIStore((s) => s.closeCold);
  const enabled = useUIStore((s) => s.coldApproach);
  const worldSeed = useNetworkStore((s) => s.worldSeed);
  const coldImages = usePlayerStore((s) => s.coldImages);
  const tick = useGameStore((s) => s.clock.tick);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [cwd, setCwd] = useState('/');
  const [tab, setTab] = useState<Tab>('files');
  const [browsePath, setBrowsePath] = useState('/');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bootedFor = useRef<string | null>(null);

  const server = targetId ? getServerById(targetId) : null;
  const held = coldImages.find((i) => i.serverId === targetId);
  // Part-1 images and old saves have no completeness → treated as a full disk.
  const completeness = held?.completeness ?? 1;
  // The window works on the CAPTURED view — the ground-truth image narrowed to
  // what the player's rig reconstructed. Deeper files simply aren't here.
  const image: SystemImage | null = useMemo(
    () =>
      server
        ? ColdEngine.capturedView(ColdEngine.imageFor(server, worldSeed), completeness)
        : null,
    [server, worldSeed, completeness],
  );
  const found = held?.found ?? NO_EVIDENCE;
  const noise = held?.noise ?? 0;
  const reads = held?.reads ?? 0;

  const shellCtx = useMemo(
    () => ({ mode: 'cold' as const, image, cold: { found, cwd, noise, reads } }),
    [image, found, cwd, noise, reads],
  );

  const { cycle, reset: resetCompletion } = useShellCompletion(
    input,
    setInput,
    shellCtx,
    (typed, matches) =>
      setEntries((e) => [
        ...e,
        { prompt: typed, lines: [{ text: `  ${matches.join('   ')}`, tone: 'muted' }] },
      ]),
  );

  // ── Boot the window on open ───────────────────────────────────────────────
  // The image is reconstructed by a background job (started from the NetMap) and
  // already banked by the time this window opens — so there is nothing to pull
  // here. The window is only reached with a ready capture in hand.
  useEffect(() => {
    if (!targetId || !server || !image) return;
    if (bootedFor.current === targetId) return;
    bootedFor.current = targetId;
    SoundEngine.scannerProbe();

    setCwd('/');
    setBrowsePath('/');
    // Two numerators are honest here: what you can bank offline (the cap), and
    // the full chain length behind it. The header used to quote only
    // `chain.length`, which reads as a to-do count and hides that the second
    // half of the chain is unreachable without a better scanner.
    const capDepth = image.capturedDepth ?? image.chain.length;
    const partial = capDepth < image.chain.length;
    setEntries([
      {
        lines: [
          { text: `◈ COLD APPROACH — ${server.name} (${server.ip})`, tone: 'accent' },
          {
            text: partial
              ? `offline image · ${image.files.length} files · ${found.length} / ${capDepth} flaws logged (of ${image.chain.length} in the full chain)`
              : `offline image · ${image.files.length} files · ${found.length} / ${image.chain.length} flaws logged`,
            tone: 'muted',
          },
          { text: `${image.hostname} — ${image.os}, kernel ${image.kernel}`, tone: 'default' },
          ...(partial
            ? [
                {
                  text: `partial reconstruction — your scanner reached ${capDepth} of ${image.chain.length} flaws deep. A better scanner (or a full dump) reaches further.`,
                  tone: 'muted' as const,
                },
              ]
            : []),
          { text: '', tone: 'muted' },
          {
            text: 'No live trace. But noise is logged, and the image ages. `help` for the verbs.',
            tone: 'primary',
          },
        ],
      },
    ]);
    // `found`/`tick` are read at mount on purpose — this is a boot, not a sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, server, image]);

  useEffect(() => {
    if (!targetId) bootedFor.current = null;
  }, [targetId]);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [entries]);

  useEffect(() => {
    if (!targetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [targetId, close]);

  // ── Running a command ────────────────────────────────────────────────────
  const submit = useCallback(
    (raw: string) => {
      if (!image || !targetId || !server) return;
      const player = usePlayerStore.getState();
      const live = player.coldImageFor(targetId);
      if (!live) return;

      // The pause loophole: enumeration is action-driven (noise per verb) but
      // Capture Age is tick-driven, so running the shell while paused would
      // spend zero shelf life. Block every verb here — the shell is the one
      // entry point (typed input and browser buttons both go through this
      // callback), so one guard covers both.
      if (useGameStore.getState().clock.paused) {
        setEntries((e) => [
          ...e,
          {
            prompt: raw,
            lines: [
              {
                text: 'game paused — unpause to enumerate. the image ages on the same clock.',
                tone: 'muted',
              },
            ],
          },
        ]);
        return;
      }

      const result = ShellEngine.run(raw, {
        mode: 'cold',
        image,
        cold: { found: live.found, cwd, noise: live.noise, reads: live.reads ?? 0 },
      });

      if (result.clear) {
        setEntries([]);
      } else {
        setEntries((e) => [...e, { prompt: raw, lines: result.lines }]);
      }

      const cold = result.cold;
      if (cold?.cwd !== undefined) {
        setCwd(cold.cwd);
        setBrowsePath(cold.cwd);
        setTab('files');
      }
      if (cold?.banked) {
        player.bankColdLink(targetId, cold.banked);
        SoundEngine.proxyBypassed();
        // Reading a flaw is learning a fact — the login the game used to discard,
        // an internal host, a token. Keep it in Captured Intel.
        const link = image.chain.find((l) => l.id === cold.banked);
        if (link) {
          const isLogin = link === image.chain[image.chain.length - 1];
          const cred = isLogin ? ColdEngine.finalCredential(image.chain) : null;
          const kind: 'login' | 'host' | 'token' = isLogin
            ? 'login'
            : link.yieldKind === 'host'
              ? 'host'
              : 'token';
          const value = cred
            ? `${cred.user} : ${cred.secret}`
            : link.yields || link.fact;
          player.captureFact(
            { serverId: targetId, serverName: server.name, kind, label: link.label, value },
            useGameStore.getState().clock.tick,
          );
        }
      }

      // Noise is charged AFTER the output, so a command always shows what it
      // found even if it was the one that burned the image.
      if (cold?.noise) {
        const { burned, heat } = player.addColdNoise(targetId, cold.noise, cold.read);
        if (heat > 0 && !burned) {
          SoundEngine.traceWarning();
          useUIStore.getState().pushToast({
            kind: 'warning',
            title: 'THEY NOTICED THE PULL',
            body: `Enumeration is getting loud. Heat +${heat}.`,
            ttl: 5000,
          });
        }
        if (burned) {
          SoundEngine.gatewaySeized();
          useUIStore.getState().pushToast({
            kind: 'warning',
            title: 'IMAGE BURNED',
            body: `${server.name} rotated on you. The capture is dead — the flaws you logged are gone with it.`,
            ttl: 7000,
          });
          close();
          return;
        }
      }

      if (cold?.exploit) {
        const chain = image.chain;
        const outcome = ColdEngine.outcomeFor(chain, live.found);
        const now = useGameStore.getState().clock.tick;
        // Every door is wired now — the bank enforces the one-door rule.
        player.bankColdExploit(targetId, image.payoutKind, outcome.quality, now);
        player.discardColdImage(targetId);
        SoundEngine.missionComplete();
        useUIStore.getState().pushToast({
          kind: 'success',
          title: outcome.tier === 'full' ? 'EXPLOIT BUILT' : 'PARTIAL EXPLOIT',
          body: `${outcome.found}/${outcome.total} flaws chained on ${server.name} — opens ${ColdEngine.payoutTag(image.payoutKind)}.`,
          ttl: 7000,
        });
        close();
      }
    },
    [image, targetId, server, cwd, close],
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = input.trim();
    setInput('');
    resetCompletion();
    setHistIdx(-1);
    if (!raw) return;
    setHistory((h) => [...h, raw]);
    SoundEngine.keyThock();
    submit(raw);
  };

  /** The browser's one and only way to act: type the command and run it. */
  const issue = useCallback(
    (cmd: string) => {
      SoundEngine.uiClick();
      submit(cmd);
      inputRef.current?.focus();
    },
    [submit],
  );

  if (!targetId || !enabled) return null;
  if (!server || !image) return null;
  // The window is only ever opened on a ready capture; a lingering open with no
  // banked image (stale-pruned out from under it) has nothing to enumerate.
  if (!held) return null;

  const outcome = ColdEngine.outcomeFor(image.chain, found);
  const capturedDepth = image.capturedDepth ?? image.chain.length;
  const capturePct = Math.round((capturedDepth / image.chain.length) * 100);
  const shelf = held ? ColdEngine.remainingTicks(held, tick) : 0;
  const listing = ColdEngine.listDir(image, browsePath);
  const noisePct = Math.min(100, (noise / NOISE_BURN) * 100);
  const noiseTone =
    noise >= NOISE_THRESHOLDS[1]!.at
      ? 'bg-danger'
      : noise >= NOISE_THRESHOLDS[0]!.at
        ? 'bg-[#ffb020]'
        : 'bg-primary';

  return (
    <div className="fixed inset-0 z-[14000] flex items-center justify-center font-mono">
      <div className="absolute inset-0 bg-background/90 backdrop-blur-md" />
      {/* Sized in PERCENTAGES of the fixed parent, never in vh/vw. `useScreenZoom`
          puts a `zoom` on <html> (1.2 at 1080p, 2.4 at 4K), and viewport units
          resolve against the UNZOOMED viewport — so `h-[86vh]` renders 86% of
          1080 device px inside a layout viewport that is only 900 CSS px tall,
          and the panel overflows the screen at both ends. Percentages resolve
          against the parent and are correct at every zoom. */}
      <div className="relative z-10 w-[1180px] max-w-[95%] h-[88%] flex flex-col border border-accent/50 bg-surface elev-pop">
        {/* ── masthead ───────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2 shrink-0">
          <div className="min-w-0">
            <div className="text-accent text-[11px] tracking-[0.4em]">COLD APPROACH</div>
            <div className="text-muted text-[10px] tracking-widest mt-0.5 truncate">
              offline image of <span className="text-primary">{server.name}</span> ·{' '}
              <span className="text-accent">{server.ip}</span> ·{' '}
              <span className="text-text">{image.hostname}</span> · {image.os}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {/* The door this image opens — a property of the capture, known
                before you read a file, so it sits in the masthead. */}
            <span
              title={`This chain opens ${ColdEngine.payoutLabel(image.payoutKind)}.`}
              className="text-[10px] tracking-[0.25em] border border-accent/60 text-accent px-2 py-0.5"
            >
              ◈ {ColdEngine.payoutTag(image.payoutKind)}
            </span>
            <span className="text-[10px] tracking-[0.25em] border border-primary/60 text-primary px-2 py-0.5">
              ⏻ NO TRACE
            </span>
            <button
              type="button"
              onClick={close}
              className="text-muted hover:text-danger text-[10px] tracking-widest border border-border px-2 py-0.5"
            >
              ✕ ESC
            </button>
          </div>
        </div>

        {/* ── instrument strip ───────────────────────────────────────────── */}
        <div className="grid grid-cols-3 gap-px bg-border border-b border-border shrink-0 text-[10px]">
          <div className="bg-surface-raised px-3 py-1.5">
            <div className="text-muted tracking-[0.25em]">FLAWS LOGGED</div>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex gap-0.5">
                {image.chain.map((l, i) => {
                  const inCapture = ColdEngine.linkInCapture(image, i);
                  return (
                    <span
                      key={l.id}
                      title={
                        !inCapture
                          ? 'beyond this capture — reconstruct deeper (better scanner) to reach it'
                          : found.includes(l.id)
                            ? l.label
                            : 'not yet found'
                      }
                      className={[
                        'h-2 w-5 border',
                        found.includes(l.id)
                          ? 'bg-primary border-primary'
                          : inCapture
                            ? 'border-border bg-transparent'
                            : 'border-dashed border-border/60 bg-transparent',
                      ].join(' ')}
                    />
                  );
                })}
              </div>
              <span className={outcome.tier === 'full' ? 'text-primary' : 'text-muted'}>
                {outcome.found} / {outcome.total}
                {outcome.tier !== 'fail' && (
                  <span className="ml-2 text-accent">▸ {outcome.tier.toUpperCase()}</span>
                )}
              </span>
            </div>
            {capturedDepth < image.chain.length && (
              <div className="text-[9px] text-[#ffb020] mt-0.5">
                capture {capturePct}% · reachable offline {capturedDepth}/{image.chain.length}
              </div>
            )}
          </div>

          <div className="bg-surface-raised px-3 py-1.5">
            <div className="text-muted tracking-[0.25em]">ENUMERATION NOISE</div>
            <div className="flex items-center gap-2 mt-1">
              <div className="relative h-2 flex-1 border border-border bg-background">
                <div
                  className={`absolute inset-y-0 left-0 ${noiseTone}`}
                  style={{ width: `${noisePct}%` }}
                />
                {NOISE_THRESHOLDS.map((t) => (
                  <span
                    key={t.at}
                    title={`heat +${t.heat} past here`}
                    className="absolute inset-y-0 w-px bg-border-hot"
                    style={{ left: `${(t.at / NOISE_BURN) * 100}%` }}
                  />
                ))}
              </div>
              <span className={noise >= NOISE_THRESHOLDS[0]!.at ? 'text-[#ffb020]' : 'text-muted'}>
                {noise}/{NOISE_BURN}
              </span>
            </div>
          </div>

          <div className="bg-surface-raised px-3 py-1.5">
            <div className="text-muted tracking-[0.25em]">CAPTURE AGE</div>
            <div className="mt-1 text-muted">
              <span className={shelf < 150 ? 'text-[#ffb020]' : 'text-text'}>{shelf}t</span>{' '}
              before the host has moved on
            </div>
          </div>
        </div>

        {/* ── body: browser | shell ──────────────────────────────────────── */}
        <div className="flex-1 flex min-h-0">
          {/* browser */}
          <div className="w-[380px] shrink-0 border-r border-border flex flex-col min-h-0">
            <div className="flex border-b border-border shrink-0">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    SoundEngine.uiClick();
                    setTab(t.id);
                  }}
                  className={[
                    'flex-1 px-1 py-1 text-[9px] tracking-[0.2em] border-r border-border last:border-r-0',
                    tab === t.id
                      ? 'bg-primary text-background'
                      : 'text-muted hover:text-primary',
                  ].join(' ')}
                >
                  {t.label}
                  {t.id === 'evidence' && found.length > 0 && (
                    <span className="ml-1 text-accent">{found.length}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto text-[10px] p-2 min-h-0">
              {tab === 'files' && (
                <>
                  <div className="text-accent mb-1 break-all">{browsePath}</div>
                  {browsePath !== '/' && (
                    <button
                      type="button"
                      onClick={() => setBrowsePath(ColdEngine.dirOf(browsePath))}
                      className="block w-full text-left text-muted hover:text-primary py-0.5"
                    >
                      ▲ ..
                    </button>
                  )}
                  {listing.dirs.map((d) => {
                    const full = browsePath === '/' ? `/${d}` : `${browsePath}/${d}`;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          setBrowsePath(full);
                        }}
                        className="block w-full text-left text-accent hover:bg-primary/10 py-0.5"
                      >
                        ▸ {d}/
                      </button>
                    );
                  })}
                  {listing.files.map((f) => {
                    const name = f.path.slice(f.path.lastIndexOf('/') + 1);
                    const logged = ColdEngine.linkAtPath(image.chain, f.path);
                    const isLogged = logged && found.includes(logged.id);
                    return (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => issue(`${f.binary ? 'strings' : 'cat'} ${f.path}`)}
                        title={`read it — issues \`${f.binary ? 'strings' : 'cat'} ${f.path}\``}
                        className="block w-full text-left hover:bg-primary/10 py-0.5"
                      >
                        <span className={modeTone(f.mode)}>{f.mode}</span>{' '}
                        <span className={isLogged ? 'text-primary' : 'text-text'}>
                          {isLogged ? '◈ ' : ''}
                          {name}
                        </span>
                        <span className="text-muted"> · {f.owner}</span>
                        {f.binary && <span className="text-muted"> · bin</span>}
                      </button>
                    );
                  })}
                  <div className="mt-2 pt-2 border-t border-border text-muted">
                    reading costs noise · amber modes are not normal
                  </div>
                </>
              )}

              {tab === 'proc' && (
                <button
                  type="button"
                  onClick={() => issue('ps')}
                  className="block w-full text-left border border-border px-2 py-1 text-accent hover:bg-primary/10"
                >
                  ▸ run `ps` — what this host was doing when it was captured
                </button>
              )}

              {tab === 'net' && (
                <button
                  type="button"
                  onClick={() => issue('netstat')}
                  className="block w-full text-left border border-border px-2 py-1 text-accent hover:bg-primary/10"
                >
                  ▸ run `netstat` — what it was listening on, and the banners
                </button>
              )}

              {tab === 'users' && (
                <button
                  type="button"
                  onClick={() => issue('users')}
                  className="block w-full text-left border border-border px-2 py-1 text-accent hover:bg-primary/10"
                >
                  ▸ run `users` — accounts, shells and who stopped logging in
                </button>
              )}

              {tab === 'evidence' && (
                <>
                  {found.length === 0 && (
                    <div className="text-muted">
                      Nothing logged yet. The host advertises itself — start with
                      the ports it was listening on, then look wherever the
                      banner points.
                    </div>
                  )}
                  {image.chain
                    .filter((l) => found.includes(l.id))
                    .map((l) => (
                      <div key={l.id} className="mb-2 border-l-2 border-primary pl-2">
                        <div className="text-primary">◈ {l.label}</div>
                        <div className="text-muted break-all">{l.path}</div>
                        <div className="text-text mt-0.5">{l.fact}</div>
                        {l.yields && (
                          <button
                            type="button"
                            onClick={() => issue(`grep ${l.yields} /`)}
                            title="issues a whole-tree grep — the loudest command there is"
                            className="mt-1 text-accent hover:text-primary"
                          >
                            ▸ chase “{l.yields}” across the whole image (loud)
                          </button>
                        )}
                      </div>
                    ))}
                  {outcome.tier !== 'fail' && (
                    <button
                      type="button"
                      onClick={() => issue('exploit')}
                      className={[
                        'mt-2 w-full border px-2 py-1 tracking-[0.2em]',
                        outcome.tier === 'full'
                          ? 'border-primary text-primary hover:bg-primary hover:text-background'
                          : 'border-border-hot text-[#ffb020] hover:bg-[#ffb020] hover:text-background',
                      ].join(' ')}
                    >
                      [ EXPLOIT — {outcome.tier.toUpperCase()} ]
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* shell */}
          <div className="flex-1 flex flex-col min-h-0">
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 text-[11px] leading-[1.45] min-h-0">
              {entries.map((entry, i) => (
                <div key={i} className="mb-1">
                  {entry.prompt !== undefined && (
                    <div className="text-muted">
                      <span className="text-accent">{cwd}</span> ${' '}
                      <span className="text-text">{entry.prompt}</span>
                    </div>
                  )}
                  {entry.lines.map((l, j) => (
                    <div
                      key={j}
                      className={`${TONE_CLASS[l.tone ?? 'default']} whitespace-pre-wrap break-all`}
                    >
                      {l.text}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <form
              onSubmit={onSubmit}
              className="flex items-center gap-2 border-t border-border px-3 py-2 shrink-0"
            >
              <span className="text-accent text-[11px] shrink-0">{cwd} $</span>
              <input
                ref={inputRef}
                value={input}
                autoFocus
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  setInput(e.target.value);
                  resetCompletion();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    cycle(e.shiftKey);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const next = histIdx < 0 ? history.length - 1 : Math.max(0, histIdx - 1);
                    if (history[next] !== undefined) {
                      setHistIdx(next);
                      setInput(history[next]!);
                    }
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (histIdx < 0) return;
                    const next = histIdx + 1;
                    if (next >= history.length) {
                      setHistIdx(-1);
                      setInput('');
                    } else {
                      setHistIdx(next);
                      setInput(history[next]!);
                    }
                  }
                }}
                className="flex-1 bg-transparent outline-none text-[11px] text-primary caret-primary focus:ring-0"
              />
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
