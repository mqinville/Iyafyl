import type { Metadata } from "next"
import { getMatchups } from "@/lib/server/matchups"
import { WeekPicker } from "@/components/matchups/week-picker"
import { MatchupCard } from "@/components/matchups/matchup-card"
import { LeagueStandings } from "@/components/matchups/league-standings"

export const metadata: Metadata = {
  title: "Matchups",
}

interface MatchupsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function MatchupsPage({
  searchParams,
}: MatchupsPageProps) {
  const { configured, week, games, lineups, standings } = await getMatchups(
    (await searchParams).week,
  )
  const teams = new Map(standings?.map((team) => [team.rosterId, team]))
  const side = (id: number) => ({
    id,
    team: teams.get(id),
    lineup: lineups[id],
  })
  return (
    <main
      id="main"
      className="gutter-x mx-auto max-w-5xl space-y-6 py-8 sm:py-12"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl font-bold uppercase">
          Matchups <span className="text-muted-foreground">{week?.season}</span>
        </h1>
        {week && <WeekPicker week={week} />}
      </header>
      {!configured ? (
        <p>Set LEAGUE_ID to connect your Sleeper league.</p>
      ) : !week || !games ? (
        <p>Matchups are unavailable right now.</p>
      ) : !games.length ? (
        <p>No matchups scheduled for this week.</p>
      ) : (
        <div className="grid gap-4">
          {week.phase === "future" && (
            <p className="text-sm text-muted-foreground">
              Current lineup · Scores available on game day
            </p>
          )}
          {games.map(({ id, leftId, rightId }) => (
            <MatchupCard
              key={`${week.season}-${week.selected}-${id}`}
              week={week}
              left={side(leftId)}
              right={side(rightId)}
            />
          ))}
        </div>
      )}
      {configured && (
        <LeagueStandings teams={standings} week={week?.selected} />
      )}
    </main>
  )
}
