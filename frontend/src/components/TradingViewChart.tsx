import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  UTCTimestamp,
} from 'lightweight-charts';
import { GetCandles } from '../../wailsjs/go/main/App';
import { market, tanuki } from '../../wailsjs/go/models';

const INTERVALS = ['1m', '5m', '15m', '1h', '1d'] as const;

const PRIMARY_LINE_STYLES: Record<string, { color: string; style: LineStyle; width: 1 | 2 }> = {
  C1: { color: '#3fb950', style: LineStyle.Solid, width: 2 },
  cT: { color: '#3fb950', style: LineStyle.Dashed, width: 1 },
  HVL: { color: '#e3b341', style: LineStyle.Solid, width: 2 },
  pT: { color: '#f85149', style: LineStyle.Dashed, width: 1 },
  P1: { color: '#f85149', style: LineStyle.Solid, width: 2 },
};

interface TradingViewChartProps {
  symbol: string;
  spotPrice: number;
  snapshotAt: string;
  primaryLevels: Record<string, tanuki.LevelValue>;
  secondaryLevels: Record<string, tanuki.LevelValue>;
  autoRefresh: boolean;
  refreshIntervalSec: number;
}

export function TradingViewChart({
  symbol,
  spotPrice,
  snapshotAt,
  primaryLevels,
  secondaryLevels,
  autoRefresh,
  refreshIntervalSec,
}: TradingViewChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [interval, setInterval] = useState<string>('5m');
  const [showSecondary, setShowSecondary] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [yahooSym, setYahooSym] = useState<string>('');
  const [isFallbackFeed, setIsFallbackFeed] = useState<boolean>(false);
  const [hoveredBar, setHoveredBar] = useState<market.Candle | null>(null);
  const [lastBar, setLastBar] = useState<market.Candle | null>(null);

  const spotPriceRef = useRef<number>(spotPrice);
  spotPriceRef.current = spotPrice;
  const rawBarsRef = useRef<Array<{ time: UTCTimestamp; open: number; high: number; low: number; close: number }>>([]);
  const isFallbackRef = useRef<boolean>(false);

  const applyBars = useCallback(() => {
    const series = seriesRef.current;
    const raw = rawBarsRef.current;
    if (!series) return;
    if (raw.length === 0) {
      series.setData([]);
      setLastBar(null);
      return;
    }

    let bars = raw;
    const curSpot = spotPriceRef.current;
    if (isFallbackRef.current && curSpot > 0) {
      const basisOffset = curSpot - raw[raw.length - 1].close;
      bars = raw.map((b) => ({
        time: b.time,
        open: b.open + basisOffset,
        high: b.high + basisOffset,
        low: b.low + basisOffset,
        close: b.close + basisOffset,
      }));
    }

    series.setData(bars);
    const last = bars[bars.length - 1];
    setLastBar(
      new market.Candle({
        time: Number(last.time),
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
        volume: 0,
      })
    );
    chartRef.current?.timeScale().fitContent();
  }, []);

  const loadCandles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await GetCandles(symbol, interval);
      setYahooSym(res.yahoo_symbol || symbol);
      setIsFallbackFeed(Boolean(res.is_fallback));
      if (res.error) {
        setError(res.error);
        return;
      }
      setError('');
      const raw = (res.candles || []).map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));
      rawBarsRef.current = raw;
      isFallbackRef.current = Boolean(res.is_fallback);
      if (raw.length === 0) {
        applyBars();
        setError(`No ${interval} candles available for ${res.yahoo_symbol || symbol}`);
      } else {
        applyBars();
      }
    } finally {
      setLoading(false);
    }
  }, [symbol, interval, applyBars]);

  // Re-apply basis offset if spotPrice arrives after initial fallback candles loaded
  useEffect(() => {
    if (isFallbackRef.current && spotPrice > 0 && rawBarsRef.current.length > 0) {
      applyBars();
    }
  }, [spotPrice, applyBars]);

  // Initialize TradingView Lightweight Chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0b0f16' },
        textColor: '#8b96a6',
      },
      grid: {
        vertLines: { color: '#18202c' },
        horzLines: { color: '#18202c' },
      },
      crosshair: {
        mode: 0,
      },
      rightPriceScale: {
        borderColor: '#26303f',
      },
      timeScale: {
        borderColor: '#26303f',
        timeVisible: true,
        secondsVisible: false,
      },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight || 520,
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#3fb950',
      downColor: '#f85149',
      borderVisible: false,
      wickUpColor: '#3fb950',
      wickDownColor: '#f85149',
    });

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoveredBar(null);
        return;
      }
      const d = param.seriesData.get(series) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      if (d) {
        setHoveredBar(
          new market.Candle({
            time: Number(param.time),
            open: d.open,
            high: d.high,
            low: d.low,
            close: d.close,
            volume: 0,
          })
        );
      }
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          chart.applyOptions({
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          });
        }
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, []);

  // Load candles on mount / interval change / symbol change
  useEffect(() => {
    loadCandles();
  }, [loadCandles]);

  // Auto-refresh candles when live auto-refresh is enabled
  useEffect(() => {
    if (!autoRefresh) return;
    const ms = Math.max(5, refreshIntervalSec || 5) * 1000;
    const id = window.setInterval(() => {
      loadCandles();
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, refreshIntervalSec, loadCandles]);

  // Overlay primary + optional secondary key levels + TanukiTrade SPOT as TradingView price lines
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      series.removePriceLine(line);
    }
    priceLinesRef.current = [];

    if (spotPrice > 0) {
      const spotLine = series.createPriceLine({
        price: spotPrice,
        color: '#58a6ff',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'SPOT',
      });
      priceLinesRef.current.push(spotLine);
    }

    for (const key of ['P1', 'pT', 'HVL', 'cT', 'C1']) {
      const lvl = primaryLevels?.[key];
      if (!lvl) continue;
      const cfg = PRIMARY_LINE_STYLES[key];
      const pl = series.createPriceLine({
        price: lvl.strike,
        color: cfg.color,
        lineWidth: cfg.width,
        lineStyle: cfg.style,
        axisLabelVisible: true,
        title: key,
      });
      priceLinesRef.current.push(pl);
    }

    if (showSecondary) {
      for (const [key, lvl] of Object.entries(secondaryLevels || {})) {
        if (!['P2', 'P3', 'C2', 'C3'].includes(key)) continue;
        const isPut = key.startsWith('P');
        const pl = series.createPriceLine({
          price: lvl.strike,
          color: isPut ? 'rgba(248, 81, 73, 0.55)' : 'rgba(63, 185, 80, 0.55)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: key,
        });
        priceLinesRef.current.push(pl);
      }
    }
  }, [spotPrice, primaryLevels, secondaryLevels, showSecondary]);

  const activeBar = hoveredBar || lastBar;

  return (
    <div className="tv-chart-wrap">
      <div className="tv-toolbar">
        <div className="tv-left-controls">
          <div className="range-tabs">
            {INTERVALS.map((iv) => (
              <button
                key={iv}
                type="button"
                className={interval === iv ? 'active' : ''}
                onClick={() => setInterval(iv)}
              >
                {iv.toUpperCase()}
              </button>
            ))}
          </div>
          <label className="tv-sec-toggle">
            <input
              type="checkbox"
              checked={showSecondary}
              onChange={(e) => setShowSecondary(e.target.checked)}
            />
            <span>P2/P3 & C2/C3</span>
          </label>
        </div>

        <div className="tv-ohlc-readout">
          {yahooSym && (
            <span className="tv-feed-tag" title={isFallbackFeed ? 'Basis-adjusted to match spot price' : ''}>
              {yahooSym}{isFallbackFeed ? ' (basis-adj)' : ''}
            </span>
          )}
          {activeBar && (
            <>
              <span>O <strong>{activeBar.open.toFixed(2)}</strong></span>
              <span>H <strong>{activeBar.high.toFixed(2)}</strong></span>
              <span>L <strong>{activeBar.low.toFixed(2)}</strong></span>
              <span>C <strong>{activeBar.close.toFixed(2)}</strong></span>
            </>
          )}
          <button
            type="button"
            className={`icon-btn ${loading ? 'spinning' : ''}`}
            onClick={loadCandles}
            disabled={loading}
            title="Refresh candles"
          >
            ↻
          </button>
        </div>
      </div>

      {error ? (
        <div className="card-error tv-error">{error}</div>
      ) : (
        <div className="tv-canvas" ref={containerRef} />
      )}
    </div>
  );
}
