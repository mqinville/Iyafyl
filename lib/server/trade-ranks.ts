import "server-only"

import {
  FLOCK_LISTS,
  type FlockList,
  type TradeRankEntry,
} from "@/lib/rankings"
import { createClient } from "@/lib/supabase/server"

const MAX_ID_LENGTH = 20
const ID_PATTERN = /^[A-Za-z0-9]+$/
const LISTS = FLOCK_LISTS.map((list) => list.value)

function isFlockList(value: string): value is FlockList {
  return LISTS.some((list) => list === value)
}

export type TradeRanksOutcome =
  | { status: "ok"; ranks: TradeRankEntry }
  | { status: "unauthorized" }
  | { status: "bad_request" }
  | { status: "unavailable" }

export async function getTradeRanks(id: string): Promise<TradeRanksOutcome> {
  if (id.length === 0 || id.length > MAX_ID_LENGTH || !ID_PATTERN.test(id)) {
    return { status: "bad_request" }
  }

  const supabase = await createClient()
  if (!supabase) {
    return { status: "unavailable" }
  }

  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims) {
    return { status: "unauthorized" }
  }

  // Availability comes from the published sets, never from whether this
  // player has a row.
  const [sets, rankings] = await Promise.all([
    supabase.from("flock_ranking_sets").select("list").in("list", LISTS),
    supabase
      .from("flock_rankings")
      .select("list, average_rank")
      .in("list", LISTS)
      .eq("player_id", id),
  ])
  if (sets.error || rankings.error) {
    console.error("Trade ranks lookup failed", sets.error ?? rankings.error)
    return { status: "unavailable" }
  }

  const ranks: TradeRankEntry = {
    REDRAFT: { available: false },
    REDRAFT_SF: { available: false },
  }
  for (const set of sets.data) {
    if (isFlockList(set.list)) {
      ranks[set.list] = { available: true, rank: null }
    }
  }
  for (const row of rankings.data) {
    const value = row.average_rank === null ? NaN : Number(row.average_rank)
    if (Number.isFinite(value) && isFlockList(row.list)) {
      ranks[row.list] = { available: true, rank: value }
    }
  }
  return { status: "ok", ranks }
}
