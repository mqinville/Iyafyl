import type { FC } from "react"
import { PlayerAvatar } from "@/components/player-avatar"
import { formatRecord } from "@/lib/format"
import type { LeagueTeam } from "@/lib/matchups"
import { cn } from "@/lib/utils"

interface TeamSummaryProps {
  team?: LeagueTeam
  id: number
  score: number | null
  opponent: number | null
  right?: boolean
}
const TeamSummary: FC<TeamSummaryProps> = ({
  team,
  id,
  score,
  opponent,
  right,
}) => {
  const name = team?.teamName ?? "Team " + id
  const known = score !== null && opponent !== null
  const leader = known && score > opponent
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-5",
        right && "items-end text-right sm:flex-row-reverse sm:items-center",
        leader && "border-brand/60 bg-brand/5",
      )}
    >
      <PlayerAvatar
        name={name}
        imageUrl={team?.avatarUrl ?? null}
        position={null}
      />
      <span className="min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {team && <span>@{team.manager}</span>}
        <strong className="block py-0.5 text-sm text-foreground sm:text-base">
          {name}
        </strong>
        {team && formatRecord(team.wins, team.losses, team.ties)}
      </span>
      <span
        className={cn(
          "font-display text-2xl font-bold tabular-nums sm:text-3xl",
          leader && "text-brand-text",
        )}
      >
        {score?.toFixed(2) ?? "—"}
        {known && (leader || score === opponent) && (
          <span className="block font-sans text-[10px] tracking-widest uppercase">
            {leader ? "Leader" : "Tied"}
          </span>
        )}
      </span>
    </span>
  )
}
interface MatchupSummaryProps {
  left: Omit<TeamSummaryProps, "opponent" | "right">
  right: Omit<TeamSummaryProps, "opponent" | "right">
}
export const MatchupSummary: FC<MatchupSummaryProps> = ({ left, right }) => (
  <span className="relative grid grid-cols-2 gap-2 text-left">
    <TeamSummary {...left} opponent={right.score} />
    <span className="absolute top-1/2 left-1/2 grid size-6 -translate-1/2 place-items-center rounded-full border bg-background font-display text-xs font-bold text-muted-foreground sm:size-8">
      VS
    </span>
    <TeamSummary {...right} right opponent={left.score} />
  </span>
)
