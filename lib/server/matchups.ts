import "server-only"
import {
  buildLineup,
  groupGames,
  rankRosters,
  resolveWeek,
  type League,
  type NFLState,
  type WeeklyRoster,
  type MatchupsData,
  type Entry,
} from "@/lib/matchups"
import { fetchLeagueMembers, sleeperFetch } from "@/lib/server/sleeper"
import { getWeekPlayers } from "@/lib/server/players"

function unavailable(error: unknown): null {
  console.error("League matchup data unavailable", error)
  return null
}

export async function getMatchups(
  rawWeek: string | string[] | undefined,
  rosterId?: number,
): Promise<MatchupsData> {
  const id = process.env.LEAGUE_ID
  const result: MatchupsData = {
    configured: !!id,
    standings: null,
    week: null,
    games: null,
    lineups: {},
  }
  if (!id) {
    return result
  }
  const [members, league, state] = await Promise.all([
    fetchLeagueMembers(id).catch(unavailable),
    sleeperFetch<League>(`/league/${id}`).catch(unavailable),
    sleeperFetch<NFLState>("/state/nfl").catch(unavailable),
  ])
  if (members) {
    result.standings = rankRosters(members.rosters, members.users)
  }
  if (!league?.settings || !Array.isArray(league.roster_positions)) {
    return result
  }
  const week = resolveWeek(league, state, rawWeek)
  if (!week) {
    return result
  }
  result.week = week
  const rows = await sleeperFetch<WeeklyRoster[]>(
    `/league/${id}/matchups/${week.selected}`,
    week.phase === "current" ? 0 : 300,
  ).catch(unavailable)
  if (Array.isArray(rows)) {
    result.games = groupGames(rows)
  } else if (rows !== null) {
    console.error("Invalid weekly matchup response")
  }
  const weekly = new Map(
    (Array.isArray(rows) ? rows : []).map((row) => [row.roster_id, row]),
  )
  const current = new Map(members?.rosters.map((row) => [row.roster_id, row]))
  const entries: Entry[] = []
  const teams = new Set<number>()
  if (rosterId) {
    teams.add(rosterId)
  }
  for (const { leftId, rightId } of result.games ?? []) {
    if (!rosterId || leftId === rosterId || rightId === rosterId) {
      teams.add(leftId)
      teams.add(rightId)
    }
  }
  for (const team of teams) {
    const lineup = buildLineup(
      week.phase,
      league.roster_positions,
      weekly.get(team),
      current.get(team),
    )
    result.lineups[team] = lineup
    if (rosterId && team !== rosterId) {
      continue
    }
    for (const { entry } of lineup.starters) {
      if (entry) {
        entries.push(entry)
      }
    }
    entries.push(...(lineup.bench ?? []), ...lineup.reserve, ...lineup.taxi)
  }
  const players = await getWeekPlayers(
    entries.map((entry) => entry.id),
    week.season,
    week.selected,
  ).catch(unavailable)
  if (players) {
    for (const entry of entries) {
      entry.player = players.get(entry.id)
    }
  }
  return result
}
