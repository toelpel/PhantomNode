import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';

/**
 * Building a bounce route by clicking nodes. The contract that matters here:
 * a click is a TOGGLE — clicking a node that's already in the chain takes it
 * back out, and the tail can't outlive the hop it routed through.
 */
describe('networkStore selectServer (route toggle)', () => {
  let a: string;
  let b: string;
  let c: string;

  beforeEach(() => {
    const { servers } = useNetworkStore.getState();
    [a, b, c] = servers.filter((s) => s.id !== 'gateway').map((s) => s.id) as [
      string,
      string,
      string,
    ];
    useNetworkStore.setState({
      selectedRoute: [],
      discoveredServerIds: [a, b, c, 'gateway'],
      session: null,
    });
  });

  const route = () => useNetworkStore.getState().selectedRoute;
  const select = (id: string) => useNetworkStore.getState().selectServer(id);

  it('starts a route from the gateway on the first pick', () => {
    select(a);
    expect(route()).toEqual(['gateway', a]);
  });

  it('appends further hops in click order', () => {
    select(a);
    select(b);
    expect(route()).toEqual(['gateway', a, b]);
  });

  it('clicking the tail again deselects just it', () => {
    select(a);
    select(b);
    select(b);
    expect(route()).toEqual(['gateway', a]);
  });

  it('clicking a middle hop removes only it — the chain closes up', () => {
    select(a);
    select(b);
    select(c);
    select(b);
    expect(route()).toEqual(['gateway', a, c]);
  });

  it('removing the first hop keeps the rest of the chain in order', () => {
    select(a);
    select(b);
    select(c);
    select(a);
    expect(route()).toEqual(['gateway', b, c]);
  });

  it('a removed hop can be re-added, landing at the end', () => {
    select(a);
    select(b);
    select(a);
    select(a);
    expect(route()).toEqual(['gateway', b, a]);
  });

  it('deselecting back to the gateway leaves a re-usable empty route', () => {
    select(a);
    select(a);
    expect(route()).toEqual(['gateway']);
    select(b);
    expect(route()).toEqual(['gateway', b]);
  });

  it('ignores undiscovered nodes — you cannot bounce through fog', () => {
    useNetworkStore.setState({ discoveredServerIds: ['gateway'] });
    select(a);
    expect(route()).toEqual([]);
  });

  it('the gateway itself is not selectable', () => {
    select('gateway');
    expect(route()).toEqual([]);
  });
});
