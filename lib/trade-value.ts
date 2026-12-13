const MISSING_RANK = 250

// Flock redraft curve: value by rounded overall rank (handoff measurements).
// Position does not affect redraft value.
const CURVE: readonly (readonly [rank: number, value: number])[] = [
  [1, 100],
  [2, 96],
  [3, 91],
  [5, 82],
  [10, 64],
  [20, 45],
  [30, 32],
  [50, 16],
  [100, 3],
  [150, 1],
  [200, 1],
]

// Approximation from the handoff: a multi-asset side loses 3% of its sum.
const PACKAGE_DISCOUNT = 0.97

export type VerdictBand = "fair" | "slight" | "clear" | "robbery"

export interface TradeVerdict {
  gap: number
  band: VerdictBand
  winner: "me" | "them" | null
  label: string
}

// Unranked counts as rank 250. Geometric interpolation between anchors.
export function rankValue(rank: number | null): number {
  const r =
    rank === null || !Number.isFinite(rank)
      ? MISSING_RANK
      : Math.max(1, Math.round(rank))
  let value = CURVE[CURVE.length - 1][1]
  for (let i = 1; i < CURVE.length; i++) {
    const [r1, v1] = CURVE[i]
    if (r <= r1) {
      const [r0, v0] = CURVE[i - 1]
      value = v0 * Math.pow(v1 / v0, (r - r0) / (r1 - r0))
      break
    }
  }
  return Math.max(1, Math.round(value))
}

export function sideTotal(values: number[]): number {
  if (values.length === 0) {
    return 0
  }
  if (values.length === 1) {
    return values[0]
  }
  const sum = values.reduce((acc, value) => acc + value, 0)
  return Math.round(sum * PACKAGE_DISCOUNT)
}

export function tradeVerdict(
  theyReceiveTotal: number,
  iReceiveTotal: number,
): TradeVerdict {
  const mean = (theyReceiveTotal + iReceiveTotal) / 2
  const gap =
    mean === 0 ? 0 : (Math.abs(theyReceiveTotal - iReceiveTotal) / mean) * 100
  const winner =
    iReceiveTotal > theyReceiveTotal
      ? "me"
      : iReceiveTotal < theyReceiveTotal
        ? "them"
        : null

  if (gap <= 8.5 || winner === null) {
    return { gap, band: "fair", winner: null, label: "Fair Trade!" }
  }
  const me = winner === "me"
  if (gap <= 17) {
    return {
      gap,
      band: "slight",
      winner,
      label: me ? "You slightly win!" : "You slightly lose!",
    }
  }
  if (gap <= 42.5) {
    return {
      gap,
      band: "clear",
      winner,
      label: me ? "You win!" : "You lose!",
    }
  }
  return {
    gap,
    band: "robbery",
    winner,
    label: me ? "You're robbing them!" : "They're robbing you!",
  }
}
