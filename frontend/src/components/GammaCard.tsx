import { useState } from 'react';
import { tanuki } from '../../wailsjs/go/models';

const PRIMARY_ORDER = ['P1', 'pT', 'HVL', 'cT', 'C1'] as const;

const LEVEL_META: Record<string, { label: string; tone: 'put' | 'hvl' | 'call' }> = {
  P1: { label: 'Put Wall', tone: 'put' },
  pT: { label: 'Put Trans', tone: 'put' },
  HVL: { label: 'High Vol / Flip', tone: 'hvl' },
  cT: { label: 'Call Trans', tone: 'call' },
  C1: { label: 'Call Wall', tone: 'call' },
};

interface GammaCardProps {
  data: tanuki.GammaSummary;
  onRefresh?: () => void;
  onRemove?: () => void;
  loading?: boolean;
  isCustom?: boolean;
}

function formatNumber(val: number, decimals = 2): string {
  if (Number.isInteger(val)) return val.toLocaleString();
  return val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatDelta(strike: number, spot: number): string {
  if (!spot) return '';
  const diff = strike - spot;
  const pct = (diff / spot) * 100;
  const sign = diff >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

function formatSnapshot(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function GammaCard({ data, onRefresh, onRemove, loading, isCustom }: GammaCardProps) {
  const [showSecondary, setShowSecondary] = useState(false);

  const secondaryEntries = Object.entries(data.secondary_levels || {}).sort((a, b) => {
    return (b[1]?.strike ?? 0) - (a[1]?.strike ?? 0);
  });

  const polarity = data.profile?.polarity?.toLowerCase() ?? 'neutral';
  const polarityClass =
    polarity === 'positive' ? 'badge-pos' : polarity === 'negative' ? 'badge-neg' : 'badge-neutral';

  // Compute spot position between P1 and C1 for the visual bar
  const p1 = data.primary_levels?.P1?.strike;
  const c1 = data.primary_levels?.C1?.strike;
  let spotPct = 50;
  if (p1 !== undefined && c1 !== undefined && c1 > p1 && data.spot_price) {
    spotPct = Math.max(0, Math.min(100, ((data.spot_price - p1) / (c1 - p1)) * 100));
  }

  return (
    <div className={`gamma-card ${isCustom ? 'gamma-card-custom' : ''}`}>
      <div className="card-header">
        <div className="card-title-group">
          <span className="symbol-tag">{data.symbol || '—'}</span>
          <span className="expiry-pill">
            {data.requested_expiry === '0' ? '0DTE' : data.requested_expiry?.toUpperCase()}
          </span>
          {data.expiration_date && (
            <span className="exp-meta">
              {data.expiration_date} · {data.dte}d
            </span>
          )}
        </div>
        <div className="card-actions">
          {data.profile?.state && (
            <span className={`profile-badge ${polarityClass}`} title={data.profile.state_description}>
              {data.profile.state}
            </span>
          )}
          {onRefresh && (
            <button className="icon-btn" onClick={onRefresh} disabled={loading} title="Refresh this card">
              ↻
            </button>
          )}
          {onRemove && (
            <button className="icon-btn icon-btn-danger" onClick={onRemove} title="Remove card">
              ✕
            </button>
          )}
        </div>
      </div>

      {data.error ? (
        <div className="card-error">{data.error}</div>
      ) : (
        <>
          <div className="spot-row">
            <div>
              <span className="spot-label">Spot</span>
              <span className="spot-value">{formatNumber(data.spot_price)}</span>
            </div>
            <div className="snapshot-meta">
              {data.profile?.oi_share_pct !== undefined && (
                <span className="oi-share">OI {data.profile.oi_share_pct.toFixed(2)}%</span>
              )}
              <span className="snapshot-time">{formatSnapshot(data.snapshot_at)}</span>
            </div>
          </div>

          {data.profile?.state_description && (
            <p className="state-desc">{data.profile.state_description}</p>
          )}

          {p1 !== undefined && c1 !== undefined && c1 > p1 && (
            <div className="range-bar-wrap" title={`P1 (${p1}) → Spot (${data.spot_price}) → C1 (${c1})`}>
              <div className="range-bar-track">
                <div className="range-bar-fill" style={{ width: `${spotPct}%` }} />
                <div className="range-bar-spot" style={{ left: `${spotPct}%` }} />
              </div>
              <div className="range-bar-labels">
                <span>P1 {formatNumber(p1, 0)}</span>
                <span>C1 {formatNumber(c1, 0)}</span>
              </div>
            </div>
          )}

          <div className="levels-table">
            {PRIMARY_ORDER.map((key) => {
              const lvl = data.primary_levels?.[key];
              const meta = LEVEL_META[key];
              if (!lvl) {
                return (
                  <div key={key} className="level-row level-missing">
                    <span className={`level-key tone-${meta.tone}`}>{key}</span>
                    <span className="level-desc">{meta.label}</span>
                    <span className="level-strike">—</span>
                    <span className="level-delta">—</span>
                    <span className="level-weight">—</span>
                  </div>
                );
              }
              return (
                <div key={key} className="level-row">
                  <span className={`level-key tone-${meta.tone}`}>{key}</span>
                  <span className="level-desc">{meta.label}</span>
                  <span className="level-strike">{formatNumber(lvl.strike, 2)}</span>
                  <span className={`level-delta ${lvl.strike >= data.spot_price ? 'pos' : 'neg'}`}>
                    {formatDelta(lvl.strike, data.spot_price)}
                  </span>
                  <span className="level-weight">
                    {lvl.weight !== undefined && lvl.weight !== null ? `${lvl.weight.toFixed(1)}%` : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          {secondaryEntries.length > 0 && (
            <div className="secondary-section">
              <button
                className="secondary-toggle"
                onClick={() => setShowSecondary((prev) => !prev)}
                type="button"
              >
                <span>Secondary Levels ({secondaryEntries.length})</span>
                <span>{showSecondary ? '▲' : '▼'}</span>
              </button>
              {showSecondary && (
                <div className="secondary-grid">
                  {secondaryEntries.map(([key, lvl]) => (
                    <div key={key} className="secondary-chip">
                      <span className="sec-key">{key}</span>
                      <span className="sec-strike">{formatNumber(lvl.strike, 2)}</span>
                      {lvl.weight !== undefined && lvl.weight !== null && (
                        <span className="sec-weight">{lvl.weight.toFixed(1)}%</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
