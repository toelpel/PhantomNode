import { describe, it, expect } from 'vitest';
import { missingToolLabel } from './missingTool';
import { usePlayerStore } from '../../store/playerStore';

// The `tool:` slot of a minigame used to print "NONE — install X" whenever no
// tool was usable. On a fresh identity that was false for the scrubber: it is
// owned, and simply did not fit a two-slot loadout. Each reason gets its words.
describe('missingToolLabel', () => {
  it('says to install it when nothing of that category is owned', () => {
    usePlayerStore.setState({
      software: usePlayerStore.getState().software.filter((s) => s.category !== 'log_deleter'),
    });
    expect(missingToolLabel('log_deleter', 'LogScrubber')).toBe('NONE — install LogScrubber');
  });

  it('says NOT LOADED for a tool that is owned and runnable', () => {
    const owned = usePlayerStore.getState().software.find((s) => s.category === 'log_deleter');
    expect(owned).toBeDefined();
    const label = missingToolLabel('log_deleter', 'LogScrubber');
    expect(label).toContain(owned!.name);
    expect(label).toContain('NOT LOADED');
    expect(label).not.toContain('install');
  });

  it("says CAN'T RUN when the gateway is too weak for every owned tool", () => {
    const base = usePlayerStore.getState().software.find((s) => s.category === 'log_deleter')!;
    usePlayerStore.setState({
      software: [
        ...usePlayerStore.getState().software.filter((s) => s.category !== 'log_deleter'),
        { ...base, id: 'log-heavy', name: 'LogForge v9', version: 9, cpuCost: 9999 },
      ],
    });
    expect(missingToolLabel('log_deleter', 'LogScrubber')).toContain("CAN'T RUN");
  });
});
