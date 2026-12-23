import { useQuery } from "@tanstack/react-query"
import { type ReactNode, useEffect, useMemo, useState } from "react"

import type { ScoreRally, VideoPublic } from "@/client"
import type { Segment } from "@/components/Player/rallies"
import type { RowScoring } from "@/components/Reels/HighlightsPanel"
import {
  factsFromVideo,
  factsProblem,
  factsUpdate,
  MoreDetails,
  SwitchEndsField,
} from "@/components/Videos/MatchFacts"
import { cn } from "@/lib/utils"
import { extractErrorMessage } from "@/utils"
import {
  scoreQueryOptions,
  useAnswerQuestions,
  useSetWinner,
  useUpdateMatch,
} from "./queries"
import { Scoreboard } from "./Scoreboard"
import {
  AddScoreCard,
  BoundsButtons,
  CheckCard,
  ConfirmCard,
  ListDivider,
  MissedPointRow,
  OutsideTag,
  ScoreChip,
} from "./ScoreParts"
import {
  board,
  canAddScore,
  hasScore,
  headline,
  isScoring,
  nearTeam,
  other,
  proposedBounds,
  type Sides,
  scoreAt,
  scoreIndex,
  sidesByGame,
  sidesByRally,
  type Team,
  teamName,
  unsurePoints,
} from "./score"

/** Per viewer, kept in this browser: the scoreboard on the video, a dismissed card. */
const BOARD_KEY = "score-board"
const dismissKey = (videoId: string) => `score-card-dismissed:${videoId}`
function readFlag(key: string, fallback: boolean) {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value === "1"
  } catch {
    return fallback
  }
}
function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0")
  } catch {
    // Private mode or blocked storage: it just isn't remembered
  }
}

export type MatchScore = {
  /** Above the rally list: add the score, confirm the match, or points to check. */
  card: ReactNode
  /** What the score adds to the rows (undefined: nothing). */
  rows: RowScoring | undefined
  /** The header's second line in Highlights: the live score. */
  headline: string | undefined
  /** On the video (top-left, instead of the rally badge) while it's switched on. */
  board: ReactNode
  /** The "Scoreboard" pill next to the mode toggle (scored matches only). */
  toggle: ReactNode
}

/**
 * The scoring flow in Highlights (designs docs/design/Score*.dc.html), driven by the
 * video's score_status:
 * - off, doubles: "Add the score?" (dismissable) → scoring on → the confirm step
 * - needs_bounds: "The match starts at rally 6 and ends at rally 52. Right?", with
 *   Change (Start / End on each row); warm-up and after-match rows are faded
 * - needs_check / ready: the scored view: games, a chip per point (tap to flip),
 *   "Check" points with a card, the scoreboard on the video and the live score
 * Questions (needs_check) are answered on the quick check page (`onCheck`).
 */
export function useMatchScore({
  video,
  segments,
  time,
  onCheck,
}: {
  video: VideoPublic
  segments: Segment[]
  /** Where the video is (seconds): the scoreboard shows the score then. */
  time: number
  /** Go to the quick check (questions to answer). */
  onCheck: () => void
}): MatchScore {
  const scoring = isScoring(video)
  const scored = hasScore(video)
  const score = useQuery(scoreQueryOptions(video.id, scored))
  const updateMatch = useUpdateMatch(video.id)
  const setWinner = useSetWinner(video.id)
  const answer = useAnswerQuestions(video.id)

  // --- Card dismissal and the board switch (this browser only) ----------------------
  const [dismissed, setDismissed] = useState(() =>
    readFlag(dismissKey(video.id), false),
  )
  const [boardOn, setBoardOn] = useState(() => readFlag(BOARD_KEY, true))

  // --- Confirming the match's first and last rally --------------------------------
  const rallies = useMemo(() => segments.map((s) => s.rally), [segments])
  const numberOf = useMemo(
    () => new Map(segments.map((s) => [s.rally.id, s.number])),
    [segments],
  )
  const [bounds, setBounds] = useState(() => proposedBounds(rallies, video))
  const [picking, setPicking] = useState(false)
  // The match facts, as saved at upload (or not): changed here before confirming
  const [facts, setFacts] = useState(() => factsFromVideo(video))
  // Rallies changed (a fix) and a bound is gone: propose again
  useEffect(() => {
    setBounds((current) =>
      current && numberOf.has(current.start) && numberOf.has(current.end)
        ? current
        : proposedBounds(rallies, video),
    )
  }, [rallies, numberOf, video])

  const confirmBounds = () => {
    if (!bounds) return
    updateMatch.mutate(
      {
        match_start_rally_id: bounds.start,
        match_end_rally_id: bounds.end,
        ...factsUpdate(facts),
      },
      {
        onSuccess: (next) => {
          if (next.score_status === "needs_check") onCheck()
        },
      },
    )
  }

  // --- Flipping points --------------------------------------------------------------
  const flip = (rally: ScoreRally) => {
    if (!rally.winner) return
    setWinner.mutate({
      rallyId: rally.rally_id,
      winner: other(rally.winner as Team),
    })
  }
  // A rally the decoder left out: it was a point after all
  const countIt = (rally: ScoreRally) =>
    answer.mutate([
      { kind: "real_rally", rally_id: rally.rally_id, answer: "real" },
    ])
  // "They're fine": what the decoder said, for each (one after another: each
  // re-decodes). A point keeps its winner; a rally that isn't one stays out.
  const [confirming, setConfirming] = useState(false)
  const confirmUnsure = async () => {
    const data = score.data
    if (!data) return
    setConfirming(true)
    try {
      for (const rally of unsurePoints(data)) {
        if (rally.counts && rally.winner)
          await setWinner.mutateAsync({
            rallyId: rally.rally_id,
            winner: rally.winner as Team,
          })
        else
          await answer.mutateAsync([
            {
              kind: "real_rally",
              rally_id: rally.rally_id,
              answer: "not_a_point",
            },
          ])
      }
    } finally {
      setConfirming(false)
    }
  }

  const index = useMemo(() => {
    const data = score.data
    if (!data) return undefined
    // Teams change ends: who's near the camera in each game, and where the ends
    // changed at 11 in game 3 (if the decoder, or the user, says they did)
    const midGame = new Map(
      data.end_changes
        .filter((c) => c.change === "game_3_at_11" && c.switched)
        .map((c) => [c.at_rally_id, c] as const),
    )
    return {
      ...scoreIndex(data),
      gameSides: sidesByGame(data),
      sides: sidesByRally(data),
      midGame,
    }
  }, [score.data])

  // --- What to show -------------------------------------------------------------
  const startNumber = bounds ? numberOf.get(bounds.start) : undefined
  const endNumber = bounds ? numberOf.get(bounds.end) : undefined
  const inMatch = (segment: Segment) =>
    startNumber !== undefined &&
    endNumber !== undefined &&
    segment.number >= startNumber &&
    segment.number <= endNumber
  const outsideTag = (segment: Segment) =>
    startNumber !== undefined && segment.number < startNumber
      ? "Warm-up"
      : "After match"
  const boundsDividers: Pick<RowScoring, "before" | "after"> = {
    before: (segment) =>
      segment.rally.id === bounds?.start ? (
        <ListDivider pink>Match starts</ListDivider>
      ) : null,
    after: (segment) =>
      segment.rally.id === bounds?.end ? (
        <ListDivider pink>Match ends</ListDivider>
      ) : null,
  }

  if (!scoring) {
    const card =
      canAddScore(video) && !dismissed ? (
        <AddScoreCard
          busy={updateMatch.isPending}
          error={
            updateMatch.isError
              ? extractErrorMessage(updateMatch.error)
              : undefined
          }
          onAdd={() => updateMatch.mutate({ track_score: true })}
          onDismiss={() => {
            writeFlag(dismissKey(video.id), true)
            setDismissed(true)
          }}
        />
      ) : null
    return {
      card,
      rows: undefined,
      headline: undefined,
      board: null,
      toggle: null,
    }
  }

  if (!scored) {
    // needs_bounds: the confirm step
    if (!bounds || startNumber === undefined || endNumber === undefined)
      return {
        card: null,
        rows: undefined,
        headline: undefined,
        board: null,
        toggle: null,
      }
    return {
      card: (
        <ConfirmCard
          start={startNumber}
          end={endNumber}
          picking={picking}
          busy={updateMatch.isPending}
          error={
            updateMatch.isError
              ? extractErrorMessage(updateMatch.error)
              : undefined
          }
          onLooksRight={confirmBounds}
          canConfirm={factsProblem(facts) === undefined}
          details={
            <>
              <SwitchEndsField
                value={facts.switchEnds}
                onChange={(switchEnds) => setFacts({ ...facts, switchEnds })}
              />
              <MoreDetails
                value={facts}
                onChange={setFacts}
                names={{
                  nearName: video.near_name ?? "",
                  farName: video.far_name ?? "",
                }}
              />
            </>
          }
          onChange={() => setPicking(true)}
          onDone={() => setPicking(false)}
        />
      ),
      rows: {
        ...boundsDividers,
        dim: (segment) => !inMatch(segment),
        hideFixes: picking,
        extra: (segment) =>
          picking ? (
            <BoundsButtons
              number={segment.number}
              onStart={() =>
                setBounds((b) =>
                  b && numberOf.get(b.end)! >= segment.number
                    ? { ...b, start: segment.rally.id }
                    : { start: segment.rally.id, end: segment.rally.id },
                )
              }
              onEnd={() =>
                setBounds((b) =>
                  b && numberOf.get(b.start)! <= segment.number
                    ? { ...b, end: segment.rally.id }
                    : { start: segment.rally.id, end: segment.rally.id },
                )
              }
            />
          ) : inMatch(segment) ? null : (
            <OutsideTag>{outsideTag(segment)}</OutsideTag>
          ),
      },
      headline: undefined,
      board: null,
      toggle: null,
    }
  }

  // --- Scored ----------------------------------------------------------------------
  /** "Game 2 · Ken & Joe on the near side": the team nearest the camera then. */
  const sidesLabel = (text: string, sides: Sides | undefined) =>
    sides
      ? `${text} · ${teamName(names, nearTeam(sides))} on the near side`
      : text
  const data = score.data
  const names = data ?? video
  const state = data ? scoreAt(data, time) : undefined
  const unsure = data ? unsurePoints(data).length : 0
  return {
    card: data ? (
      <CheckCard
        unsure={unsure}
        questions={data.questions}
        reading={data.evidence === "pending"}
        busy={confirming || setWinner.isPending}
        onFine={() => void confirmUnsure()}
        onAnswer={onCheck}
      />
    ) : null,
    rows: {
      before: (segment) => {
        const first = segment.rally.id === video.match_start_rally_id
        const game = index?.gameStarts.get(segment.rally.id)
        const missed = index?.missedBefore.get(segment.rally.id) ?? []
        if (
          !first &&
          game === undefined &&
          missed.length === 0 &&
          !index?.midGame.has(segment.rally.id)
        )
          return null
        return (
          <>
            {first && <ListDivider pink>Match starts</ListDivider>}
            {missed.map((point) => (
              <MissedPointRow
                key={`${point.before_rally_id}-${point.score.near}-${point.score.far}`}
                point={point}
                names={names}
              />
            ))}
            {game !== undefined && (
              <ListDivider>
                {sidesLabel(`Game ${game}`, index?.gameSides.get(game))}
              </ListDivider>
            )}
            {index?.midGame.has(segment.rally.id) && (
              <ListDivider>
                {sidesLabel(
                  "Ends changed at 11",
                  index.sides.get(segment.rally.id),
                )}
              </ListDivider>
            )}
          </>
        )
      },
      after: (segment) =>
        segment.rally.id === video.match_end_rally_id ? (
          <ListDivider pink>Match ends</ListDivider>
        ) : null,
      dim: (segment) => Boolean(index) && !index?.byRally.has(segment.rally.id),
      extra: (segment) => {
        const rally = index?.byRally.get(segment.rally.id)
        if (!index) return null
        if (!rally)
          return (
            <OutsideTag>
              {numberOf.get(video.match_start_rally_id ?? -1)! > segment.number
                ? "Warm-up"
                : "After match"}
            </OutsideTag>
          )
        return (
          <ScoreChip
            rally={rally}
            names={names}
            number={segment.number}
            disabled={setWinner.isPending || answer.isPending || confirming}
            onFlip={flip}
            onCount={countIt}
          />
        )
      },
    },
    headline: data ? headline(data, state) : undefined,
    board:
      boardOn && data && state ? (
        <Scoreboard names={names} board={board(state)} className="text-xs" />
      ) : null,
    toggle: (
      <button
        type="button"
        aria-pressed={boardOn}
        onClick={() => {
          writeFlag(BOARD_KEY, !boardOn)
          setBoardOn(!boardOn)
        }}
        className="group flex h-11 shrink-0 items-center outline-none"
      >
        <span
          className={cn(
            "flex h-[30px] items-center rounded-full px-3 text-xs font-extrabold group-focus-visible:ring-2 group-focus-visible:ring-ring",
            boardOn
              ? "bg-chapter text-chapter-foreground"
              : "border text-muted-foreground group-hover:text-foreground",
          )}
        >
          Scoreboard
        </span>
      </button>
    ),
  }
}
