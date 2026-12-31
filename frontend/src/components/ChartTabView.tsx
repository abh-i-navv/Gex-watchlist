import { useCallback, useEffect, useMemo, useState } from 'react';
import { GetStrikeExposure } from '../../wailsjs/go/main/App';
import { tanuki } from '../../wailsjs/go/models';
import { TradingViewChart } from './TradingViewChart';

const METRICS = [
  { id: 'net-gex', label: 'Net GEX' },
  { id: 'net-dex', label: 'Net DEX' },
  { id: 'abs-gex', label: 'Abs GEX' },
  { id: 'net-oi', label: 'Net OI' },
  { id: 'net-vanna', label: 'Net Vanna' },
  { id: 'net-charm', label: 'Net Charm' },
] as const;

const RANGES = [
  { id: 0.03, label: '±3%' },
  { id: 0.05, label: '±5%' },
  { id: 0.1, label: '±10%' },
  { id: 0, label: 'All' },
] as const;

const EXPIRY_OPTIONS = ['0', 'w1', 'w2', 'w3', 'w4', 'M1', 'M2', 'M3', '1', 'ALL'];

interface ChartTabViewProps {
  card: tanuki.GammaSummary;
  method: 'cumulative' | 'standalone';
  autoRefresh: boolean;
  refreshIntervalSec: number;
  onRefreshCard?: () => void;
  onChangeTarget?: (symbol: string, expiry: string) => void;
  compact?: boolean;
  onRemovePane?: () => void;
}

function formatCompact(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toFixed(2);
}

function formatStrike(val: number): string {
  if (Number.isInteger(val)) return val.toLocaleString();
  return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function levelBadgeClass(lvl: string): string {
  if (lvl === 'HVL') return 'lvl-tag lvl-hvl';
  if (lvl.startsWith('P') || lvl.startsWith('p')) return 'lvl-tag lvl-put';
  if (lvl.startsWith('C') || lvl.startsWith('c')) return 'lvl-tag lvl-call';
  return 'lvl-tag lvl-other';
}

export function ChartTabView({
  card,
  method,
  autoRefresh,
  refreshIntervalSec,
  onRefreshCard,
  onChangeTarget,
  compact,
  onRemovePane,
}: ChartTabViewProps) {
  const symbol = card.symbol;
  const expiry = card.requested_expiry;
  const [editSymbol, setEditSymbol] = useState<string>(symbol);
  const [editExpiry, setEditExpiry] = useState<string>(expiry || '0');
  const [chartTab, setChartTab] = useState<'price' | 'exposure'>('price');

  useEffect(() => {
    setEditSymbol(symbol);
    setEditExpiry(expiry || '0');
  }, [symbol, expiry]);
  const [metric, setMetric] = useState<string>('net-gex');
  const [rangePct, setRangePct] = useState<number>(0.03);
  const [data, setData] = useState<tanuki.StrikeExposure | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [hovered, setHovered] = useState<tanuki.StrikeItem | null>(null);

  const loadExposure = useCallback(async () => {
    setLoading(true);
    try {
      const res = await GetStrikeExposure(symbol, expiry, metric, method);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [symbol, expiry, metric, method]);

  useEffect(() => {
    if (chartTab === 'exposure') {
      loadExposure();
    }
  }, [chartTab, loadExposure]);

  useEffect(() => {
    if (!autoRefresh || chartTab !== 'exposure') return;
    const ms = Math.max(5, refreshIntervalSec || 5) * 1000;
    const id = window.setInterval(() => {
      loadExposure();
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, refreshIntervalSec, chartTab, loadExposure]);

  const { visibleItems, maxAbs, spotIndex } = useMemo(() => {
    const items = [...(data?.items || [])].sort((a, b) => b.strike - a.strike);
    const spot = data?.spot_price || 0;
    const filtered =
      rangePct > 0 && spot > 0
        ? items.filter((it) => Math.abs(it.strike - spot) / spot <= rangePct)
        : items;

    const list = filtered.length > 0 ? filtered : items;
    let peak = 0;
    for (const it of list) {
      const a = Math.abs(it.value);
      if (a > peak) peak = a;
    }

    let sIdx = -1;
    if (spot > 0 && list.length > 0) {
      sIdx = list.findIndex((it) => it.strike <= spot);
      if (sIdx === -1) sIdx = list.length;
    }

    return { visibleItems: list, maxAbs: peak || 1, spotIndex: sIdx };
  }, [data, rangePct]);

  const spot = card.spot_price || data?.spot_price || 0;

  return (
    <div className={`chart-tab-page ${compact ? 'chart-tab-compact' : ''}`}>
      <div className="chart-modal-header">
        <div className="chart-title-group">
          {onChangeTarget ? (
            <form
              className="chart-symbol-form"
              onSubmit={(e) => {
                e.preventDefault();
                const s = editSymbol.trim().toUpperCase();
                if (s) onChangeTarget(s, editExpiry);
              }}
            >
              <input
                type="text"
                className="chart-sym-input"
                value={editSymbol}
                onChange={(e) => setEditSymbol(e.target.value.toUpperCase())}
                placeholder="Symbol"
                maxLength={12}
              />
              <select
                className="chart-exp-select"
                value={EXPIRY_OPTIONS.includes(editExpiry) ? editExpiry : '0'}
                onChange={(e) => {
                  const nextExp = e.target.value;
                  setEditExpiry(nextExp);
                  const s = editSymbol.trim().toUpperCase();
                  if (s) onChangeTarget(s, nextExp);
                }}
              >
                {EXPIRY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === '0' ? '0DTE' : opt.toUpperCase()}
                  </option>
                ))}
              </select>
              <button type="submit" className="chart-go-btn">
                Go
              </button>
            </form>
          ) : (
            <>
              <span className="symbol-tag">{card.symbol}</span>
              <span className="expiry-pill">{expiry === '0' ? '0DTE' : expiry.toUpperCase()}</span>
            </>
          )}
          {spot > 0 && <span className="chart-spot">Spot {formatStrike(spot)}</span>}
          {!compact && card.expiration_date && (
            <span className="exp-meta">
              {card.expiration_date} · {card.dte}d · {method}
            </span>
          )}
        </div>
        <div className="card-actions">
          <div className="chart-mode-tabs">
            <button
              type="button"
              className={chartTab === 'price' ? 'active' : ''}
              onClick={() => setChartTab('price')}
            >
              {compact ? 'Price' : 'Price Chart'}
            </button>
            <button
              type="button"
              className={chartTab === 'exposure' ? 'active' : ''}
              onClick={() => setChartTab('exposure')}
            >
              {compact ? 'GEX' : 'Strike Exposure'}
            </button>
          </div>
          {onRefreshCard && (
            <button
              type="button"
              className="icon-btn"
              onClick={onRefreshCard}
              title="Refresh key levels"
            >
              ↻
            </button>
          )}
          {onRemovePane && (
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              onClick={onRemovePane}
              title="Remove chart pane"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {chartTab === 'price' ? (
        <TradingViewChart
          symbol={symbol}
          spotPrice={card.spot_price || 0}
          snapshotAt={card.snapshot_at || ''}
          primaryLevels={card.primary_levels || {}}
          secondaryLevels={card.secondary_levels || {}}
          autoRefresh={autoRefresh}
          refreshIntervalSec={refreshIntervalSec}
        />
      ) : (
        <>
          <div className="chart-toolbar">
            <div className="metric-tabs">
              {METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={metric === m.id ? 'active' : ''}
                  onClick={() => setMetric(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="range-tabs">
              {RANGES.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  className={rangePct === r.id ? 'active' : ''}
                  onClick={() => setRangePct(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {data?.error ? (
            <div className="card-error">{data.error}</div>
          ) : loading && !data ? (
            <div className="chart-loading">Loading strike exposure chart…</div>
          ) : visibleItems.length === 0 ? (
            <div className="chart-loading">No strike data available for this selection.</div>
          ) : (
            <div className="strike-chart-scroll strike-chart-scroll-full">
              {visibleItems.map((item, idx) => {
                const pctWidth = Math.min(100, (Math.abs(item.value) / maxAbs) * 100);
                const isPos = item.value >= 0;
                return (
                  <div key={item.strike}>
                    {idx === spotIndex && spot > 0 && (
                      <div className="spot-divider">
                        <span className="spot-divider-label">SPOT {formatStrike(spot)}</span>
                      </div>
                    )}
                    <div
                      className={`strike-row ${hovered?.strike === item.strike ? 'hovered' : ''}`}
                      onMouseEnter={() => setHovered(item)}
                      onMouseLeave={() => setHovered(null)}
                    >
                      <span className="strike-axis">{formatStrike(item.strike)}</span>

                      <div className="strike-bars">
                        <div className="bar-half bar-left">
                          {!isPos && (
                            <div className="bar-fill bar-neg" style={{ width: `${pctWidth}%` }} />
                          )}
                        </div>
                        <div className="bar-zero-line" />
                        <div className="bar-half bar-right">
                          {isPos && (
                            <div className="bar-fill bar-pos" style={{ width: `${pctWidth}%` }} />
                          )}
                        </div>
                      </div>

                      <span className={`strike-val ${isPos ? 'pos' : 'neg'}`}>
                        {formatCompact(item.value)}
                      </span>

                      <div className="strike-levels">
                        {(item.levels || []).map((lvl) => (
                          <span key={lvl} className={levelBadgeClass(lvl)}>
                            {lvl}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
              {spotIndex === visibleItems.length && spot > 0 && (
                <div className="spot-divider">
                  <span className="spot-divider-label">SPOT {formatStrike(spot)}</span>
                </div>
              )}
            </div>
          )}

          <div className="chart-footer">
            {hovered ? (
              <div className="hover-readout">
                <span>Strike: <strong>{formatStrike(hovered.strike)}</strong></span>
                <span>
                  Value:{' '}
                  <strong className={hovered.value >= 0 ? 'pos' : 'neg'}>
                    {hovered.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </strong>
                </span>
                {spot > 0 && (
                  <span>
                    vs Spot: <strong>{(((hovered.strike - spot) / spot) * 100).toFixed(2)}%</strong>
                  </span>
                )}
                {hovered.levels && hovered.levels.length > 0 && (
                  <span>Levels: <strong>{hovered.levels.join(', ')}</strong></span>
                )}
              </div>
            ) : (
              <span className="chart-hint">Hover any strike row for exact exposure details · {visibleItems.length} strikes shown</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
