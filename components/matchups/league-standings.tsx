import type { FC } from "react"
import Link from "next/link"
import { PlayerAvatar } from "@/components/player-avatar"
import { formatRecord } from "@/lib/format"
import type { LeagueTeam } from "@/lib/matchups"

interface TeamStandingProps {
  team: LeagueTeam
}
export const TeamStanding: FC<TeamStandingProps> = ({ team }) => (
  <div className="flex items-center gap-2 p-3 tabular-nums sm:gap-4 sm:p-5">
    <span className="w-5 text-center font-display text-lg font-semibold text-muted-foreground">
      {team.rank}
    </span>
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex items-center gap-2">
        <PlayerAvatar
          name={team.teamName}
          position={null}
          imageUrl={team.avatarUrl}
        />
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <strong>{team.teamName}</strong>{" "}
          <span className="block text-xs text-muted-foreground sm:inline">
            @{team.manager}
          </span>
        </div>
        <strong className="font-display text-xl">
          {formatRecord(team.wins, team.losses, team.ties)}
        </strong>
      </div>
      <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
        <span>PF {team.pointsFor.toFixed(2)}</span>
        <span>PA {team.pointsAgainst?.toFixed(2) ?? "—"}</span>
        <span>Waiver {team.waiver ?? "—"}</span>
      </div>
    </div>
  </div>
)

interface LeagueStandingsProps {
  teams: LeagueTeam[] | null
  week?: number
}
export const LeagueStandings: FC<LeagueStandingsProps> = ({ teams, week }) => (
  <section className="pt-4">
    <h2 className="mb-3 font-display text-2xl font-bold uppercase">
      Current standings
    </h2>
    {teams ? (
      <ol className="divide-y rounded-xl border bg-card">
        {teams.map((team) => (
          <li key={team.rosterId}>
            <Link
              prefetch={false}
              href={"/teams/" + team.rosterId + (week ? "?week=" + week : "")}
              className="block rounded-xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <TeamStanding team={team} />
            </Link>
          </li>
        ))}
      </ol>
    ) : (
      <p>Standings are unavailable right now.</p>
    )}
  </section>
)
