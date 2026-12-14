"use client"
import { type FC, useTransition, useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectItem,
  SelectValue,
} from "@/components/ui/select"
import type { WeekContext } from "@/lib/matchups"

const LiveRefresh: FC = () => {
  const router = useRouter()
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        router.refresh()
      }
    }
    const timer = setInterval(refresh, 60000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [router])
  return null
}
interface WeekPickerProps {
  week: WeekContext
}
export const WeekPicker: FC<WeekPickerProps> = ({
  week: { first, last, selected, phase },
}) => {
  const router = useRouter()
  const path = usePathname()
  const [pending, start] = useTransition()
  const go = (week: number) => start(() => router.push(path + "?week=" + week))
  return (
    <div className="flex items-center gap-1" aria-busy={pending}>
      {phase === "current" && <LiveRefresh />}
      {pending && (
        <LoaderCircle
          aria-label="Loading week"
          className="size-4 animate-spin"
        />
      )}
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous week"
        disabled={pending || selected === first}
        onClick={() => go(selected - 1)}
      >
        <ChevronLeft />
      </Button>
      <Select
        disabled={pending}
        value={String(selected)}
        onValueChange={(v) => go(Number(v))}
      >
        <SelectTrigger aria-label="Week" className="bg-card font-semibold">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: last - first + 1 }, (_, i) => (
            <SelectItem key={i} value={String(i + first)}>
              Week {i + first}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next week"
        disabled={pending || selected === last}
        onClick={() => go(selected + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  )
}
