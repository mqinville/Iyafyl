"use client"
import { type FC, useState } from "react"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { usePlayerTabs } from "@/components/player-card/player-tabs-provider"
import { MatchupSummary } from "@/components/matchups/matchup-summary"
import { LineupGrid } from "@/components/matchups/lineup-grid"
import type { TeamLineup, LeagueTeam, WeekContext } from "@/lib/matchups"

interface Side {
  id: number
  team?: LeagueTeam
  lineup: TeamLineup
}
interface MatchupCardProps {
  week: WeekContext
  left: Side
  right: Side
}
export const MatchupCard: FC<MatchupCardProps> = ({ week, left, right }) => {
  const [open, setOpen] = useState(false)
  const { open: playerOpen } = usePlayerTabs()
  const summary = (
    <MatchupSummary
      left={{ ...left, score: left.lineup.score }}
      right={{ ...right, score: right.lineup.score }}
    />
  )
  const guard = (event: Event) => {
    if (playerOpen) {
      event.preventDefault()
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!playerOpen) {
          setOpen(next)
        }
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="w-full cursor-pointer rounded-xl hover:ring-1 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {summary}
        </button>
      </DialogTrigger>
      <DialogContent
        onEscapeKeyDown={guard}
        onInteractOutside={guard}
        className="flex max-h-[90dvh] max-w-[calc(100%-1rem)] flex-col gap-3 p-0 sm:max-w-5xl"
      >
        <DialogTitle className="pt-5 text-center font-display text-xl font-semibold uppercase">
          Week {week.selected}
          {week.phase === "future" ? " · Current lineup" : ""}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {left.team?.teamName ?? "Team " + left.id} versus{" "}
          {right.team?.teamName ?? "Team " + right.id}
        </DialogDescription>
        <div className="space-y-4 overflow-y-auto overscroll-contain px-2 pb-5 sm:px-6">
          {summary}
          <LineupGrid left={left.lineup} right={right.lineup} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
