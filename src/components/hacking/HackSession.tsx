import { useNetworkStore } from '../../store/networkStore';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { LootForge } from '../../engine/LootForge';
import { getServerById } from '../../data/servers';
import { Connecting } from './Connecting';
import { ProxyBreaker } from './ProxyBreaker';
import { PasswordCracker } from './PasswordCracker';
import { AccessTerminal } from './AccessTerminal';
import { BankWash } from './BankWash';
import { LanView } from './LanView';
import { LogDeleter } from './LogDeleter';
import { LanEngine } from '../../engine/LanEngine';
import { CardEngine } from '../../engine/CardEngine';
import { CardAuth } from './CardAuth';

export function HackSession() {
  const phase = useNetworkStore((s) => s.session?.phase);
  const session = useNetworkStore((s) => s.session);
  const activeMission = useGameStore((s) => s.activeMission);
  const setPhase = useNetworkStore((s) => s.setPhase);

  const handleBankResolved = (success: boolean) => {
    if (!success) {
      // Force-disconnect on fail → escalation.
      useNetworkStore.getState().disconnect(false);
      return;
    }
    // Success: forge a transfer asset for the vault, advance to cleaning.
    const target = session ? getServerById(session.targetServerId) : null;
    if (target && activeMission) {
      const tick = useGameStore.getState().clock.tick;
      const asset = LootForge.forge({
        server: target,
        missionType: activeMission.type,
        tick,
      });
      usePlayerStore.getState().addAsset(asset);
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'WIRE COMPLETE',
        body: `${asset.filename} → vault`,
        ttl: 3500,
      });
    }
    // The wire IS the contract deed — mark the objective so completion fires on
    // disconnect (free-roam gates direct-mission completion on this).
    const s = useNetworkStore.getState().session;
    if (s && !s.objectiveDone) {
      useNetworkStore.setState({ session: { ...s, objectiveDone: true } });
    }
    setPhase('cleaning');
  };

  switch (phase) {
    case 'connecting':
      return <Connecting />;
    case 'proxies':
      return <ProxyBreaker />;
    case 'password': {
      // Card auth is an auth-phase VARIANT (like BankWash and the LAN) — no new
      // HackPhase. It only takes over when the host uses it AND the player is
      // actually holding a card, so a card-auth host is never a wall: with no
      // card the ordinary cracker runs and you break in the hard way.
      const t = session ? getServerById(session.targetServerId) : null;
      const holdsCard = usePlayerStore
        .getState()
        .vault.some((a) => a.kind === 'code_card' && !a.used && a.identityId);
      const seed = useNetworkStore.getState().worldSeed;
      if (t && holdsCard && CardEngine.usesCardAuth(t, seed)) {
        return <CardAuth />;
      }
      return <PasswordCracker />;
    }
    case 'access': {
      // LAN infiltration is a mission-typed access variant — reaching the
      // mainframe IS the deed — so it only replaces AccessTerminal when the
      // active contract is `lan_infil`. Previously LanView rendered for ANY
      // mission on a LAN-flagged host (iot / mesh / maze archetype), which
      // shipped the player straight from "found the mainframe" to log-scrub
      // with no way to perform steal_file / delete_record / plant / trace,
      // leaving the contract un-completable.
      const target = session ? getServerById(session.targetServerId) : null;
      if (
        target &&
        LanEngine.hasLan(target) &&
        activeMission?.type === 'lan_infil'
      ) {
        return <LanView />;
      }
      // Bank wash replaces the AccessTerminal for bank_transfer contracts.
      if (activeMission?.type === 'bank_transfer') {
        return <BankWash onResolved={handleBankResolved} />;
      }
      return <AccessTerminal />;
    }
    case 'cleaning':
      return <LogDeleter />;
    default:
      return null;
  }
}
