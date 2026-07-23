import { describe, it, expect, beforeEach } from 'vitest';
import { ShellEngine, GATEWAY_COMMANDS } from './ShellEngine';
import { CheatEngine } from './CheatEngine';
import { CHEATS } from '../data/cheats';
import { useCheatStore } from '../store/cheatStore';
import { useGameStore } from '../store/gameStore';
import type { WorldServer } from '../types/network';

const hook = CHEATS[0]!;
const text = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');

function makeServer(): WorldServer {
  return {
    id: 'cheat-target',
    name: 'Cheat Target',
    ip: '10.9.9.9',
    type: 'corporate',
    sector: 'logistics',
    securityLevel: 2,
    proxies: 1,
    passwordStrength: 2,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Acme',
    connections: [],
    hacked: false,
    owned: false,
  };
}

describe('ShellEngine — debug hooks', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ credits: 0 });
  });

  it('a landed hook prints in-voice output', () => {
    const out = text(ShellEngine.run(hook.code, { mode: 'gateway' }));
    expect(out).toContain('phantom-dbg');
    expect(out).toContain(hook.code);
  });

  it('a landed hook records itself', () => {
    ShellEngine.run(hook.code, { mode: 'gateway' });
    expect(useCheatStore.getState().usedCodeIds).toContain(hook.id);
  });

  it('an unknown word still gets the ordinary command-not-found', () => {
    const out = text(ShellEngine.run('iddqz', { mode: 'gateway' }));
    expect(out).toContain('command not found');
    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
  });

  it('a near-miss is indistinguishable from nonsense', () => {
    const near = text(ShellEngine.run(hook.code.slice(0, -1), { mode: 'gateway' }));
    const nonsense = text(ShellEngine.run('qqqqqqqq', { mode: 'gateway' }));
    expect(near).toContain('command not found');
    expect(nonsense).toContain('command not found');
  });

  it('leaves every existing shell command working', () => {
    // The hook check runs first, so a regression here would be silent.
    expect(text(ShellEngine.run('whoami', { mode: 'gateway' }))).toContain('phantom');
    expect(text(ShellEngine.run('help', { mode: 'gateway' }))).toContain('available commands');
    expect(ShellEngine.run('clear', { mode: 'gateway' }).clear).toBe(true);
  });

  it('does not resolve hooks in a remote shell — that is someone else\'s box', () => {
    const out = text(ShellEngine.run(hook.code, { mode: 'remote', server: makeServer() }));
    expect(out).toContain('command not found');
    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
  });
});

describe('ShellEngine — hooks stay out of Tab completion', () => {
  it('never completes a hook from any prefix of its code', () => {
    for (const c of CHEATS) {
      for (let n = 1; n <= c.code.length; n++) {
        const prefix = c.code.slice(0, n);
        const { matches } = ShellEngine.candidates(prefix, { mode: 'gateway' });
        expect(matches.map((m) => CheatEngine.normalise(m))).not.toContain(
          CheatEngine.normalise(c.code),
        );
      }
    }
  });

  it('never completes a hook from the exact full code', () => {
    for (const c of CHEATS) {
      const completed = ShellEngine.complete(c.code, { mode: 'gateway' });
      expect(CheatEngine.normalise(completed.line).trim()).toBe(CheatEngine.normalise(c.code));
      expect(completed.suggestions).toEqual([]);
    }
  });

  it('the completion command list contains no hook', () => {
    const codes = new Set(CHEATS.map((c) => CheatEngine.normalise(c.code)));
    expect(GATEWAY_COMMANDS.filter((cmd) => codes.has(cmd))).toEqual([]);
  });
});

describe('the konami shell egg is now a hint, not a casualty', () => {
  it('still prints its own output', () => {
    // It has been in the shell since Phase 2. The hook is the arrow sequence,
    // so the word stays free to keep being the nudge that points at it.
    const out = text(ShellEngine.run('konami', { mode: 'gateway' }));
    expect(out).toContain('↑ ↑ ↓ ↓ ← → ← → B A');
  });

  it('its punchline is finally true', () => {
    // "30 lives granted. you have 1." was a dead-end joke until the extra-life
    // effect existed. Now the sequence it prints actually banks one.
    const out = text(ShellEngine.run('konami', { mode: 'gateway' }));
    expect(out).toContain('lives granted');
    const hook = CHEATS.find((c) => c.id === 'konami')!;
    expect(hook.effect.kind).toBe('extra_life');
  });
});
