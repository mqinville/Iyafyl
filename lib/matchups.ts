import type {
  SleeperRoster,
  SleeperUser,
  StandingRow,
  PlayerTab,
} from "@/lib/types"

export interface LeagueTeam extends StandingRow {
  pointsAgainst: number | null
  waiver: number | null
  avatarUrl: string | null
}

export function rankRosters(
  rosters: SleeperRoster[],
  users: SleeperUser[],
): LeagueTeam[] {
  const usersById = new Map(users.map((user) => [user.user_id, user]))
  const rows = rosters.map(({ roster_id, owner_id, settings }) => {
    const user = owner_id ? usersById.get(owner_id) : undefined
    const manager = user?.display_name ?? `Team ${roster_id}`
    const {
      wins,
      losses,
      ties,
      fpts,
      fpts_decimal,
      fpts_against,
      fpts_against_decimal,
      waiver_position,
    } = settings
    return {
      rosterId: roster_id,
      teamName: user?.metadata?.team_name ?? manager,
      manager,
      wins: wins ?? 0,
      losses: losses ?? 0,
      ties: ties ?? 0,
      pointsFor: (fpts ?? 0) + (fpts_decimal ?? 0) / 100,
      pointsAgainst:
        fpts_against == null
          ? null
          : fpts_against + (fpts_against_decimal ?? 0) / 100,
      waiver: waiver_position ?? null,
      avatarUrl: user?.avatar
        ? `https://sleepercdn.com/avatars/thumbs/${encodeURIComponent(user.avatar)}`
        : null,
    }
  })
  rows.sort(
    (a, b) =>
      b.wins - a.wins ||
      b.pointsFor - a.pointsFor ||
      a.teamName.localeCompare(b.teamName),
  )
  return rows.map((row, i) => ({ ...row, rank: i + 1 }))
}

export interface League {
  season: string
  status: string
  settings: { start_week?: number; last_scored_leg?: number; leg?: number }
  roster_positions: string[]
}
export interface NFLState {
  season: string
  season_type: string
  week: number
}
export type WeekPhase = "past" | "current" | "future"
export interface WeekContext {
  season: number
  first: number
  last: number
  selected: number
  phase: WeekPhase
}

export function resolveWeek(
  league: League,
  state: NFLState | null,
  raw: string | string[] | undefined,
): WeekContext | null {
  const season = Number(league.season)
  const { start_week, last_scored_leg, leg } = league.settings
  const first = Math.max(1, start_week || 1)
  const complete = league.status === "complete"
  const end = season < 2021 ? 17 : 18
  const last =
    complete && last_scored_leg && last_scored_leg > 0
      ? Math.min(end, last_scored_leg)
      : end
  if (!Number.isInteger(season) || first > last) {
    return null
  }
  // Keep the comparison week outside the playable range during the offseason.
  const nflSeason = Number(state?.season)
  let active: number
  if (
    complete ||
    season < nflSeason ||
    (season === nflSeason && state?.season_type === "post")
  ) {
    active = last + 1
  } else if (
    season > nflSeason ||
    ["pre_draft", "drafting"].includes(league.status) ||
    state?.season_type === "pre"
  ) {
    active = 0
  } else {
    const current =
      state?.season_type === "regular"
        ? state.week
        : league.status === "in_season"
          ? leg
          : null
    if (!current || current < 1) {
      return null
    }
    active = current
  }
  const requested =
    typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : 0
  const selected =
    requested >= first && requested <= last
      ? requested
      : Math.max(first, Math.min(last, active))
  return {
    season,
    first,
    last,
    selected,
    phase:
      selected === active ? "current" : selected < active ? "past" : "future",
  }
}

type Snapshot = Pick<
  SleeperRoster,
  "roster_id" | "players" | "starters" | "reserve" | "taxi"
>
export interface WeeklyRoster extends Snapshot {
  matchup_id: number | null
  points?: number | null
  custom_points?: number | null
  players_points?: Record<string, number | null> | null
  starters_points?: (number | null)[] | null
}
export interface WeekPlayer extends PlayerTab {
  context: string | null
  statLine: string | null
}
export interface Entry {
  id: string
  points: number | null
  player?: WeekPlayer
}
export interface TeamLineup {
  available: boolean
  score: number | null
  starters: { slot: string; entry: Entry | null }[]
  bench: Entry[] | null
  reserve: Entry[]
  taxi: Entry[]
}
export interface Matchup {
  id: number
  leftId: number
  rightId: number
}
export interface MatchupsData {
  configured: boolean
  standings: LeagueTeam[] | null
  week: WeekContext | null
  games: Matchup[] | null
  lineups: Record<number, TeamLineup>
}
export function groupGames(rows: WeeklyRoster[]): Matchup[] {
  const groups = new Map<number, Set<number>>()
  for (const { matchup_id: id, roster_id } of rows) {
    if (id == null) {
      continue
    }
    const group = groups.get(id) ?? new Set<number>()
    group.add(roster_id)
    groups.set(id, group)
  }
  const games: Matchup[] = []
  for (const [id, group] of groups) {
    if (group.size !== 2) {
      continue
    }
    const [leftId, rightId] = [...group].sort((a, b) => a - b)
    games.push({ id, leftId, rightId })
  }
  return games.sort((a, b) => a.id - b.id)
}

export function buildLineup(
  phase: WeekPhase,
  positions: string[],
  weekly?: WeeklyRoster,
  current?: SleeperRoster,
): TeamLineup {
  const scored = phase === "future" ? undefined : weekly
  const fallback = phase === "past" ? undefined : current
  const starters = scored?.starters ?? fallback?.starters
  const roster = scored?.players ? scored : fallback
  const players = new Set(roster?.players)
  const slots = positions.filter((slot) => !["BN", "IR", "TAXI"].includes(slot))
  function entry(id: string, index?: number): Entry {
    const starterPoints =
      index !== undefined && scored?.starters?.[index] === id
        ? scored.starters_points?.[index]
        : null
    return { id, points: scored?.players_points?.[id] ?? starterPoints ?? null }
  }
  const used = new Set<string>()
  const starting = starters
    ? Array.from(
        { length: Math.max(starters.length, slots.length) },
        (_, i) => {
          const id = starters[i]?.trim()
          const filled = id && (id !== "0" || players.has(id))
          if (filled) {
            used.add(id)
          }
          return {
            slot: slots[i] ?? "Starter",
            entry: filled ? entry(id, i) : null,
          }
        },
      )
    : []
  function remaining(ids: Iterable<string>): Entry[] {
    const entries: Entry[] = []
    for (const id of ids) {
      if (!id || used.has(id)) {
        continue
      }
      used.add(id)
      entries.push(entry(id))
    }
    return entries
  }
  const reserve = remaining(roster?.reserve ?? [])
  const taxi = remaining(roster?.taxi ?? [])
  return {
    available: !!starters,
    score: scored?.custom_points ?? scored?.points ?? null,
    starters: starting,
    bench: starters && roster?.players ? remaining(players) : null,
    reserve,
    taxi,
  }
}
