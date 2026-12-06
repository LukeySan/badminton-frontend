import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { Check, Repeat, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import type {
  ScoreAnswerIn,
  ScorePublic,
  ScoreQuestion,
  ScoreQuestions,
  VideoPublic,
} from "@/client"
import { useVideoPlayer } from "@/components/Player/useVideoPlayer"
import { VideoStage } from "@/components/Player/VideoStage"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDuration } from "@/lib/format"
import { cn } from "@/lib/utils"
import { extractErrorMessage } from "@/utils"
import { FactsDialog } from "./FactsDialog"
import {
  questionsQueryOptions,
  scoreQueryOptions,
  useAnswerQuestions,
} from "./queries"
import {
  END_CHANGE_TEXT,
  gameAfter,
  nearTeam,
  type Sides,
  sideHint,
  sidesBefore,
  switchedSides,
  type Team,
  teamName,
} from "./score"

/** Rough time per question, for "about 30 seconds left". */
const SECONDS_PER_QUESTION = 10

/** An answer the API takes, or "fix" (the final scores: change them, no answer). */
type Answer = ScoreAnswerIn["answer"] | "fix"
type Choice = { answer: Answer; label: string; sub: string }

/**
 * The question, its help and its two answers, by kind (designs ScoreCheck). Teams are
 * named by their side at the start and change ends, so a side hint says the side
 * they're on in that game ("Far side in game 2"), from the score when it's loaded.
 */
function ask(
  question: ScoreQuestion,
  video: VideoPublic,
  score: ScorePublic | undefined,
) {
  const game = score?.rallies.find((r) => r.rally_id === question.rally_id)
    ?.score.game
  const side = (team: Team) => sideHint(question.team_sides[team], game)
  switch (question.kind) {
    case "real_rally":
      return {
        kind: "Real rally?",
        tag: `Rally ${question.rally_number}`,
        text: "Was this a real point?",
        choices: [
          {
            answer: "real",
            label: "Real point",
            sub: "Counts toward the score",
          },
          {
            answer: "not_a_point",
            label: "Not a point",
            sub: "Warm-up, let or practice",
          },
        ] satisfies Choice[],
      }
    case "missed_point":
      return {
        kind: "Missed a point?",
        tag: `Between rally ${question.rally_number - 1} and ${question.rally_number}`,
        text: "Was there a point we missed here?",
        choices: [
          { answer: "yes", label: "Yes, a point", sub: "We'll count it" },
          { answer: "no", label: "No", sub: "Just a break" },
        ] satisfies Choice[],
      }
    case "last_point":
      // The teams by name, each with the side it stands on NOW (teams change ends)
      return {
        kind: "Last point",
        tag: `Rally ${question.rally_number}`,
        text: "Who won the last point?",
        choices: (["near", "far"] as const).map((team) => ({
          answer: team,
          label: teamName(video, team),
          sub: side(team),
        })) satisfies Choice[],
      }
    case "final_scores":
      // The final scores the user entered don't fit any score: they were ignored.
      // Here they can be removed, or fixed in the match details (FactsDialog,
      // PATCH /videos/{id}); Skip leaves them
      return {
        kind: "Final scores",
        tag: "The whole match",
        text: "The score doesn't add up with the final scores you entered. Check them?",
        choices: [
          {
            answer: "clear",
            label: "Remove them",
            sub: "Score from the serves only",
          },
          { answer: "fix", label: "Fix them", sub: "Change the scores" },
        ] satisfies Choice[],
      }
    case "switched_ends": {
      const change = question.change ?? "after_game_1"
      const after = gameAfter(change)
      // Who'd be nearest the camera after it, either way (from the sides before it)
      const before = score && sidesBefore(score, question.rally_id)
      const nearest = (sides: Sides | undefined, fallback: string) =>
        sides
          ? `${teamName(video, nearTeam(sides))} on the near side ${change === "game_3_at_11" ? "from 11 in game 3" : `in game ${after}`}`
          : fallback
      return {
        kind: "Switched ends?",
        tag:
          change === "game_3_at_11" ? "Game 3 at 11" : `Start of game ${after}`,
        text: `Did the players switch ends ${END_CHANGE_TEXT[change]}?`,
        choices: [
          {
            answer: "yes",
            label: "Yes, they switched",
            sub: nearest(before && switchedSides(before), "They changed sides"),
          },
          {
            answer: "no",
            label: "No, same ends",
            sub: nearest(before, "Same sides as before"),
          },
        ] satisfies Choice[],
      }
    }
  }
}

/**
 * "Quick check before scoring": the few things the serves can't settle, one at a
 * time, with the moment playing in a loop and marked on the match bar, and why we
 * ask. Each answer is sent right away (Back changes it); new questions an answer
 * brings up are added at the end. Skipped ones stay open: the scored view offers them
 * again ("questions left").
 */
export function QuickCheck({ video }: { video: VideoPublic }) {
  const questions = useQuery(questionsQueryOptions(video.id))
  // The questions as they were when the check started (+ new ones): answering one
  // removes it from the API's list, but Back can still go to it
  const [list, setList] = useState<ScoreQuestion[] | null>(null)
  useEffect(() => {
    if (list === null && questions.data) setList(questions.data.data)
  }, [list, questions.data])

  if (questions.isError)
    return (
      <Alert variant="destructive" className="m-4">
        <AlertDescription>
          <p>{extractErrorMessage(questions.error)}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => questions.refetch()}
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    )
  if (list === null)
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="aspect-video w-full rounded-xl" />
      </div>
    )
  return <CheckSteps video={video} list={list} onMore={setList} />
}

function CheckSteps({
  video,
  list,
  onMore,
}: {
  video: VideoPublic
  list: ScoreQuestion[]
  onMore: (list: ScoreQuestion[]) => void
}) {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const answer = useAnswerQuestions(video.id)
  // For the side hints: which game, who's where
  const score = useQuery(scoreQueryOptions(video.id))
  const done = index >= list.length
  const question = list[Math.min(index, list.length - 1)] as
    | ScoreQuestion
    | undefined

  // --- The moment, in a loop --------------------------------------------------------
  const loop = useRef({ start: 0, end: 0 })
  loop.current = question
    ? { start: question.loop_start, end: question.loop_end }
    : { start: 0, end: 0 }
  const videoAspect =
    video.width && video.height ? video.width / video.height : 16 / 9
  const player = useVideoPlayer(video, {
    landscape: videoAspect >= 1,
    playback: () => ({
      next: (t) => {
        const { start, end } = loop.current
        if (end <= start) return undefined
        return t < start - 0.3 || t >= end ? start : undefined
      },
      restart: () => loop.current.start,
    }),
  })
  // A new question: its moment plays (muted, so the browser lets it start by itself)
  const videoElement = player.videoRef.current
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new question or a loaded video
  useEffect(() => {
    if (!question || done || !player.src) return
    const element = player.videoRef.current
    if (element) element.muted = true
    player.seek(question.loop_start)
    player.play()
  }, [question?.id, done, player.src, videoElement])

  // An answer can change the questions still to come (e.g. "they didn't switch
  // ends" moves the teams in the last point's) and bring up new ones: take the API's
  // versions of those, and ask the new ones at the end
  const refresh = (open: ScoreQuestions) => {
    const latest = new Map(open.data.map((q) => [q.id, q]))
    const known = new Set(list.map((q) => q.id))
    const fresh = open.data.filter((q) => !known.has(q.id))
    const updated = list.map((q) => latest.get(q.id) ?? q)
    if (fresh.length > 0 || updated.some((q, i) => q !== list[i]))
      onMore([...updated, ...fresh])
  }

  // "Fix them" (final scores): the match details, then on to the next question
  const [fixing, setFixing] = useState(false)
  const queryClient = useQueryClient()
  const fixed = async () => {
    if (!question) return
    setFixing(false)
    setAnswers((all) => ({ ...all, [question.id]: "fix" }))
    setIndex((i) => i + 1)
    refresh(
      await queryClient.fetchQuery({
        ...questionsQueryOptions(video.id),
        staleTime: 0,
      }),
    )
  }

  const send = (choice: Answer) => {
    if (!question) return
    if (choice === "fix") {
      setFixing(true)
      return
    }
    setAnswers((all) => ({ ...all, [question.id]: choice }))
    setIndex((i) => i + 1)
    answer.mutate(
      [
        {
          kind: question.kind,
          rally_id: question.rally_id,
          answer: choice,
          ...(question.change ? { change: question.change } : {}),
        },
      ],
      { onSuccess: refresh },
    )
  }

  const answered = Object.keys(answers).length
  const left = list.length - index
  const duration = video.duration || 1
  const barWindow = question
    ? {
        left: `${(question.loop_start / duration) * 100}%`,
        width: `max(6px, ${((question.loop_end - question.loop_start) / duration) * 100}%)`,
      }
    : undefined
  const asked = question ? ask(question, video, score.data) : undefined

  return (
    <div className="flex flex-col max-md:portrait:-m-4 max-md:portrait:h-page max-md:portrait:overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-2 py-1.5 pr-3 pl-1 md:mb-4 md:h-auto md:p-0">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 rounded-md md:-ml-3"
        >
          <Link to="/videos/$id" params={{ id: video.id }} aria-label="Close">
            <X className="size-5" strokeWidth={2.2} />
          </Link>
        </Button>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-[15px] font-extrabold md:text-[22px]">
            Quick check before scoring
          </h1>
          <p
            data-testid="check-progress"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {done
              ? "All done"
              : `${index + 1} of ${list.length} · about ${left * SECONDS_PER_QUESTION} seconds left`}
          </p>
        </div>
      </header>
      <div
        role="progressbar"
        aria-label="Questions answered"
        aria-valuemin={0}
        aria-valuemax={list.length}
        aria-valuenow={Math.min(index, list.length)}
        className="mx-4 mb-2.5 h-1 shrink-0 overflow-hidden rounded-[2px] bg-track md:mx-0"
      >
        <div
          className="h-full bg-chapter transition-[width]"
          style={{
            width: `${(Math.min(index, list.length) / Math.max(1, list.length)) * 100}%`,
          }}
        />
      </div>

      {!done && asked && question ? (
        <>
          <div className="max-md:dark:px-0">
            <VideoStage
              player={player}
              title={video.filename}
              aspect={videoAspect}
              maxInlineHeight="34dvh"
              className="max-md:rounded-none md:rounded-xl"
              inlineOverlays={
                <>
                  <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-[8px] bg-highlight px-2 py-[3px] text-xs font-extrabold text-highlight-foreground">
                    {asked.tag}
                  </span>
                  <span className="pointer-events-none absolute top-2.5 right-2.5 flex h-[26px] items-center gap-1 rounded-full bg-court-ink/80 px-2.5 text-[11px] font-extrabold text-court-foreground">
                    <Repeat className="size-3" strokeWidth={2.6} />
                    Looping{" "}
                    {formatDuration(question.loop_end - question.loop_start)}
                  </span>
                </>
              }
              fullscreenBottom={null}
            />
          </div>
          {/* Where it is in the match */}
          <div className="shrink-0 px-4 pt-2 md:px-0">
            <div
              data-testid="match-bar"
              className="relative h-2.5 rounded-[5px] bg-track"
            >
              <div
                data-testid="match-bar-window"
                className="absolute -inset-y-[3px] rounded-[4px] bg-highlight"
                style={barWindow}
              />
            </div>
          </div>
          <section
            aria-label="Question"
            className="flex min-h-0 flex-1 flex-col justify-end gap-3 px-4 pt-4 pb-[calc(1.75rem+env(safe-area-inset-bottom))] md:px-0"
          >
            <span className="text-xs font-extrabold tracking-[0.04em] text-muted-foreground uppercase">
              {asked.kind}
            </span>
            <h2 className="text-[22px] leading-[1.2] font-extrabold">
              {asked.text}
            </h2>
            <p className="text-[13px] leading-[1.4] text-muted-foreground">
              {question.reason}
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              {asked.choices.map((choice, k) => (
                <button
                  key={choice.answer}
                  type="button"
                  onClick={() => send(choice.answer)}
                  aria-pressed={answers[question.id] === choice.answer}
                  className={cn(
                    "flex min-h-[68px] flex-col items-center justify-center gap-0.5 rounded-[16px] p-2 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    k === 0
                      ? "bg-foreground text-background"
                      : "border-[1.5px] bg-card text-foreground",
                    answers[question.id] === choice.answer &&
                      "ring-[3px] ring-highlight",
                  )}
                >
                  <span className="text-base font-extrabold">
                    {choice.label}
                  </span>
                  <span className="text-xs font-semibold opacity-80">
                    {choice.sub}
                  </span>
                </button>
              ))}
            </div>
            {answer.isError && (
              <p className="text-xs text-highlight-text">
                Couldn't save an answer: {extractErrorMessage(answer.error)}
              </p>
            )}
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                disabled={index === 0}
                className="h-11 px-2 text-[13px] font-bold text-muted-foreground"
              >
                Back
              </Button>
              <Button
                variant="ghost"
                onClick={() => setIndex((i) => i + 1)}
                className="h-11 px-2 text-[13px] font-bold text-muted-foreground"
              >
                Not sure, skip
              </Button>
            </div>
          </section>
        </>
      ) : (
        <section
          aria-label="Done"
          className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-chapter text-chapter-foreground">
            <Check className="size-7" strokeWidth={3} />
          </span>
          <h2 className="text-xl font-extrabold">
            {list.length === 0 ? "Nothing to check" : "Rallies checked"}
          </h2>
          <p className="max-w-sm text-[13px] leading-[1.4] text-muted-foreground">
            {list.length === 0
              ? "The serves settled every point."
              : `You answered ${answered} of ${list.length}. We'll work out the score from the serves now, and mark any point we're still unsure about.`}
          </p>
          <Button
            asChild
            size="lg"
            disabled={answer.isPending}
            className="mt-2 h-12 rounded-[14px] bg-chapter px-[22px] text-[15px] font-extrabold text-chapter-foreground hover:bg-chapter/90"
          >
            <Link to="/videos/$id" params={{ id: video.id }}>
              See the score
            </Link>
          </Button>
        </section>
      )}
      <FactsDialog
        video={video}
        open={fixing}
        onOpenChange={setFixing}
        onSaved={() => void fixed()}
      />
    </div>
  )
}
