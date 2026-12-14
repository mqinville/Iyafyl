import Link from "next/link"
import { notFound } from "next/navigation"
import { TeamStanding } from "@/components/matchups/league-standings"
import { LineupGrid } from "@/components/matchups/lineup-grid"
import { WeekPicker } from "@/components/matchups/week-picker"
import { getMatchups } from "@/lib/server/matchups"

interface TeamPageProps {
  params: Promise<{ rosterId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
export default async function TeamPage({
  params,
  searchParams,
}: TeamPageProps) {
  const { rosterId } = await params
  const id = Number(rosterId)
  if (!/^[1-9]\d*$/.test(rosterId) || !Number.isSafeInteger(id)) {
    notFound()
  }
  const { week, games, lineups, standings } = await getMatchups(
    (await searchParams).week,
    id,
  )
  const team = standings?.find((row) => row.rosterId === id)
  if (standings && !team) {
    notFound()
  }
  const game = games?.find((row) => row.leftId === id || row.rightId === id)
  const opponentId = game?.leftId === id ? game.rightId : game?.leftId
  const opponent = standings?.find((row) => row.rosterId === opponentId)
  const lineup = lineups[id]
  return (
    <main id="main" className="gutter-x mx-auto max-w-3xl space-y-5 py-8">
      <Link
        href={"/matchups" + (week ? "?week=" + week.selected : "")}
        className="text-sm font-medium text-brand-text hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        ← Back to matchups
      </Link>
      <h1 className="font-display text-4xl font-bold uppercase [overflow-wrap:anywhere]">
        {team?.teamName ?? "Team " + id}
      </h1>
      {team ? (
        <div className="rounded-xl border bg-card">
          <TeamStanding team={team} />
        </div>
      ) : (
        <p>Team details are unavailable right now.</p>
      )}
      {week && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold uppercase">
            {week.season} ·{" "}
            {week.phase === "future" ? "Current lineup" : "Lineup"}
          </h2>
          <WeekPicker week={week} />
        </div>
      )}
      {!games ? (
        <p>Matchups are unavailable right now.</p>
      ) : opponentId ? (
        <p className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3 text-sm font-semibold">
          vs {opponent?.teamName ?? "Team " + opponentId}
          {week?.phase !== "future" && (
            <span className="tabular-nums">
              {lineup.score?.toFixed(2) ?? "—"} :{" "}
              {lineups[opponentId].score?.toFixed(2) ?? "—"}
            </span>
          )}
        </p>
      ) : (
        <p>No matchup scheduled for this week.</p>
      )}
      {lineup && <LineupGrid left={lineup} />}
    </main>
  )
}
