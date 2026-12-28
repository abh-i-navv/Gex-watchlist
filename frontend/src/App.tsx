import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  GetCustomLevels,
  GetPreferences,
  GetStandardLevels,
  HasAPIKey,
  SavePreferences,
} from '../wailsjs/go/main/App';
import { storage, tanuki } from '../wailsjs/go/models';
import { GammaCard } from './components/GammaCard';
import appLogo from './assets/images/logo.png';
import './App.css';

const EXPIRY_PRESETS = ['0', 'w1', 'w2', 'w3', 'w4', 'M1', 'M2', 'M3', '1', 'ALL'];
const QUICK_SYMBOLS = ['SPX', 'NDX', 'IWM', 'NVDA', 'TSLA', 'AAPL'];

function App() {
  const [hasKey, setHasKey] = useState<boolean>(true);
  const [prefsLoaded, setPrefsLoaded] = useState<boolean>(false);
  const [method, setMethod] = useState<'cumulative' | 'standalone'>('standalone');
  const [standardCards, setStandardCards] = useState<tanuki.GammaSummary[]>([]);
  const [loadingStandard, setLoadingStandard] = useState<boolean>(false);
  const [refreshingStandardIdx, setRefreshingStandardIdx] = useState<number | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState<number>(5);

  // Custom lookup state
  const [customSymbol, setCustomSymbol] = useState<string>('SPY');
  const [customExpiry, setCustomExpiry] = useState<string>('w1');
  const [customDate, setCustomDate] = useState<string>('');
  const [loadingCustom, setLoadingCustom] = useState<boolean>(false);
  const [refreshingCustomKey, setRefreshingCustomKey] = useState<string | null>(null);
  const [customCards, setCustomCards] = useState<tanuki.GammaSummary[]>([]);
  const [savedTargets, setSavedTargets] = useState<storage.CustomTarget[]>([]);

  const refreshStandard = useCallback(async (activeMethod: string) => {
    setLoadingStandard(true);
    try {
      const res = await GetStandardLevels(activeMethod);
      setStandardCards(res || []);
      setLastRefreshed(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } finally {
      setLoadingStandard(false);
    }
  }, []);

  // Load API key status & saved SQLite preferences once on mount
  useEffect(() => {
    HasAPIKey().then((ok) => setHasKey(ok));
    GetPreferences()
      .then(async (prefs) => {
        const loadedMethod = prefs.method === 'cumulative' ? 'cumulative' : 'standalone';
        const loadedInterval = prefs.refresh_interval_sec >= 5 ? prefs.refresh_interval_sec : 5;
        setMethod(loadedMethod);
        setAutoRefresh(Boolean(prefs.auto_refresh));
        setRefreshIntervalSec(loadedInterval);
        if (prefs.custom_symbol) setCustomSymbol(prefs.custom_symbol);
        if (prefs.custom_expiry) setCustomExpiry(prefs.custom_expiry);
        if (prefs.custom_date) setCustomDate(prefs.custom_date);

        const targets = prefs.custom_cards || [];
        setSavedTargets(targets);
        if (targets.length > 0) {
          const fetched = await Promise.all(
            targets.map((t) => GetCustomLevels(t.symbol, t.expiry, loadedMethod))
          );
          setCustomCards(fetched);
        }
      })
      .finally(() => {
        setPrefsLoaded(true);
      });
  }, []);

  // Refresh standard watchlist whenever method changes (after preferences are loaded)
  useEffect(() => {
    if (!prefsLoaded) return;
    refreshStandard(method);
  }, [prefsLoaded, method, refreshStandard]);

  // Persist user preferences to SQLite whenever settings or custom targets change
  useEffect(() => {
    if (!prefsLoaded) return;
    const prefs = new storage.Preferences({
      method,
      auto_refresh: autoRefresh,
      refresh_interval_sec: Math.max(5, refreshIntervalSec || 5),
      custom_symbol: customSymbol,
      custom_expiry: customExpiry,
      custom_date: customDate,
      custom_cards: savedTargets,
    });
    SavePreferences(prefs).catch(() => {});
  }, [
    prefsLoaded,
    method,
    autoRefresh,
    refreshIntervalSec,
    customSymbol,
    customExpiry,
    customDate,
    savedTargets,
  ]);

  useEffect(() => {
    if (!autoRefresh) return;
    const ms = Math.max(5, refreshIntervalSec || 5) * 1000;
    const id = window.setInterval(() => {
      refreshStandard(method);
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, refreshIntervalSec, method, refreshStandard]);

  const handleCustomSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sym = customSymbol.trim().toUpperCase();
    const exp = customDate.trim() !== '' ? customDate.trim() : customExpiry;
    if (!sym && !exp) return;

    setLoadingCustom(true);
    try {
      const res = await GetCustomLevels(sym, exp, method);
      setCustomCards((prev) => {
        const filtered = prev.filter(
          (c) => !(c.symbol === res.symbol && c.requested_expiry.toLowerCase() === res.requested_expiry.toLowerCase())
        );
        return [res, ...filtered];
      });
      setSavedTargets((prev) => {
        const filtered = prev.filter(
          (t) => !(t.symbol === res.symbol && t.expiry.toLowerCase() === res.requested_expiry.toLowerCase())
        );
        return [new storage.CustomTarget({ symbol: res.symbol, expiry: res.requested_expiry }), ...filtered];
      });
    } finally {
      setLoadingCustom(false);
    }
  };

  const refreshSingleStandard = async (idx: number, card: tanuki.GammaSummary) => {
    setRefreshingStandardIdx(idx);
    try {
      const res = await GetCustomLevels(card.symbol, card.requested_expiry, method);
      setStandardCards((prev) => prev.map((c, i) => (i === idx ? res : c)));
      setLastRefreshed(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } finally {
      setRefreshingStandardIdx(null);
    }
  };

  const refreshSingleCustom = async (card: tanuki.GammaSummary) => {
    const key = `${card.symbol}-${card.requested_expiry}`;
    setRefreshingCustomKey(key);
    try {
      const res = await GetCustomLevels(card.symbol, card.requested_expiry, method);
      setCustomCards((prev) =>
        prev.map((c) =>
          c.symbol === card.symbol && c.requested_expiry === card.requested_expiry ? res : c
        )
      );
    } finally {
      setRefreshingCustomKey(null);
    }
  };

  const removeCustomCard = (card: tanuki.GammaSummary) => {
    setCustomCards((prev) =>
      prev.filter(
        (c) => !(c.symbol === card.symbol && c.requested_expiry === card.requested_expiry)
      )
    );
    setSavedTargets((prev) =>
      prev.filter(
        (t) => !(t.symbol === card.symbol && t.expiry.toLowerCase() === card.requested_expiry.toLowerCase())
      )
    );
  };

  const clearCustomCards = () => {
    setCustomCards([]);
    setSavedTargets([]);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <img className="brand-logo" src={appLogo} alt="Gex Watchlist logo" />
          <div>
            <div className="brand-title-row">
              <h1>Gex Watchlist</h1>
              {autoRefresh && (
                <span className="live-pill" title={`Auto-refreshing every ${refreshIntervalSec}s`}>
                  <span className="live-dot" />
                  LIVE · {refreshIntervalSec}s
                </span>
              )}
            </div>
            <p className="subtitle">Primary & Secondary Key Levels · Click any strike to copy</p>
          </div>
        </div>

        <div className="top-controls">
          <div className="method-toggle" role="group" aria-label="Calculation method">
            <button
              type="button"
              className={method === 'standalone' ? 'active' : ''}
              onClick={() => setMethod('standalone')}
            >
              Standalone
            </button>
            <button
              type="button"
              className={method === 'cumulative' ? 'active' : ''}
              onClick={() => setMethod('cumulative')}
            >
              Cumulative
            </button>
          </div>

          <div className="auto-refresh-group">
            <label className="auto-refresh-toggle">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
              />
              <span>Auto</span>
            </label>
            <input
              type="number"
              className="interval-input"
              min={5}
              max={3600}
              step={5}
              value={refreshIntervalSec}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                setRefreshIntervalSec(Number.isNaN(v) ? 5 : Math.max(5, v));
              }}
              aria-label="Auto refresh interval in seconds"
              title="Auto-refresh interval (seconds)"
            />
            <span className="interval-unit">s</span>
          </div>

          <button
            type="button"
            className="refresh-btn"
            onClick={() => refreshStandard(method)}
            disabled={loadingStandard}
          >
            <span className={loadingStandard ? 'spinning inline-spin' : ''}>↻</span>
            <span>{loadingStandard ? 'Refreshing…' : 'Refresh All'}</span>
          </button>
        </div>
      </header>

      {!hasKey && (
        <div className="env-warning">
          TANUKI_API key was not detected in <code>.env</code>. Add <code>TANUKI_API=your_key</code> and restart the app.
        </div>
      )}

      <section className="lookup-panel">
        <form className="lookup-form" onSubmit={handleCustomSubmit}>
          <div className="field field-symbol">
            <label htmlFor="symbol-input">Symbol</label>
            <input
              id="symbol-input"
              type="text"
              value={customSymbol}
              onChange={(e) => setCustomSymbol(e.target.value.toUpperCase())}
              placeholder="e.g. SPX, /ES1, NVDA"
              maxLength={12}
            />
          </div>

          <div className="field">
            <label htmlFor="expiry-select">Expiry Alias</label>
            <select
              id="expiry-select"
              value={customExpiry}
              onChange={(e) => {
                setCustomExpiry(e.target.value);
                setCustomDate('');
              }}
            >
              {EXPIRY_PRESETS.map((alias) => (
                <option key={alias} value={alias}>
                  {alias === '0' ? '0DTE (0)' : alias.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="expiry-date">Or Specific Date</label>
            <input
              id="expiry-date"
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
            />
          </div>

          <button type="submit" className="lookup-btn" disabled={loadingCustom}>
            {loadingCustom ? 'Fetching…' : '+ Add Lookup'}
          </button>
        </form>

        <div className="quick-chips">
          <span className="quick-label">Quick:</span>
          {QUICK_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              className={`quick-chip ${customSymbol === sym ? 'active' : ''}`}
              onClick={() => setCustomSymbol(sym)}
            >
              {sym}
            </button>
          ))}
        </div>
      </section>

      {customCards.length > 0 && (
        <section className="section-block">
          <div className="section-header">
            <div className="section-title-group">
              <h2>Custom Lookups</h2>
              <span className="count-pill">{customCards.length}</span>
            </div>
            <button
              type="button"
              className="clear-btn"
              onClick={clearCustomCards}
            >
              Clear All
            </button>
          </div>
          <div className="cards-grid">
            {customCards.map((card) => {
              const key = `${card.symbol}-${card.requested_expiry}`;
              return (
                <GammaCard
                  key={key}
                  data={card}
                  isCustom
                  loading={refreshingCustomKey === key}
                  onRefresh={() => refreshSingleCustom(card)}
                  onRemove={() => removeCustomCard(card)}
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="section-block">
        <div className="section-header">
          <div className="section-title-group">
            <h2>Standard Watchlist</h2>
            <span className="watchlist-sub">/ES1 · /NQ1 · QQQ · SPY · 0DTE</span>
          </div>
          {lastRefreshed && <span className="last-updated">Last updated {lastRefreshed}</span>}
        </div>
        <div className="cards-grid">
          {standardCards.length === 0 && loadingStandard ? (
            [0, 1, 2, 3].map((i) => <div key={i} className="skeleton-card" />)
          ) : (
            standardCards.map((card, idx) => (
              <GammaCard
                key={`${card.symbol}-${card.requested_expiry}-${idx}`}
                data={card}
                loading={loadingStandard || refreshingStandardIdx === idx}
                onRefresh={() => refreshSingleStandard(idx, card)}
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export default App;
