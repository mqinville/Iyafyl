import { test, expect } from "bun:test"
import {
  rankRosters,
  resolveWeek,
  groupGames,
  buildLineup,
} from "@/lib/matchups"
import { formatRecord } from "@/lib/format"

const slots = ["QB", "RB", "RB", "FLEX", "BN"]
const league = {
  season: "2026",
  status: "in_season",
  settings: { leg: 12 },
  roster_positions: slots,
}
const nfl = { season: "2026", season_type: "regular", week: 14 }
const weekly = {
  roster_id: 1,
  matchup_id: 2,
  players: ["A", "KC", "C", "D", "D", "I", "T"],
  starters: ["A", "0", "C", "KC"],
  points: 24,
  custom_points: 0,
  players_points: { A: 0, C: -2 },
  starters_points: [10, 0, 3, 5],
}
const current = {
  roster_id: 1,
  settings: {},
  owner_id: null,
  players: ["B", "D", "I", "T"],
  starters: ["B"],
  reserve: ["I"],
  taxi: ["T"],
}

test("week defaults and boundaries", () => {
  for (const raw of [undefined, "0", "19", "-1", "1.5", "1e1", ["2", "3"]]) {
    expect(resolveWeek(league, nfl, raw)).toMatchObject({
      selected: 14,
      phase: "current",
    })
  }
  expect(resolveWeek(league, nfl, "18")?.selected).toBe(18)
  expect(resolveWeek(league, null, undefined)?.selected).toBe(12)
  expect(resolveWeek({ ...league, settings: {} }, null, "1")).toBeNull()
  expect(
    resolveWeek(
      { ...league, settings: { start_week: 3 } },
      { ...nfl, season_type: "pre" },
      "1",
    ),
  ).toMatchObject({ phase: "future", selected: 3 })
  expect(
    resolveWeek(
      { ...league, status: "complete", settings: { last_scored_leg: 16 } },
      nfl,
      "17",
    ),
  ).toMatchObject({ phase: "past", selected: 16, last: 16 })
  expect(
    resolveWeek({ ...league, season: "2020" }, nfl, undefined)?.selected,
  ).toBe(17)
  expect(
    resolveWeek(league, { ...nfl, season_type: "post" }, "18")?.phase,
  ).toBe("past")
})

test("only scheduled pairs appear in stable order", () => {
  expect(
    groupGames(
      [
        [4, 2],
        [6, null],
        [3, 1],
        [1, 2],
        [5, null],
        [2, 1],
      ].map(([id, game]) => ({ roster_id: id!, matchup_id: game })),
    ),
  ).toEqual([
    { id: 1, leftId: 2, rightId: 3 },
    { id: 2, leftId: 1, rightId: 4 },
  ])
  expect(groupGames([])).toEqual([])
})

test("active scores, repeated slots and empty positions", () => {
  const row = buildLineup("current", slots, weekly, current)
  expect(row.score).toBe(0)
  expect(
    row.starters.map(({ slot, entry }) => [slot, entry?.id, entry?.points]),
  ).toEqual([
    ["QB", "A", 0],
    ["RB", undefined, undefined],
    ["RB", "C", -2],
    ["FLEX", "KC", 5],
  ])
  expect(row.bench).toEqual(["D", "I", "T"].map((id) => ({ id, points: null })))
  expect(
    buildLineup("current", slots, { ...weekly, custom_points: -3 }).score,
  ).toBe(-3)
  expect(
    buildLineup("current", [], { ...weekly, players: ["0"], starters: ["0"] })
      .starters[0],
  ).toMatchObject({ slot: "Starter", entry: { id: "0" } })
})

test("past snapshots never borrow traded players or current reserve labels", () => {
  const row = buildLineup(
    resolveWeek(league, nfl, "13")!.phase,
    slots,
    weekly,
    current,
  )
  expect(row.starters[0].entry?.id).toBe("A")
  expect(row.reserve).toEqual([])
  expect(row.bench?.map((entry) => entry.id)).toEqual(["D", "I", "T"])
  expect(buildLineup("past", slots, undefined, current)).toMatchObject({
    available: false,
    score: null,
    bench: null,
  })
})
for (const week of ["15", "16"]) {
  test(`week ${week} ignores conflicting starters and points`, () => {
    const row = buildLineup(
      resolveWeek(league, nfl, week)!.phase,
      slots,
      weekly,
      current,
    )
    expect(row.score).toBeNull()
    expect(row.starters[0].entry).toEqual({ id: "B", points: null })
    expect(row.bench).toEqual([{ id: "D", points: null }])
    expect(row.reserve[0].id).toBe("I")
    expect(row.taxi[0].id).toBe("T")
  })
}

test("tied records rank by PF and retain PA decimals", () => {
  const rows = rankRosters(
    [1, 2].map((id) => ({
      roster_id: id,
      owner_id: null,
      settings: {
        wins: 4,
        losses: 2,
        ties: 1,
        fpts: 20,
        fpts_decimal: id,
        fpts_against: 14,
        fpts_against_decimal: id === 2 ? 3 : undefined,
      },
    })),
    [],
  )
  expect(
    rows.map((row) => [
      row.rosterId,
      row.pointsAgainst,
      formatRecord(row.wins, row.losses, row.ties),
    ]),
  ).toEqual([
    [2, 14.03, "4–2–1"],
    [1, 14, "4–2–1"],
  ])
})
