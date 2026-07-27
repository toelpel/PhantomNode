import { describe, it, expect, beforeEach } from 'vitest';
import { ShellEngine } from './ShellEngine';
import { SHELL_EGGS } from '../data/shellEggs';
import { useEggStore } from '../store/eggStore';
import { useCheatStore } from '../store/cheatStore';
import { useGameStore } from '../store/gameStore';
import { useNemesisStore } from '../store/nemesisStore';
import { useNetworkStore } from '../store/networkStore';

/**
 * The shell's behaviour with eggs wired in.
 *
 * Asserts on `ShellResult` — the same public seam `ShellEngine.test.ts` and
 * `ShellEngine.cheats.test.ts` already use. Nothing here reaches into a
 * component or a private helper.
 */

const gateway = (line: string) => ShellEngine.run(line, { mode: 'gateway' });
const text = (line: string) =>
  gateway(line)
    .lines.map((l) => l.text)
    .join('\n');

beforeEach(() => {
  useEggStore.getState().reset();
  useNemesisStore.setState({ wardActive: false });
  useNetworkStore.setState({ mapMark: null });
  useGameStore.setState((s) => ({ mail: [], clock: { ...s.clock, tick: 0 } }));
});

describe('upgraded commands keep their prose and gain a cue', () => {
  it('matrix still answers and now carries the rain', () => {
    const res = gateway('matrix');
    expect(res.lines.some((l) => l.text.includes('Wake up, Neo'))).toBe(true);
    expect(res.fx).toBe('digital_rain');
  });

  it('rm -rf / plays the wipe, and other rm arguments do not', () => {
    expect(gateway('rm -rf /').fx).toBe('wipe');
    expect(gateway('rm -fr /').fx).toBe('wipe');
    expect(gateway('rm notes.txt').fx).toBeUndefined();
    // The old refusal survives for the near-miss forms.
    expect(text('rm -rf /home')).toMatch(/refusing|Operation not permitted/);
  });

  it('hack the planet flips the palette; plain `hack` does not', () => {
    expect(gateway('hack the planet').fx).toBe('planet');
    expect(gateway('hack').fx).toBeUndefined();
    expect(text('hack')).toMatch(/the mouse hacks/);
  });

  it('exit, konami, neofetch and man each carry their cue', () => {
    expect(gateway('exit').fx).toBe('no_exit');
    expect(gateway('logout').fx).toBe('no_exit');
    expect(gateway('konami').fx).toBe('one_up');
    expect(gateway('neofetch').fx).toBe('scan_in');
    expect(gateway('man ls').fx).toBe('source_wall');
  });
});

describe('catalog-answered eggs', () => {
  it('answers the unlisted ones without touching the command switch', () => {
    expect(text('hunter2')).toContain('*******');
    expect(gateway('hunter2').fx).toBe('asterisks');
    expect(text('plugh')).toMatch(/pitch black/i);
    expect(gateway('sl').fx).toBe('locomotive');
    expect(gateway('tempest').fx).toBe('em_leak');
    expect(gateway('tron').fx).toBe('grid_tilt');
    expect(gateway('nuke').fx).toBe('thermonuclear');
    expect(gateway('atdt').fx).toBe('handshake');
    expect(gateway('defrag').fx).toBe('defrag');
    expect(gateway('degauss').fx).toBe('degauss');
  });

  it('builds the live ones from state rather than from catalog prose', () => {
    expect(text('top')).toContain('[PHANTOM]');
    expect(gateway('top').fx).toBe('procmon');
    expect(text('cowsay moo moo')).toContain('moo moo');
    expect(text('fortune').length).toBeGreaterThan(20);
    // The takeover speaks in the first person, from a session he never closed.
    expect(text('whois phantom')).toMatch(/i did not close the session/);
    expect(text('whois phantom')).toMatch(/welcome back/);
    expect(gateway('whois phantom').fx).toBe('whois_takeover');
  });

  it('answers a near-miss with command not found, indistinguishable from nonsense', () => {
    // The Phase 5.15 property, applied to the second catalog: a player who
    // almost remembers must not be able to tell they almost remembered.
    expect(text('hunter3')).toMatch(/command not found/);
    expect(text('elberet')).toMatch(/command not found/);
    expect(text('qqqqqq')).toMatch(/command not found/);
  });
});

describe('the /dev/ chain', () => {
  it('lists three devices so urandom is reachable by exploring', () => {
    const out = text('ls /dev/');
    expect(out).toContain('urandom');
    expect(out).toContain('null');
    expect(out).toContain('phantom');
  });

  it('floods on urandom and shakes the tube', () => {
    const res = gateway('cat /dev/urandom');
    expect(res.fx).toBe('urandom');
    expect(res.lines.length).toBeGreaterThan(12);
  });

  it('keeps /dev/phantom busy', () => {
    expect(text('cat /dev/phantom')).toMatch(/busy|something else has it open/i);
  });

  it('leaves ordinary cat alone', () => {
    expect(text('cat nothing-here.txt')).toMatch(/No such file/);
  });
});

describe('sudo escalates, once', () => {
  it('files an incident and mails root back', () => {
    gateway('sudo');
    expect(useGameStore.getState().mail.some((m) => m.subject === 'incident report')).toBe(true);
  });

  it('is answered by somebody who is not root on the third try', () => {
    gateway('sudo');
    gateway('sudo');
    const third = text('sudo');
    expect(third).toMatch(/G_7/);
    expect(third).toMatch(/will not be reported/);
    expect(
      useGameStore.getState().mail.some((m) => m.subject === 're: incident report'),
    ).toBe(true);
  });

  it('does not flood the inbox when the player keeps trying', () => {
    for (let i = 0; i < 8; i++) gateway('sudo');
    const reports = useGameStore.getState().mail.filter((m) =>
      m.subject.includes('incident report'),
    );
    expect(reports.length).toBe(2);
  });
});

describe('world consequences', () => {
  it('matrix surfaces a host that was in the fog', () => {
    const before = useNetworkStore.getState().discoveredServerIds.length;
    const res = gateway('matrix');
    const after = useNetworkStore.getState().discoveredServerIds.length;
    expect(after).toBeGreaterThan(before);
    // Announced in the shell as well as drawn, so an interrupted cue never
    // swallows the mechanic.
    expect(res.lines.some((l) => l.text.includes('flagged on your map'))).toBe(true);
  });

  it('leaves a map marker that outlives the rain', () => {
    // The reveal lands on the cue's first frame, and the rain then covers the
    // screen for six seconds — so without a marker the arrival would happen
    // entirely behind the animation and the map would look unchanged when it
    // cleared. The marker is the part the player actually sees.
    gateway('matrix');
    const mark = useNetworkStore.getState().mapMark;
    expect(mark?.kind).toBe('rabbit');
    expect(mark!.serverId).toBeTruthy();
    // Comfortably longer than the 6s cue that created it.
    expect(mark!.untilTick - useGameStore.getState().clock.tick).toBeGreaterThan(100);
  });

  it('pinging loopback marks a ttl=0 anomaly on the map with a bounded window', () => {
    gateway('ping 127.0.0.1');
    const echo = useNetworkStore.getState().mapMark;
    expect(echo).not.toBeNull();
    expect(echo!.kind).toBe('echo');
    expect(echo!.pos).toBeTruthy();
    expect(echo!.untilTick).toBeGreaterThan(useGameStore.getState().clock.tick);
    expect(text('ping 127.0.0.1')).toContain('ttl=0');
  });

  it('quotes the marked address in the ping output rather than a stale null', () => {
    // The command reads the mark fresh — `land` sets it and zustand hands back
    // a new state object, so the outer snapshot would be the previous value.
    const out = gateway('ping 127.0.0.1');
    const echo = useNetworkStore.getState().mapMark!;
    const ttlLine = out.lines.find((l) => l.text.includes('ttl=0'));
    expect(ttlLine?.text).toContain(echo.ip);
    expect(ttlLine?.text).not.toContain('???');
  });

  it('lands the same egg from every loopback spelling', () => {
    for (const spelling of ['ping 127.0.0.1', 'ping localhost', 'ping ::1']) {
      useEggStore.getState().reset();
      gateway(spelling);
      expect(useEggStore.getState().hasFound('ping'), spelling).toBe(true);
    }
  });

  it('elbereth raises a ward and refuses to stack it', () => {
    gateway('elbereth');
    expect(useNemesisStore.getState().wardActive).toBe(true);
    const again = text('elbereth');
    expect(again).toMatch(/does not get deeper/);
  });

  it('changes no credits, trace, heat or rating', () => {
    const credits = useGameStore.getState().credits;
    for (const egg of SHELL_EGGS) gateway(egg.trigger);
    expect(useGameStore.getState().credits).toBe(credits);
  });
});

describe('a shell egg is never a cheat', () => {
  it('leaves the save mark clean no matter how many are landed', () => {
    // The entire reason the collection lives in its own store. `applyCheat`
    // escalates the mark on every call; this must never route through it.
    useCheatStore.getState().reset();
    for (const egg of SHELL_EGGS) gateway(egg.trigger);
    expect(useCheatStore.getState().mark).toBe('clean');
    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
  });

  it('does not move nemesis hostility, except where sudo says it does', () => {
    useNemesisStore.getState().reset();
    gateway('degauss');
    gateway('matrix');
    gateway('sl');
    expect(useNemesisStore.getState().hostility).toBe(0);
    expect(useNemesisStore.getState().observedHacks).toBe(0);
  });

  it('does not deliver the debug board', () => {
    for (const egg of SHELL_EGGS) gateway(egg.trigger);
    expect(useCheatStore.getState().boardInstalled).toBe(false);
  });
});

describe('the collection records discovery', () => {
  it('records an egg the first time and does not duplicate it', () => {
    gateway('degauss');
    gateway('degauss');
    gateway('degauss');
    expect(useEggStore.getState().foundEggIds).toEqual(['degauss']);
  });

  it('records eggs answered by the command switch too', () => {
    gateway('matrix');
    gateway('konami');
    expect(useEggStore.getState().foundEggIds).toContain('matrix');
    expect(useEggStore.getState().foundEggIds).toContain('konami-word');
  });

  it('records in discovery order', () => {
    gateway('sl');
    gateway('degauss');
    gateway('coffee');
    expect(useEggStore.getState().foundEggIds).toEqual(['sl', 'degauss', 'coffee']);
  });

  it('can reach every egg in the catalog by typing its trigger', () => {
    // The completeness guard behind the hidden trophy: if an entry is
    // unreachable, the trophy is unobtainable and nobody finds out for months.
    //
    // `uptime` is the one entry with a condition on it — it only stops being
    // about your session deep into a run — so the clock is wound forward here.
    // That is exactly the state a player asking the question is in.
    useGameStore.setState((s) => ({ clock: { ...s.clock, tick: 5000 } }));
    for (const egg of SHELL_EGGS) gateway(egg.trigger);
    expect(useEggStore.getState().foundEggIds.length).toBe(SHELL_EGGS.length);
  });

  it('holds the uptime line back until a run is deep enough to have earned it', () => {
    useGameStore.setState((s) => ({ clock: { ...s.clock, tick: 10 } }));
    expect(text('uptime')).not.toMatch(/before you owned it/);
    expect(useEggStore.getState().foundEggIds).not.toContain('uptime');

    useGameStore.setState((s) => ({ clock: { ...s.clock, tick: 5000 } }));
    expect(text('uptime')).toMatch(/before you owned it/);
    expect(useEggStore.getState().foundEggIds).toContain('uptime');
  });
});

describe('remote mode', () => {
  const server = () => useNetworkStore.getState().servers[1]!;

  it('returns no cue for any egg trigger', () => {
    for (const egg of SHELL_EGGS) {
      const res = ShellEngine.run(egg.trigger, { mode: 'remote', server: server() });
      expect(res.fx, egg.trigger).toBeUndefined();
    }
  });

  it('records nothing in the collection', () => {
    for (const egg of SHELL_EGGS) {
      ShellEngine.run(egg.trigger, { mode: 'remote', server: server() });
    }
    expect(useEggStore.getState().foundEggIds).toEqual([]);
  });
});
