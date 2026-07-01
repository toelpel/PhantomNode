import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';

const SAVE_KEY = 'phantomnode_save_v1';

interface SaveBlob {
  v: 1;
  game: {
    clock: { tick: number; speed: number; paused: boolean };
    credits: number;
    missions: ReturnType<typeof useGameStore.getState>['missions'];
    activeMission: ReturnType<typeof useGameStore.getState>['activeMission'];
    news: ReturnType<typeof useGameStore.getState>['news'];
    mail: ReturnType<typeof useGameStore.getState>['mail'];
  };
  player: {
    hardware: ReturnType<typeof usePlayerStore.getState>['hardware'];
    software: ReturnType<typeof usePlayerStore.getState>['software'];
    rating: number;
    faction: ReturnType<typeof usePlayerStore.getState>['faction'];
    completedMissions: string[];
    stocks: ReturnType<typeof usePlayerStore.getState>['stocks'];
    vault: ReturnType<typeof usePlayerStore.getState>['vault'];
    totalHacks: number;
    totalTraceEscapes: number;
    achievements: string[];
    mastery?: ReturnType<typeof usePlayerStore.getState>['mastery'];
    heat?: number;
  };
  network: {
    servers: ReturnType<typeof useNetworkStore.getState>['servers'];
    discoveredServerIds?: string[];
  };
}

export const Persistence = {
  save(): boolean {
    try {
      const game = useGameStore.getState();
      const player = usePlayerStore.getState();
      const network = useNetworkStore.getState();
      const blob: SaveBlob = {
        v: 1,
        game: {
          clock: game.clock,
          credits: game.credits,
          missions: game.missions,
          activeMission: game.activeMission,
          news: game.news,
          mail: game.mail,
        },
        player: {
          hardware: player.hardware,
          software: player.software,
          rating: player.rating,
          faction: player.faction,
          completedMissions: player.completedMissions,
          stocks: player.stocks,
          vault: player.vault,
          totalHacks: player.totalHacks,
          totalTraceEscapes: player.totalTraceEscapes,
          achievements: (player as { achievements?: string[] }).achievements ?? [],
          mastery: player.mastery,
          heat: player.heat,
        },
        network: {
          servers: network.servers,
          discoveredServerIds: network.discoveredServerIds,
        },
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(blob));
      return true;
    } catch {
      return false;
    }
  },

  load(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const blob = JSON.parse(raw) as SaveBlob;
      if (blob.v !== 1) return false;

      useGameStore.setState({
        clock: blob.game.clock,
        credits: blob.game.credits,
        missions: blob.game.missions,
        activeMission: blob.game.activeMission,
        news: blob.game.news,
        mail: blob.game.mail,
        booted: true,
      });
      usePlayerStore.setState({
        // Backfill scanner field on old saves so the discovery system has
        // something to read from day one.
        hardware: {
          ...blob.player.hardware,
          scanner: blob.player.hardware.scanner ?? 1,
        },
        software: blob.player.software,
        rating: blob.player.rating,
        faction: blob.player.faction,
        completedMissions: blob.player.completedMissions,
        stocks: blob.player.stocks,
        vault: blob.player.vault ?? [],
        totalHacks: blob.player.totalHacks,
        totalTraceEscapes: blob.player.totalTraceEscapes,
        mastery: blob.player.mastery ?? {
          proxy_bypass: 0,
          password_cracker: 0,
          log_deleter: 0,
          access_terminal: 0,
          bank_wash: 0,
        },
        heat: blob.player.heat ?? 0,
      });
      useNetworkStore.setState({
        servers: blob.network.servers,
        session: null,
        selectedRoute: [],
        discoveredServerIds: blob.network.discoveredServerIds ?? [
          'gateway',
          'isp-alpha',
          'isp-beta',
          'darknet-void',
        ],
      });
      return true;
    } catch {
      return false;
    }
  },

  clear() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  },

  hasSave(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  },
};
