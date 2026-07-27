import { describe, it, expect, beforeEach } from 'vitest';
import { ShellEngine } from './ShellEngine';
import { useEggStore } from '../store/eggStore';
import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';

/**
 * `ping` as the player meets it.
 *
 * Asserts on `ShellResult` and on store state afterwards — the same public seam
 * `ShellEngine.eggs.test.ts` and `ShellEngine.cheats.test.ts` use. The
 * measurement itself is graded in `PingEngine.test.ts`; what is graded here is
 * the behaviour that made this feature necessary.
 */

const gateway = (line: string) => ShellEngine.run(line, { mode: 'gateway' });
const text = (line: string) =>
  gateway(line)
    .lines.map((l) => l.text)
    .join('\n');

/** A host in the starting world that the player has NOT discovered. */
const hidden = () => {
  const net = useNetworkStore.getState();
  return net.servers.find(
    (s) => s.id !== 'gateway' && !net.discoveredServerIds.includes(s.id),
  )!;
};

/** A host the player HAS discovered. */
const known = () => {
  const net = useNetworkStore.getState();
  return net.servers.find(
    (s) => s.id !== 'gateway' && net.discoveredServerIds.includes(s.id),
  )!;
};

beforeEach(() => {
  useEggStore.getState().reset();
  useNetworkStore.setState({ mapMark: null });
  useGameStore.setState((s) => ({ clock: { ...s.clock, tick: 0 } }));
});

describe('ping answers the question it was asked', () => {
  it('reports a discovered host by name, with a latency and a hop count', () => {
    const s = known();
    const out = text(`ping ${s.ip}`);
    expect(out).toContain(s.name);
    expect(out).toContain(s.ip);
    expect(out).toMatch(/ttl=\d+/);
    expect(out).toMatch(/time=[\d.]+ ms/);
    expect(out).toContain('0% packet loss');
  });

  it('accepts a discovered host by name as well as by address', () => {
    const s = known();
    expect(text(`ping ${s.id}`)).toContain(s.ip);
  });

  it('replies to an undiscovered host without ever naming it', () => {
    // The load-bearing rule. An address the player obtained is worth
    // something; a name is what the scanner ladder sells, and a free text
    // command must not be a side door around the hardware.
    const s = hidden();
    const out = text(`ping ${s.ip}`);
    expect(out).toContain(s.ip);
    expect(out).not.toContain(s.name);
    expect(out).not.toContain(s.type);
    expect(out).not.toContain(`sec-${s.securityLevel}`);
  });

  it('refuses to resolve the NAME of an undiscovered host', () => {
    const s = hidden();
    expect(text(`ping ${s.id}`)).toMatch(/Name or service not known/);
  });

  it('times out on an address allocated to nothing', () => {
    const out = text('ping 203.0.113.9');
    expect(out).toContain('100% packet loss');
    expect(out).not.toContain('64 bytes from');
  });

  it('refuses a token that is not an address at all', () => {
    expect(text('ping not-a-host')).toMatch(/Name or service not known/);
  });

  it('prints usage for a bare ping, and lands nothing', () => {
    expect(text('ping')).toMatch(/usage/);
    expect(useEggStore.getState().foundEggIds).toEqual([]);
    expect(useNetworkStore.getState().mapMark).toBeNull();
  });

  it('paces the reveal from its own measurement, one wait per line', () => {
    const res = gateway(`ping ${known().ip}`);
    expect(res.fx).toBe('ping_stream');
    expect(res.streamGaps).toHaveLength(res.lines.length);
  });
});

describe('an ordinary ping is not an easter egg', () => {
  it('lands no egg and sets no map mark', () => {
    // The defect this whole feature exists to fix: `ping` sat in
    // Tab-completion advertising itself as a tool and answered every argument
    // with the same joke, so a player asking an honest question could not tell
    // the two apart.
    for (const target of [known().ip, hidden().ip, '203.0.113.9', 'not-a-host', '']) {
      gateway(`ping ${target}`.trim());
    }
    expect(useEggStore.getState().foundEggIds).toEqual([]);
    expect(useNetworkStore.getState().mapMark).toBeNull();
  });

  it('costs no trace, no heat and no discovery', () => {
    const net = useNetworkStore.getState();
    const before = {
      trace: net.trace.active,
      heat: usePlayerStore.getState().heat,
      discovered: net.discoveredServerIds.length,
      credits: useGameStore.getState().credits,
    };
    gateway(`ping ${hidden().ip}`);
    gateway(`ping ${known().ip}`);
    gateway('ping 127.0.0.1');
    const after = useNetworkStore.getState();
    expect(after.trace.active).toBe(before.trace);
    expect(usePlayerStore.getState().heat).toBe(before.heat);
    expect(after.discoveredServerIds.length).toBe(before.discovered);
    expect(useGameStore.getState().credits).toBe(before.credits);
  });

  it('leaves no footprint on the host it asked about', () => {
    const s = hidden();
    const logsBefore = s.logs.length;
    gateway(`ping ${s.ip}`);
    const after = useNetworkStore.getState().servers.find((x) => x.id === s.id)!;
    expect(after.logs.length).toBe(logsBefore);
  });
});

describe('the one address where it lies', () => {
  it('answers loopback with more replies than it sent', () => {
    const out = text('ping 127.0.0.1');
    expect(out).toContain('ttl=0');
    expect(out).toContain('4 packets transmitted, 5 received');
    expect(out).toMatch(/it was already here/);
  });

  it('records the find under its original id, so an old save keeps it', () => {
    // The collection stores ids. Relocating the trigger must not take the find
    // off the shelf of anybody who already had it.
    gateway('ping 127.0.0.1');
    expect(useEggStore.getState().hasFound('ping')).toBe(true);
  });

  it('is the only ping that leaves a marker on the map', () => {
    gateway(`ping ${known().ip}`);
    expect(useNetworkStore.getState().mapMark).toBeNull();
    gateway('ping 127.0.0.1');
    expect(useNetworkStore.getState().mapMark?.kind).toBe('echo');
  });
});

describe('discoverability', () => {
  it('still offers `ping` to Tab-completion as a command', () => {
    const { matches } = ShellEngine.candidates('pin', { mode: 'gateway' });
    expect(matches).toContain('ping');
  });

  it('never offers the loopback trigger from any prefix of it', () => {
    for (let n = 1; n <= 'ping'.length; n++) {
      const { matches } = ShellEngine.candidates('ping'.slice(0, n), { mode: 'gateway' });
      expect(matches).not.toContain('ping 127.0.0.1');
    }
  });

  it('describes ping as a diagnostic in help', () => {
    expect(text('help')).toMatch(/ping <host\|ip>/);
  });
});
