# btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/musefixi/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/musefixi/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

**Slow Tide** — a patient trend-following bot that races Coinbase Wrapped BTC (cbBTC) against USDC for 24 hours on 1-minute on-chain bars, starting from $1,000 of paper money. Simulation only: nothing is traded for real.

## Strategy

cbBTC trends in multi-hour waves on 1-minute bars, while a full-size round trip costs roughly 30–40 bps in fees, slippage and pool impact. So Slow Tide trades rarely and only with the trend:

- **Enter long** when the 48-minute EMA pulls clearly above the 144-minute EMA (by at least 20 bps) and is still rising — a confirmed, developing uptrend, not chop. It spends all cash on the entry (long only, up to 100% of equity).
- **Ride the move** with a 2.50% trailing stop from the highest close since entry, so gains are banked when the wave rolls over.
- **Hard stop** 3.00% below average cost, and an exit on the fast EMA crossing back below the slow EMA.
- **Sit out** 20 bars after any sell before re-entering (whipsaw guard), and stay flat in cash — losing nothing — when there is no trend. Flat through a falling market beats holding through it.

The bot is fully deterministic: every decision depends only on the bars the harness sends, never on the clock, the environment, or randomness. It speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on stdin/stdout) via the kit's SDK shim, vendored byte-for-byte under `vendor/`.

## Layout

- `main.ts` — the bot (Node 22, TypeScript with erasable syntax only)
- `vendor/makefun-bars.ts` — the kit's bars-replay SDK shim, unmodified
- `LICENSE` — MIT
- `.makefun/owner.json` — claim file naming the entrant's payout wallet

## Run

```sh
# Grade locally on the dev window (needs the competition kit unpacked next to it):
node /path/to/kit/cli/makefun.mjs grade-local --kit /path/to/kit --bot . --driver docker
```

Entry: [btc-race-24h-20261201-1800 on make.fun](https://make.fun/bounty/btc-race-24h-20261201-1800)
