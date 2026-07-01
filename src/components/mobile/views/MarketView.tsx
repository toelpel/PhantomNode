import { useState } from 'react';
import { SoundEngine } from '../../../engine/SoundEngine';
import { SoftwareStore } from '../../apps/SoftwareStore';
import { HardwareManager } from '../../apps/HardwareManager';
import { StockMarket } from '../../apps/StockMarket';
import { Vault } from '../../apps/Vault';

type MarketTab = 'store' | 'gear' | 'stocks' | 'vault';
const TABS: Array<{ id: MarketTab; label: string }> = [
  { id: 'store', label: 'STORE' },
  { id: 'gear', label: 'GEAR' },
  { id: 'stocks', label: 'STOCKS' },
  { id: 'vault', label: 'VAULT' },
];

/**
 * Market hub — groups the economy apps behind a sub-tab switcher, each rendered
 * full-screen. Reuses the existing desktop app components (they already fill
 * their parent and drive the same store actions); the mobile container just
 * gives them a legible full-height, horizontally-safe scroll box.
 */
export function MarketView() {
  const [tab, setTab] = useState<MarketTab>('store');

  return (
    <div className="h-full flex flex-col font-mono">
      <div className="flex-none flex items-center border-b border-border bg-surface/60">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.id !== tab) SoundEngine.uiClick();
              setTab(t.id);
            }}
            className={[
              'tap flex-1 h-10 type-micro tracking-[0.15em] border-b-2 transition-colors',
              tab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted active:text-primary',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* The reused app fills the height; overflow-auto keeps any dense desktop
          layout scrollable rather than clipped on a narrow screen. */}
      <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-3">
        {tab === 'store' && <SoftwareStore />}
        {tab === 'gear' && <HardwareManager />}
        {tab === 'stocks' && <StockMarket />}
        {tab === 'vault' && <Vault />}
      </div>
    </div>
  );
}
