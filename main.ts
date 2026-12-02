// Slow Tide — a patient trend-following bot for the cbBTC 24-hour race.
//
// Idea: cbBTC trends in multi-hour waves on 1-minute bars, while a full-size
// round trip costs roughly 30-40 bps in fees, slippage and pool impact. So
// this bot trades rarely and only with the trend: it goes long when a fast
// EMA pulls clearly above a slow EMA, rides the move with a trailing stop,
// and steps aside (flat, cash earning nothing but losing nothing) when the
// trend turns. No shorts, no leverage, one position, at most one order a bar.
//
// Everything here is deterministic: decisions depend only on the bars the
// harness sends, never on the clock, the environment or randomness.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";

// EMA lengths, in 1-minute bars. 48m reacts to the developing move, 144m is
// the trend that has to confirm it. Slow on purpose: on 1-minute bars the
// noise (about 7 bps per bar) shreds fast crosses, and every round trip
// costs 30-40 bps. Local grading on the dev window showed fast crosses
// (12/48) whipsawing to -$21, while this slow pair rode the trend to a
// clear profit with only a couple of round trips.
const FAST_PERIOD = 48;
const SLOW_PERIOD = 144;
// Fast EMA must clear slow EMA by this much (basis points of price) before
// we enter: keeps us out of flat chop where the two EMAs tangle.
const ENTRY_SPREAD_BPS = 20;
// Sell the whole position when the close falls this far below the highest
// close seen since entry (trailing stop, basis points). Wide enough that
// ordinary 1-minute noise never trips it; it only fires on a real rollover.
const TRAIL_BPS = 250;
// Hard stop: sell when the close falls this far below our average cost.
const STOP_BPS = 300;
// Bars to sit out after any sell before a new entry (whipsaw guard).
const COOLDOWN_BARS = 20;
// Bars of history needed before the first trade (slow EMA must be warm:
// about one slow-EMA length of closes before its value means anything).
const MIN_HISTORY = 150;
// Max slippage allowed from the latest close, in bps. Generous on purpose:
// a 1-minute gap move should not strand us in a position we want out of.
const MAX_SLIPPAGE_BPS = 150;

const BPS_DENOM = 10_000;

interface TideState {
  closes: number[];
  emaFast: number | null;
  emaSlow: number | null;
  prevFast: number | null;
  peakClose: number | null;
  lastSellSeq: number;
}

const tide: TideState = {
  closes: [],
  emaFast: null,
  emaSlow: null,
  prevFast: null,
  peakClose: null,
  lastSellSeq: -1_000_000,
};

function emaUpdate(prev: number | null, price: number, period: number): number {
  if (prev === null) return price;
  const k = 2 / (period + 1);
  return prev + (price - prev) * k;
}

/** Average cost of the open position, in USDC per cbBTC, or null when flat. */
function averageCostUsdc(state: BarsState): number | null {
  const pos = state.positions.get(SYMBOL);
  if (pos === undefined || pos.qty === 0n) return null;
  // cost is in quote units (1e-6 USDC), qty in base units (1e-8 cbBTC).
  return Number(pos.cost) * 100 / Number(pos.qty);
}

function decide(state: BarsState, batch: Batch): OrderInput[] {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return [];

  // Prices arrive at price_scale 5: integer units of 1e-5 USDC.
  const close = Number(bar.c) / 100_000;
  tide.closes.push(close);
  tide.prevFast = tide.emaFast;
  tide.emaFast = emaUpdate(tide.emaFast, close, FAST_PERIOD);
  tide.emaSlow = emaUpdate(tide.emaSlow, close, SLOW_PERIOD);

  // Warm-up batches build history only: orders decided on them are rejected.
  if (state.warmingUp) return [];
  if (tide.closes.length < MIN_HISTORY) return [];
  if (tide.emaFast === null || tide.emaSlow === null) return [];

  const fast = tide.emaFast;
  const slow = tide.emaSlow;
  const pos = state.positions.get(SYMBOL);
  const qty = pos === undefined ? 0n : pos.qty;

  if (qty > 0n) {
    // In a position: maintain the trailing peak and check the exits.
    if (tide.peakClose === null || close > tide.peakClose) tide.peakClose = close;
    const peak = tide.peakClose;
    const cost = averageCostUsdc(state);
    const crossedDown = fast < slow;
    const trailingHit = close <= peak * (1 - TRAIL_BPS / BPS_DENOM);
    const stopHit = cost !== null && close <= cost * (1 - STOP_BPS / BPS_DENOM);
    if (crossedDown || trailingHit || stopHit) {
      tide.peakClose = null;
      tide.lastSellSeq = state.seq;
      return [{ side: "sell", symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  }

  // Flat: enter only on a confirmed, rising uptrend, after the cooldown.
  tide.peakClose = null;
  if (state.seq - tide.lastSellSeq < COOLDOWN_BARS) return [];
  const spreadOk = fast > slow * (1 + ENTRY_SPREAD_BPS / BPS_DENOM);
  const rising = tide.prevFast !== null && fast > tide.prevFast;
  if (!spreadOk || !rising) return [];

  // Long only, up to 100% of equity: spend all cash we hold.
  const room = state.weightRoom(SYMBOL);
  const notional = state.cash < room ? state.cash : room;
  if (notional <= 0n) return [];
  return [{ side: "buy", symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
}

await runBars({
  onBatch(state, batch) {
    return decide(state, batch);
  },
});
