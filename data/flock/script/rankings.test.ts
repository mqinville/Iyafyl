import { describe, expect, test } from "bun:test"

import type { FlockRankingRow } from "./flock-api"
import { buildListRows, mapRows, type FlockPlayers } from "./rankings"

const SLEEPER_ID = "4046"

// Flock 501 maps to Sleeper 4046 through /players.
const players: FlockPlayers = {
  "501": { player_id: 501, sleeper_id: SLEEPER_ID, position: "QB" },
}

const confirmed: FlockRankingRow = {
  playerId: 501,
  playerName: "Confirmed QB",
  position: "QB",
  averageRank: 3,
  overallRanks: { Alice: 2 },
}

// Flock 4046 has no /players entry, so its raw id is guessed as Sleeper 4046.
function guess(position: string): FlockRankingRow {
  return {
    playerId: Number(SLEEPER_ID),
    playerName: `Guessed ${position}`,
    position,
    averageRank: 90,
    overallRanks: { Alice: 88, Bob: 91 },
  }
}

function publish(rows: FlockRankingRow[]) {
  const result = mapRows(rows, players)
  return {
    result,
    rows: buildListRows(
      "REDRAFT",
      { format: "REDRAFT", data: rows },
      result.mapped,
      "2026-12-09T00:00:00.000Z",
    ),
  }
}

describe("mapRows with a fallback id colliding with a confirmed mapping", () => {
  for (const position of ["QB", "RB"]) {
    for (const order of ["confirmed first", "guess first"]) {
      test(`${position} guess, ${order}`, () => {
        const input =
          order === "confirmed first"
            ? [confirmed, guess(position)]
            : [guess(position), confirmed]
        const { result, rows } = publish(input)

        expect(result.mapped).toHaveLength(1)
        expect(result.mapped[0].row).toBe(confirmed)
        expect(result.mapped[0].viaFallback).toBe(false)
        expect(result.ambiguous).toEqual([`Guessed ${position} (4046)`])

        expect(rows.rankings).toHaveLength(1)
        expect(rows.rankings[0]).toMatchObject({
          player_id: SLEEPER_ID,
          flock_player_id: "501",
          average_rank: 3,
        })
        expect(
          rows.creators.map((c) => [c.creator, c.player_id, c.overall_rank]),
        ).toEqual([["Alice", SLEEPER_ID, 2]])
      })
    }
  }
})

describe("mapRows fallback guesses", () => {
  test("a guess colliding with another guess is skipped", () => {
    const { result } = publish([guess("QB"), guess("RB")])
    expect(result.mapped).toHaveLength(0)
    expect(result.ambiguous).toHaveLength(2)
  })

  test("a lone guess is kept for the players check", () => {
    const { result } = publish([guess("QB")])
    expect(result.mapped).toHaveLength(1)
    expect(result.mapped[0].viaFallback).toBe(true)
  })
})
