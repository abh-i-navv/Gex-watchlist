import { useState } from 'react';
import { tanuki } from '../../wailsjs/go/models';

const PRIMARY_ORDER = ['P1', 'pT', 'HVL', 'cT', 'C1'] as const;

const LEVEL_META: Record<string, { label: string; tone: 'put' | 'hvl' | 'call' }> = {
  P1: { label: 'Put Wall', tone: 'put' },
  pT: { label: 'Put Trans', tone: 'put' },
  HVL: { label: 'Gamma Flip', tone: 'hvl' },
  cT: { label: 'Call Trans', tone: 'call' },
  C1: { label: 'Call Wall', tone: 'call' },
};

interface GammaCardProps {
  data: tanuki.GammaSummary;
  onRefresh?: () => void;
  onOpenChart?: () => void;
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

function formatPoints(strike: number, spot: number): string {
  if (!spot) return '';
  const diff = strike - spot;
  const sign = diff >= 0 ? '+' : '';
  return `${sign}${diff.toFixed(2)}`;
}

function formatPct(strike: number, spot: number): string {
  if (!spot) return '';
  const pct = ((strike - spot) / spot) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

function formatSnapshot(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function GammaCard({ data, onRefresh, onOpenChart, onRemove, loading, isCustom }: GammaCardProps) {
  const [showSecondary, setShowSecondary] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const secondaryEntries = Object.entries(data.secondary_levels || {}).sort((a, b) => {
    return (b[1]?.strike ?? 0) - (a[1]?.strike ?? 0);
  });

  const polarity = data.profile?.polarity?.toLowerCase() ?? 'neutral';
  const polarityClass =
    polarity === 'positive' ? 'badge-pos' : polarity === 'negative' ? 'badge-neg' : 'badge-neutral';

  const copyStrike = (key: string, strike: number) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(String(strike)).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1100);
    });
  };

  // Compute multi-marker positions across the min..max of primary levels + spot
  const ladderStrikes: number[] = [];
  for (const k of PRIMARY_ORDER) {
    const s = data.primary_levels?.[k]?.strike;
    if (s !== undefined) ladderStrikes.push(s);
  }
  if (data.spot_price) ladderStrikes.push(data.spot_price);

  const minStrike = ladderStrikes.length > 0 ? Math.min(...ladderStrikes) : 0;
  const maxStrike = ladderStrikes.length > 0 ? Math.max(...ladderStrikes) : 0;
  const span = maxStrike - minStrike;

  const toPct = (val: number) => {
    if (span <= 0) return 50;
    return Math.max(2, Math.min(98, ((val - minStrike) / span) * 100));
  };

  const hvlStrike = data.primary_levels?.HVL?.strike;
  const aboveHvl = hvlStrike !== undefined && data.spot_price ? data.spot_price >= hvlStrike : null;

  return (
    <article className={`gamma-card ${isCustom ? 'gamma-card-custom' : ''} ${loading ? 'gamma-card-loading' : ''}`}>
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
          {onOpenChart && (
            <button
              className="chart-open-btn"
              onClick={onOpenChart}
              title="Open live strike exposure chart"
              type="button"
            >
              Chart
            </button>
          )}
          {onRefresh && (
            <button
              className={`icon-btn ${loading ? 'spinning' : ''}`}
              onClick={onRefresh}
              disabled={loading}
              title="Refresh this card"
              type="button"
            >
              ↻
            </button>
          )}
          {onRemove && (
            <button className="icon-btn icon-btn-danger" onClick={onRemove} title="Remove card" type="button">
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
            <div className="spot-block">
              <span className="spot-label">Spot</span>
              <span className="spot-value">{formatNumber(data.spot_price)}</span>
              {aboveHvl !== null && (
                <span className={`hvl-status ${aboveHvl ? 'above' : 'below'}`}>
                  {aboveHvl ? '▲ Above HVL' : '▼ Below HVL'}
                </span>
              )}
            </div>
            <div className="snapshot-meta">
              {data.profile?.oi_share_pct !== undefined && (
                <span className="oi-share" title="Share of total symbol open interest">
                  OI {data.profile.oi_share_pct.toFixed(1)}%
                </span>
              )}
              <span className="snapshot-time" title="Snapshot timestamp">
                {formatSnapshot(data.snapshot_at)}
              </span>
            </div>
          </div>

          {data.profile?.state_description && (
            <p className="state-desc">{data.profile.state_description}</p>
          )}

          {span > 0 && (
            <div className="ladder-wrap" title="Primary levels & spot price distribution">
              <div className="ladder-track">
                {PRIMARY_ORDER.map((k) => {
                  const lvl = data.primary_levels?.[k];
                  if (!lvl) return null;
                  const meta = LEVEL_META[k];
                  return (
                    <div
                      key={k}
                      className={`ladder-tick tone-bg-${meta.tone}`}
                      style={{ left: `${toPct(lvl.strike)}%` }}
                      title={`${k}: ${lvl.strike}`}
                    />
                  );
                })}
                {data.spot_price > 0 && (
                  <div
                    className="ladder-spot"
                    style={{ left: `${toPct(data.spot_price)}%` }}
                    title={`Spot: ${data.spot_price}`}
                  />
                )}
              </div>
              <div className="ladder-labels">
                <span>{formatNumber(minStrike, 0)}</span>
                <span className="ladder-mid">Spot {formatNumber(data.spot_price, 2)}</span>
                <span>{formatNumber(maxStrike, 0)}</span>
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
              const isCopied = copiedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={`level-row level-row-btn ${key === 'HVL' ? 'level-row-hvl' : ''}`}
                  onClick={() => copyStrike(key, lvl.strike)}
                  title={`Click to copy ${lvl.strike}`}
                >
                  <span className={`level-key tone-${meta.tone}`}>{key}</span>
                  <span className="level-desc">{isCopied ? 'Copied!' : meta.label}</span>
                  <span className="level-strike">{formatNumber(lvl.strike, 2)}</span>
                  <span className={`level-delta ${lvl.strike >= data.spot_price ? 'pos' : 'neg'}`}>
                    {formatPoints(lvl.strike, data.spot_price)} ({formatPct(lvl.strike, data.spot_price)})
                  </span>
                  <span className="level-weight">
                    {lvl.weight !== undefined && lvl.weight !== null ? `${lvl.weight.toFixed(1)}%` : '—'}
                  </span>
                </button>
              );
            })}
          </div>

          {data.profile?.confluence && data.profile.confluence.length > 0 && (
            <div className="confluence-row">
              <span className="confluence-label">Confluence</span>
              <div className="confluence-pills">
                {data.profile.confluence.slice(0, 3).map((c) => (
                  <span
                    key={c.strike}
                    className="confluence-pill"
                    title={(c.levels || []).join(', ')}
                  >
                    {formatNumber(c.strike, 0)} ({c.count})
                  </span>
                ))}
              </div>
            </div>
          )}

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
                  {secondaryEntries.map(([key, lvl]) => {
                    const secId = `sec-${key}`;
                    const isCopied = copiedKey === secId;
                    return (
                      <button
                        key={key}
                        type="button"
                        className="secondary-chip"
                        onClick={() => copyStrike(secId, lvl.strike)}
                        title={`Click to copy ${lvl.strike}`}
                      >
                        <span className="sec-key">{isCopied ? 'Copied!' : key}</span>
                        <span className="sec-strike">{formatNumber(lvl.strike, 2)}</span>
                        {lvl.weight !== undefined && lvl.weight !== null && (
                          <span className="sec-weight">{lvl.weight.toFixed(1)}%</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}
