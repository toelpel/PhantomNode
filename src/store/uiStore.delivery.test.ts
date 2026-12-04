import { describe, it, expect } from 'vitest';
import { useUIStore } from './uiStore';

// A contract card's [DELIVER] hands the mail client a one-shot request. The
// mail client clears it once handled, so the nonce must keep climbing across a
// clear — restarting at 1 looks like a request already dealt with, and the
// second delivery of a session would silently open nothing.
describe('uiStore delivery request', () => {
  it('issues a strictly increasing nonce, even across a clear', () => {
    const ui = useUIStore.getState();
    ui.requestDelivery('m-a');
    const first = useUIStore.getState().deliveryRequest!;
    expect(first.missionId).toBe('m-a');

    useUIStore.getState().clearDeliveryRequest();
    expect(useUIStore.getState().deliveryRequest).toBeNull();

    useUIStore.getState().requestDelivery('m-a');
    const second = useUIStore.getState().deliveryRequest!;
    expect(second.nonce).toBeGreaterThan(first.nonce);
  });
});
