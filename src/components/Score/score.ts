import type {
  ScoreMissedPoint,
  ScorePublic,
  ScoreRally,
  ScoreState,
  VideoPublic,
} from "@/client"

// Automatic scoring (doubles): the backend decodes who won each point from the serves
// (GET /videos/{id}/score). Teams are "near" / "far": the side each team stands on when
// the match starts; they keep that name after changing ends. Everything here is pure,
// so the screens and the tests share it.

export type Team = "near" | "far"
export const TEAMS: Team[] = ["near", "far"]
export const other = (team: Team): Team => (team === "near" ? "far" : "near")

/** A team's name, or the upload's placeholder (the export's scoreboard uses it too). */
export function teamName(
  names: { near_name?: string | null; far_name?: string | null },
  team: Team,
): string {
  const name = team === "near" ? names.near_name : names.far_name
  return name?.trim() || (team === "near" ? "Side A" : "Side B")
}

/** Scoring is on for this video (doubles only). */
export const isScoring = (video: VideoPublic) =>
  video.track_score && video.match_type === "doubles"

/** "Add the score?": doubles, not tracking yet. Singles can't be scored (yet). */
export const canAddScore = (video: VideoPublic) =>
  video.match_type === "doubles" && !video.track_score

/** The score is decoded (with or without open questions). */
export const hasScore = (video: VideoPublic) =>
  isScoring(video) &&
  (video.score_status === "needs_check" || video.score_status === "ready")

/** The score before the first point: 0-0 in game 1. */
export const startState = (server: Team | null): ScoreState => ({
  game: 1,
  near: 0,
  far: 0,
  games_near: 0,
  games_far: 0,
  server,
  game_end: false,
  match_end: false,
})

/** What a scoreboard shows: points in the current game, games won, who serves. */
export type Board = {
  game: number
  points: Record<Team, number>
  games: Record<Team, number>
  server: Team | null
  over: boolean
}

/** The board for a score as it is: after a game's last point that game's final
 * points with the games count already updated (0-0 only comes with the next rally,
 * see intoRally), the winner serving; after the match no server. */
export function board(state: ScoreState): Board {
  return {
    game: state.game,
    points: { near: state.near, far: state.far },
    games: { near: state.games_near, far: state.games_far },
    server: state.server ?? null,
    over: state.match_end,
  }
}

/** The score going into a rally: after a game's last point, the new game at 0-0
 * (games and server as that point left them). */
export function intoRally(state: ScoreState): ScoreState {
  if (!state.game_end || state.match_end) return state
  return { ...state, game: state.game + 1, near: 0, far: 0, game_end: false }
}

type Step = { from: number; state: ScoreState }

/**
 * When each score starts to show, over SOURCE time (the backend's
 * app/scoring/scoreboard.py state_steps, which the export draws from; the shared
 * fixture tests/fixtures/scoreboard/boards.json keeps them in step): at a rally's
 * start the score going into it (after any missed point before it, which has no
 * chapter; after a game's last point the new game's 0-0), from its end the score
 * after it (after a game's last point: that game's final score).
 */
function steps(score: ScorePublic): Step[] {
  const missed = new Map<number, ScoreState[]>()
  for (const point of score.missed_points) {
    const list = missed.get(point.before_rally_id) ?? []
    list.push(point.score)
    missed.set(point.before_rally_id, list)
  }
  const out: Step[] = []
  let current = startState(score.first_server ?? null)
  for (const rally of score.rallies) {
    for (const state of missed.get(rally.rally_id) ?? []) current = state
    out.push({ from: rally.start, state: intoRally(current) })
    current = rally.score
    out.push({ from: rally.end, state: current })
  }
  return out
}

/**
 * The score at `t` seconds of the video, as the export's scoreboard shows it (like
 * TV): during a rally the score going into it, from its end the new one; between
 * rallies and after the match the last one (after a game's last point that game's
 * final score, until the next rally starts the new game at 0-0); before the match's
 * first rally nothing (undefined).
 */
export function scoreAt(score: ScorePublic, t: number): ScoreState | undefined {
  let state: ScoreState | undefined
  for (const step of steps(score)) {
    if (step.from > t) break
    state = step.state
  }
  return state
}

/** The scoreboard at `t` seconds of the video (undefined: it doesn't show then). */
export function boardAt(score: ScorePublic, t: number): Board | undefined {
  const state = scoreAt(score, t)
  return state && board(state)
}

/** The header's live score: "Game 2 · Britney & Mai 5, Ken & Joe 3" (0-0 before the match). */
export function headline(
  score: ScorePublic,
  state: ScoreState | undefined,
): string {
  const b = board(state ?? startState(score.first_server ?? null))
  const [a, z] = TEAMS.map(
    (team) => `${teamName(score, team)} ${b.points[team]}`,
  )
  return `${b.over ? "Final" : `Game ${b.game}`} · ${a}, ${z}`
}

/** "5-3": the game's points after a rally, near team first. */
export const pointsText = (state: ScoreState) => `${state.near}-${state.far}`

/** The match's rallies by id, and the missed points (no chapter) before each rally. */
export function scoreIndex(score: ScorePublic) {
  const byRally = new Map<number, ScoreRally>(
    score.rallies.map((r) => [r.rally_id, r]),
  )
  const missedBefore = new Map<number, ScoreMissedPoint[]>()
  for (const missed of score.missed_points) {
    const list = missedBefore.get(missed.before_rally_id) ?? []
    list.push(missed)
    missedBefore.set(missed.before_rally_id, list)
  }
  // The first rally of each game that counts: "Game 2" goes above it
  const gameStarts = new Map<number, number>()
  let game = 0
  for (const rally of score.rallies) {
    if (rally.score.game !== game) {
      game = rally.score.game
      gameStarts.set(rally.rally_id, game)
    }
  }
  return { byRally, missedBefore, gameStarts }
}

/** Points the decoder isn't sure about (and the user hasn't decided). */
export const unsurePoints = (score: ScorePublic) =>
  score.rallies.filter((r) => r.unsure && r.decided_by === "decoder")

/** The bounds to propose: the first and the last rally that isn't a "maybe". */
export function proposedBounds(
  rallies: { id: number; is_maybe?: boolean | null }[],
  video: Pick<VideoPublic, "match_start_rally_id" | "match_end_rally_id">,
): { start: number; end: number } | undefined {
  const ids = new Set(rallies.map((r) => r.id))
  if (
    video.match_start_rally_id != null &&
    video.match_end_rally_id != null &&
    ids.has(video.match_start_rally_id) &&
    ids.has(video.match_end_rally_id)
  )
    return { start: video.match_start_rally_id, end: video.match_end_rally_id }
  const sure = rallies.filter((r) => !r.is_maybe)
  const list = sure.length > 0 ? sure : rallies
  if (list.length === 0) return undefined
  return { start: list[0].id, end: list[list.length - 1].id }
}

// --- Sides (teams change ends) --------------------------------------------------------

/** Where someone stands at a moment: the camera's side or the other one. */
export type Side = "near" | "far"
/** Where each team (named by its side at the start) stands at a moment. */
export type Sides = Record<Team, Side>
const flip = (side: Side): Side => (side === "near" ? "far" : "near")
export const START_SIDES: Sides = { near: "near", far: "far" }

/** The team nearest the camera. */
export const nearTeam = (sides: Sides): Team =>
  sides.near === "near" ? "near" : "far"

/** The sides during a rally, from who won it and where they stood (undefined: no point). */
export function sidesOf(point: {
  winner?: string | null
  winner_side?: string | null
}): Sides | undefined {
  if (!point.winner || !point.winner_side) return undefined
  const side = point.winner_side as Side
  return point.winner === "near"
    ? { near: side, far: flip(side) }
    : { near: flip(side), far: side }
}

/**
 * Where the teams stand during each of the match's rallies (a rally that wasn't a
 * point takes the last known sides). Teams change ends between games and at 11 in
 * game 3, if they follow the rules: the decoder works out whether they did.
 */
export function sidesByRally(score: ScorePublic): Map<number, Sides> {
  const out = new Map<number, Sides>()
  let current = START_SIDES
  for (const rally of score.rallies) {
    current = sidesOf(rally) ?? current
    out.set(rally.rally_id, current)
  }
  return out
}

/**
 * The sides in each game: from its first point (a rally that wasn't one doesn't say
 * where anyone stood); a game with no points yet keeps the sides from before it.
 */
export function sidesByGame(score: ScorePublic): Map<number, Sides> {
  const bySide = sidesByRally(score)
  const out = new Map<number, Sides>()
  for (const rally of score.rallies) {
    const game = rally.score.game
    const known = sidesOf(rally)
    if (known && !out.has(game)) out.set(game, known)
  }
  // Games without a point: what was known before them
  for (const rally of score.rallies) {
    const game = rally.score.game
    if (!out.has(game)) out.set(game, bySide.get(rally.rally_id) ?? START_SIDES)
  }
  return out
}

/** "Near side" / "Far side", with the game when it's known: "Far side in game 2". */
export function sideHint(side: Side, game?: number): string {
  const text = side === "near" ? "Near side" : "Far side"
  return game ? `${text} in game ${game}` : text
}

/** The end changes the rules call for, in words. */
export const END_CHANGE_TEXT = {
  after_game_1: "after game 1",
  after_game_2: "after game 2",
  game_3_at_11: "at 11 in game 3",
} as const
export type EndChange = keyof typeof END_CHANGE_TEXT

/** The game played right after an end change. */
export const gameAfter = (change: EndChange) =>
  change === "after_game_1" ? 2 : 3

/** Sides just before an end change: the rally before the first one after it. */
export function sidesBefore(
  score: ScorePublic,
  atRallyId: number,
): Sides | undefined {
  const bySide = sidesByRally(score)
  const i = score.rallies.findIndex((r) => r.rally_id === atRallyId)
  if (i <= 0) return i === 0 ? START_SIDES : undefined
  return bySide.get(score.rallies[i - 1].rally_id)
}

export const switchedSides = (sides: Sides): Sides => ({
  near: flip(sides.near),
  far: flip(sides.far),
})
