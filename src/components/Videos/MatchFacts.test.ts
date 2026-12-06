/// <reference types="bun" />
// Match facts (switch ends, games, final scores, first server): what the fields send
// to PATCH /videos/{id}, and what they refuse while typing. Run: `bun run test:unit`.

import { describe, expect, test } from "bun:test"
import type { VideoPublic } from "@/client"
import {
  DEFAULT_FACTS,
  factsFromVideo,
  factsProblem,
  factsUpdate,
  hasFacts,
  isFinalScore,
  type MatchFactsValue,
} from "./MatchFacts"

const facts = (patch: Partial<MatchFactsValue>): MatchFactsValue => ({
  ...DEFAULT_FACTS,
  ...patch,
})
const final = (near: string, far: string, unfinished = false) => ({
  near,
  far,
  unfinished,
})

describe("final scores", () => {
  test("a game ends at 21 with a 2-point lead, 2 ahead from 22, or 30-29", () => {
    expect(isFinalScore(21, 19)).toBe(true)
    expect(isFinalScore(15, 21)).toBe(true)
    expect(isFinalScore(21, 20)).toBe(false)
    expect(isFinalScore(24, 22)).toBe(true)
    expect(isFinalScore(25, 22)).toBe(false)
    expect(isFinalScore(30, 29)).toBe(true)
    expect(isFinalScore(31, 29)).toBe(false)
  })

  test("problems: half a score, or one a game can't end on", () => {
    expect(factsProblem(facts({}))).toBeUndefined()
    expect(
      factsProblem(
        facts({ finals: [final("21", ""), final("", ""), final("", "")] }),
      ),
    ).toBe("Game 1: give both teams' points")
    expect(
      factsProblem(
        facts({
          finals: [final("21", "15"), final("21", "20"), final("", "")],
        }),
      ),
    ).toMatch(/^Game 2: 21-20 isn't a final score/)
    // Games past the count aren't checked (or sent)
    expect(
      factsProblem(
        facts({
          gamesPlayed: 1,
          finals: [final("21", "15"), final("9", "9"), final("", "")],
        }),
      ),
    ).toBeUndefined()
  })
})

describe("what's sent", () => {
  test("nothing known: unsure, no games, no scores", () => {
    expect(factsUpdate(DEFAULT_FACTS)).toEqual({
      players_switch_ends: "unsure",
      games_played: null,
      final_scores: null,
      first_server: "unknown",
    })
    expect(hasFacts(DEFAULT_FACTS)).toBe(false)
  })

  test("scores by game: not remembered = null, trailing ones left out, the last can be unfinished", () => {
    const value = facts({
      switchEnds: "no",
      gamesPlayed: 3,
      finals: [final("21", "15"), final("", ""), final("", "", true)],
      firstServer: "far",
    })
    expect(factsUpdate(value)).toEqual({
      players_switch_ends: "no",
      games_played: 3,
      final_scores: [
        { finished: true, near: 21, far: 15 },
        null,
        { finished: false },
      ],
      first_server: "far",
    })
    expect(hasFacts(value)).toBe(true)
    expect(
      factsUpdate(
        facts({ finals: [final("21", "15"), final("", ""), final("", "")] }),
      ).final_scores,
    ).toEqual([{ finished: true, near: 21, far: 15 }])
  })

  test("what's saved comes back into the fields", () => {
    const video = {
      players_switch_ends: "yes",
      games_played: 2,
      final_scores: [
        { finished: true, near: 19, far: 21 },
        { finished: false },
      ],
      first_server: "near",
    } as VideoPublic
    expect(factsFromVideo(video)).toEqual({
      switchEnds: "yes",
      gamesPlayed: 2,
      finals: [final("19", "21"), final("", "", true), final("", "")],
      firstServer: "near",
    })
  })
})
