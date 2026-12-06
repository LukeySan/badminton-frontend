/// <reference types="bun" />
// Scoring helpers: the score at a moment of the video (like the export's scoreboard),
// the board after a game point, the header line, games and missed points for the
// list, and the match bounds to propose. Run: `bun run test:unit`.

import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { ScorePublic, ScoreRally, ScoreState } from "@/client"
import {
  board,
  boardAt,
  headline,
  proposedBounds,
  scoreAt,
  scoreIndex,
  sideHint,
  sidesBefore,
  sidesByGame,
  sidesByRally,
  sidesOf,
  switchedSides,
  teamName,
  unsurePoints,
} from "./score"

const FIXTURE = join(
  import.meta.dir,
  "../../../tests/fixtures/scoreboard/boards.json",
)

const state = (
  near: number,
  far: number,
  extra: Partial<ScoreState> = {},
): ScoreState => ({
  game: 1,
  near,
  far,
  games_near: 0,
  games_far: 0,
  server: "near",
  game_end: false,
  match_end: false,
  ...extra,
})
const rally = (
  id: number,
  start: number,
  score: ScoreState,
  extra: Partial<ScoreRally> = {},
): ScoreRally => ({
  rally_id: id,
  number: id,
  start,
  end: start + 8,
  counts: true,
  winner: "near",
  winner_side: "near",
  confidence: 0.9,
  unsure: false,
  decided_by: "decoder",
  score,
  ...extra,
})
const match = (extra: Partial<ScorePublic> = {}): ScorePublic => ({
  status: "ready",
  near_name: "Britney & Mai",
  far_name: null,
  first_server: "far",
  rallies: [
    rally(1, 10, state(1, 0)),
    rally(2, 30, state(1, 1), { winner: "far" }),
    rally(3, 70, state(2, 1), { unsure: true }),
  ],
  // Played between rallies 2 and 3, no chapter
  missed_points: [
    {
      before_rally_id: 3,
      after_rally_id: 2,
      winner: "near",
      winner_side: "near",
      confirmed: false,
      score: state(2, 1),
    },
  ],
  games: [],
  end_changes: [],
  facts: "none",
  questions: 0,
  evidence: "ready",
  evidence_missing: 0,
  ...extra,
})

describe("the score at a moment (the export's rule)", () => {
  test("like TV: during a rally the score going into it, after its end the new one", () => {
    const score = match()
    // Before the match's first rally: no board (the export draws none)
    expect(scoreAt(score, 0)).toBeUndefined()
    expect(boardAt(score, 9.9)).toBeUndefined()
    // During the first rally: 0-0, the first server
    expect(scoreAt(score, 12)).toMatchObject({ near: 0, far: 0, server: "far" })
    expect(scoreAt(score, 18)).toMatchObject({ near: 1, far: 0 })
    expect(scoreAt(score, 40)).toMatchObject({ near: 1, far: 1 })
    // The missed point counts from the start of the rally after it
    expect(scoreAt(score, 69)).toMatchObject({ near: 1, far: 1 })
    expect(scoreAt(score, 70)).toMatchObject({ near: 2, far: 1 })
    // After the last rally: the last score
    expect(scoreAt(score, 500)).toMatchObject({ near: 2, far: 1 })
  })

  test("after a game point: its final score until the next rally, then 0-0", () => {
    const won = state(21, 19, { game_end: true, games_near: 1, server: "near" })
    // The board shows the score as it is: the game's final points, games updated
    expect(board(won)).toEqual({
      game: 1,
      points: { near: 21, far: 19 },
      games: { near: 1, far: 0 },
      server: "near",
      over: false,
    })
    const score = match({
      rallies: [
        rally(1, 10, won),
        rally(2, 30, state(1, 0, { game: 2, games_near: 1 })),
      ],
      missed_points: [],
    })
    expect(boardAt(score, 18)?.points).toEqual({ near: 21, far: 19 })
    expect(boardAt(score, 29.9)).toMatchObject({
      game: 1,
      points: { near: 21, far: 19 },
      games: { near: 1, far: 0 },
    })
    // The next rally starts the new game: 0-0, the game's winner serving
    expect(boardAt(score, 30)).toEqual({
      game: 2,
      points: { near: 0, far: 0 },
      games: { near: 1, far: 0 },
      server: "near",
      over: false,
    })
    expect(headline(score, scoreAt(score, 20))).toBe(
      "Game 1 · Britney & Mai 21, Side B 19",
    )
    expect(headline(score, scoreAt(score, 31))).toBe(
      "Game 2 · Britney & Mai 0, Side B 0",
    )
  })

  test("after the match's last point: its final score stays, no server", () => {
    const final = state(21, 15, {
      game: 2,
      game_end: true,
      match_end: true,
      games_near: 2,
      server: null,
    })
    const score = match({ rallies: [rally(1, 10, final)], missed_points: [] })
    for (const t of [18, 500])
      expect(boardAt(score, t)).toEqual({
        game: 2,
        points: { near: 21, far: 15 },
        games: { near: 2, far: 0 },
        server: null,
        over: true,
      })
    expect(headline(score, scoreAt(score, 500))).toBe(
      "Final · Britney & Mai 21, Side B 15",
    )
  })

  test("the shared fixture: the same board as the export at every moment", () => {
    // Made by the backend (tests/scoring/test_scoreboard.py, the rule exports draw
    // with); copied here unchanged. A game won 21-1, a rally that isn't a point, a
    // missed point.
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as {
      score: Pick<
        ScorePublic,
        "near_name" | "far_name" | "first_server" | "rallies" | "missed_points"
      >
      checks: {
        t: number
        board: {
          game: number
          near: number
          far: number
          games_near: number
          games_far: number
          server: "near" | "far" | null
          over: boolean
        } | null
      }[]
    }
    const score = fixture.score as ScorePublic
    expect(fixture.checks.length).toBeGreaterThan(100)
    for (const { t, board: want } of fixture.checks) {
      const got = boardAt(score, t)
      expect({ t, board: got ?? null }).toEqual({
        t,
        board: want && {
          game: want.game,
          points: { near: want.near, far: want.far },
          games: { near: want.games_near, far: want.games_far },
          server: want.server,
          over: want.over,
        },
      })
    }
  })

  test("the header line (0-0 before the match); a team without a name: the upload's placeholder", () => {
    const score = match()
    expect(headline(score, state(5, 3))).toBe(
      "Game 1 · Britney & Mai 5, Side B 3",
    )
    expect(headline(score, undefined)).toBe(
      "Game 1 · Britney & Mai 0, Side B 0",
    )
    expect(teamName({ near_name: "  " }, "near")).toBe("Side A")
  })
})

describe("the list", () => {
  test("games start where the game number changes; missed points by the rally after them", () => {
    const score = match({
      rallies: [
        rally(1, 10, state(21, 19, { game_end: true })),
        rally(2, 30, state(1, 0, { game: 2 })),
      ],
      missed_points: [],
    })
    const { gameStarts, byRally } = scoreIndex(score)
    expect([...gameStarts]).toEqual([
      [1, 1],
      [2, 2],
    ])
    expect(byRally.get(2)?.score.game).toBe(2)
    expect(scoreIndex(match()).missedBefore.get(3)).toHaveLength(1)
  })

  test("points to check: unsure, unless the user decided", () => {
    const score = match()
    expect(unsurePoints(score).map((r) => r.rally_id)).toEqual([3])
    score.rallies[2].decided_by = "user"
    expect(unsurePoints(score)).toEqual([])
  })

  test("bounds: the saved ones, else the first and last sure rally", () => {
    const rallies = [
      { id: 1, is_maybe: true },
      { id: 2 },
      { id: 3 },
      { id: 4, is_maybe: true },
    ]
    const none = { match_start_rally_id: null, match_end_rally_id: null }
    expect(proposedBounds(rallies, none)).toEqual({ start: 2, end: 3 })
    expect(
      proposedBounds(rallies, {
        match_start_rally_id: 1,
        match_end_rally_id: 4,
      }),
    ).toEqual({ start: 1, end: 4 })
    // A saved bound that's gone (a rally fix): proposed again
    expect(
      proposedBounds(rallies, {
        match_start_rally_id: 9,
        match_end_rally_id: 4,
      }),
    ).toEqual({ start: 2, end: 3 })
    expect(proposedBounds([], none)).toBeUndefined()
  })
})

describe("sides (teams change ends)", () => {
  test("a point's winner and where they stood give both teams' sides", () => {
    expect(sidesOf({ winner: "near", winner_side: "far" })).toEqual({
      near: "far",
      far: "near",
    })
    expect(sidesOf({ winner: "far", winner_side: "far" })).toEqual({
      near: "near",
      far: "far",
    })
    expect(sidesOf({ winner: null, winner_side: null })).toBeUndefined()
  })

  test("per rally (a non-point keeps the last known), per game, and before a change", () => {
    const score = match({
      rallies: [
        rally(1, 10, state(21, 19, { game_end: true }), {
          winner: "near",
          winner_side: "near",
        }),
        // Game 2: they switched; rally 2 wasn't a point
        rally(2, 30, state(0, 0, { game: 2 }), {
          counts: false,
          winner: null,
          winner_side: null,
        }),
        rally(3, 50, state(0, 1, { game: 2 }), {
          winner: "far",
          winner_side: "near",
        }),
      ],
      missed_points: [],
    })
    const bySide = sidesByRally(score)
    expect(bySide.get(1)).toEqual({ near: "near", far: "far" })
    expect(bySide.get(2)).toEqual({ near: "near", far: "far" })
    expect(bySide.get(3)).toEqual({ near: "far", far: "near" })
    // Game 2's sides come from its first point (rally 3), not the rally before it
    expect(sidesByGame(score).get(2)).toEqual({ near: "far", far: "near" })
    expect(sidesBefore(score, 3)).toEqual({ near: "near", far: "far" })
    expect(switchedSides({ near: "near", far: "far" })).toEqual({
      near: "far",
      far: "near",
    })
  })

  test("hints name the game when it's known", () => {
    expect(sideHint("far", 2)).toBe("Far side in game 2")
    expect(sideHint("near")).toBe("Near side")
  })
})
