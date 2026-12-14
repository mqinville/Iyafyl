import "server-only"

import { placeholderStandings } from "@/lib/league"
import type { HomeData, SleeperRoster, SleeperUser } from "@/lib/types"

import { rankRosters } from "@/lib/matchups"

const BASE_URL = "https://api.sleeper.app/v1"

export async function sleeperFetch<T>(
  path: string,
  revalidate = 300,
): Promise<T> {
  const res = await fetch(
    `${BASE_URL}${path}`,
    revalidate ? { next: { revalidate } } : { cache: "no-store" },
  )
  if (!res.ok) {
    throw new Error(`Sleeper ${path} responded ${res.status}`)
  }
  return (await res.json()) as T
}

export async function fetchLeagueMembers(
  leagueId: string,
): Promise<{ rosters: SleeperRoster[]; users: SleeperUser[] }> {
  const [rosters, users] = await Promise.all([
    sleeperFetch<SleeperRoster[]>(`/league/${leagueId}/rosters`),
    sleeperFetch<SleeperUser[]>(`/league/${leagueId}/users`),
  ])
  if (!Array.isArray(rosters) || !Array.isArray(users)) {
    throw new Error("Sleeper rosters or users response was not an array")
  }
  return { rosters, users }
}

export async function getHomeData(): Promise<HomeData> {
  const leagueId = process.env.LEAGUE_ID
  if (!leagueId) {
    return {
      source: "placeholder",
      standings: placeholderStandings,
      totalTeams: placeholderStandings.length,
    }
  }

  try {
    const { rosters, users } = await fetchLeagueMembers(leagueId)
    const standings = rankRosters(rosters, users)
    return { source: "sleeper", standings, totalTeams: standings.length }
  } catch (error) {
    console.error(`Sleeper standings failed for league ${leagueId}`, error)
    return { source: "sleeper-unavailable", standings: null, totalTeams: 0 }
  }
}
