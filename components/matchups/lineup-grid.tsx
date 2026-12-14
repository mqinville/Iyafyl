"use client"
import type { FC } from "react"
import { PlayerAvatar } from "@/components/player-avatar"
import { usePlayerTabs } from "@/components/player-card/player-tabs-provider"
import { playerImageUrl } from "@/lib/sleeper-cdn"
import type { TeamLineup, Entry } from "@/lib/matchups"
import { cn } from "@/lib/utils"

interface LineupPlayerProps {
  entry: Entry
  right?: boolean
}
const LineupPlayer: FC<LineupPlayerProps> = ({
  entry: { id, points, player },
  right,
}) => {
  const { openPlayer } = usePlayerTabs()
  const { name, position, team } = player ?? {
    name: "Player " + id,
    position: null,
    team: null,
  }
  return (
    <button
      type="button"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true })
        openPlayer({ id, name, position, team })
      }}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col gap-1 rounded-lg border bg-card p-2 text-left text-xs text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:p-3",
        right && "text-right",
      )}
    >
      <span
        className={cn(
          "flex w-full flex-wrap items-center gap-2",
          right && "flex-row-reverse",
        )}
      >
        <PlayerAvatar
          name={name}
          imageUrl={playerImageUrl(id, position)}
          position={position}
        />
        <span className="min-w-16 flex-1 [overflow-wrap:anywhere]">
          <strong className="block text-sm text-foreground">{name}</strong>
          {[position, team].filter(Boolean).join(" · ")}
        </span>
        <strong className="text-base text-foreground tabular-nums">
          {points?.toFixed(2) ?? "—"}
        </strong>
      </span>
      {player?.context && <span>{player.context}</span>}
      {player?.statLine && (
        <span className="text-prose">{player.statLine}</span>
      )}
    </button>
  )
}
interface LineupGridProps {
  left: TeamLineup
  right?: TeamLineup
}
const sections = {
  starters: "Starters",
  bench: "Bench",
  reserve: "Reserve",
  taxi: "Taxi",
} as const
export const LineupGrid: FC<LineupGridProps> = ({ left, right }) => {
  const teams = right ? [left, right] : [left]
  return (
    <div className="space-y-5">
      {(Object.keys(sections) as (keyof typeof sections)[]).map((section) => {
        const count = Math.max(
          ...teams.map((team) => team[section]?.length ?? 0),
        )
        const missing = (team: TeamLineup) =>
          section === "starters" && !team.available
            ? "Lineup unavailable"
            : section === "bench" && team.available && !team.bench
              ? "Bench unavailable"
              : null
        if (!count && !teams.some(missing)) {
          return null
        }
        return (
          <section key={section} className="space-y-2">
            <h3 className="font-display text-xl font-semibold uppercase">
              {sections[section]}
            </h3>
            {Array.from({ length: count || 1 }, (_, i) => {
              const label =
                section === "starters"
                  ? (left.starters[i]?.slot ?? right?.starters[i]?.slot)
                  : null
              const cell = (team: TeamLineup, reverse = false) => {
                const entry =
                  section === "starters"
                    ? team.starters[i]?.entry
                    : team[section]?.[i]
                return entry ? (
                  <LineupPlayer entry={entry} right={reverse} />
                ) : (
                  <span className="self-center text-center text-xs text-muted-foreground">
                    {(i === 0 && missing(team)) ||
                      (entry === null ? "Empty" : "—")}
                  </span>
                )
              }
              return (
                <div
                  key={i}
                  className={cn(
                    "grid gap-1 sm:gap-2",
                    right
                      ? "grid-cols-[1fr_2.5rem_1fr] sm:grid-cols-[1fr_4rem_1fr]"
                      : "grid-cols-[3rem_1fr]",
                  )}
                >
                  {right && cell(left)}
                  <span className="self-center text-center font-mono text-[10px] font-semibold text-muted-foreground [overflow-wrap:anywhere] sm:text-xs">
                    {label}
                  </span>
                  {right ? cell(right, true) : cell(left)}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
