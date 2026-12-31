import { useCallback, useEffect, useState } from 'react';
import { GetCustomLevels } from '../../wailsjs/go/main/App';
import { storage, tanuki } from '../../wailsjs/go/models';
import { ChartTabView } from './ChartTabView';

type GridLayout = '1x1' | '2x1' | '2x2';

interface PaneConfig {
  id: string;
  symbol: string;
  expiry: string;
  card: tanuki.GammaSummary | null;
}

interface MultiChartViewProps {
  method: 'cumulative' | 'standalone';
  autoRefresh: boolean;
  refreshIntervalSec: number;
  layout: GridLayout;
  savedPanes: storage.CustomTarget[];
  onLayoutChange: (layout: GridLayout) => void;
  onPanesChange: (panes: storage.CustomTarget[]) => void;
}

export function MultiChartView({
  method,
  autoRefresh,
  refreshIntervalSec,
  layout,
  savedPanes,
  onLayoutChange,
  onPanesChange,
}: MultiChartViewProps) {
  const [panes, setPanes] = useState<PaneConfig[]>(() =>
    savedPanes.map((p, idx) => ({
      id: `pane-${idx + 1}`,
      symbol: p.symbol,
      expiry: p.expiry,
      card: null,
    }))
  );

  const syncSavedPanes = useCallback(
    (nextPanes: PaneConfig[]) => {
      onPanesChange(
        nextPanes.map((p) => new storage.CustomTarget({ symbol: p.symbol, expiry: p.expiry }))
      );
    },
    [onPanesChange]
  );

  const loadPane = useCallback(
    async (paneId: string, symbol: string, expiry: string, persist = false) => {
      const res = await GetCustomLevels(symbol, expiry, method);
      setPanes((prev) => {
        const next = prev.map((p) =>
          p.id === paneId ? { ...p, symbol, expiry, card: res } : p
        );
        if (persist) syncSavedPanes(next);
        return next;
      });
    },
    [method, syncSavedPanes]
  );

  useEffect(() => {
    panes.forEach((p) => {
      loadPane(p.id, p.symbol, p.expiry);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method]);

  useEffect(() => {
    if (!autoRefresh) return;
    const ms = Math.max(5, refreshIntervalSec || 5) * 1000;
    const id = window.setInterval(() => {
      panes.forEach((p) => {
        loadPane(p.id, p.symbol, p.expiry);
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, refreshIntervalSec, panes, loadPane]);

  const addPane = () => {
    const nextId = `pane-${Date.now()}`;
    const newPane: PaneConfig = {
      id: nextId,
      symbol: 'SPX',
      expiry: '0',
      card: null,
    };
    setPanes((prev) => {
      const next = [...prev, newPane];
      syncSavedPanes(next);
      return next;
    });
    if (layout === '1x1') onLayoutChange('2x1');
    loadPane(nextId, newPane.symbol, newPane.expiry);
  };

  const removePane = (paneId: string) => {
    setPanes((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== paneId);
      syncSavedPanes(next);
      return next;
    });
  };

  const visibleCount = layout === '1x1' ? 1 : layout === '2x1' ? 2 : panes.length;
  const visiblePanes = panes.slice(0, visibleCount);

  return (
    <div className="multi-chart-workspace">
      <div className="multi-chart-bar">
        <div className="multi-chart-left">
          <span className="multi-chart-title">Multi-Chart Grid</span>
          <div className="range-tabs" role="group" aria-label="Grid layout">
            {(['1x1', '2x1', '2x2'] as GridLayout[]).map((l) => (
              <button
                key={l}
                type="button"
                className={layout === l ? 'active' : ''}
                onClick={() => onLayoutChange(l)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="chart-open-btn" onClick={addPane}>
          + Add Chart
        </button>
      </div>

      <div className={`multi-chart-grid grid-${layout}`}>
        {visiblePanes.map((pane) => {
          const fallbackCard =
            pane.card ||
            new tanuki.GammaSummary({
              symbol: pane.symbol,
              requested_expiry: pane.expiry,
              primary_levels: {},
              secondary_levels: {},
            });
          return (
            <ChartTabView
              key={pane.id}
              card={fallbackCard}
              method={method}
              autoRefresh={autoRefresh}
              refreshIntervalSec={refreshIntervalSec}
              compact={layout !== '1x1'}
              onRefreshCard={() => loadPane(pane.id, pane.symbol, pane.expiry)}
              onChangeTarget={(sym, exp) => loadPane(pane.id, sym, exp, true)}
              onRemovePane={panes.length > 1 ? () => removePane(pane.id) : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}
