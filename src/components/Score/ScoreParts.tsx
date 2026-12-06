import { LoaderCircle, X } from "lucide-react"
import type { ReactNode } from "react"

import type { ScoreMissedPoint, ScoreRally } from "@/client"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { other, pointsText, type Team, teamName } from "./score"

type Names = { near_name?: string | null; far_name?: string | null }

// The scoring flow's pieces in Highlights (designs docs/design/Score*.dc.html): the
// cards above the rally list, and what a rally row shows for the score.

/** The colored dot for who won a point (the chip's label says who, too). */
export function TeamDot({
  team,
  className,
}: {
  team: Team
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-team={team}
      className={cn(
        "size-2 shrink-0 rounded-full",
        team === "near" ? "bg-team-near" : "bg-team-far",
        className,
      )}
    />
  )
}

/**
 * A rally's score chip: who won it (dot) and the game's score after it. Tap to give
 * the point to the other team. A rally that isn't a point shows "No point": tap to
 * count it. Unsure ones (not decided by the user) are dashed pink with "Check".
 */
export function ScoreChip({
  rally,
  names,
  number,
  disabled,
  onFlip,
  onCount,
}: {
  rally: ScoreRally
  names: Names
  number: number
  disabled: boolean
  onFlip: (rally: ScoreRally) => void
  /** Count a rally that isn't a point (the decoder then says who won it). */
  onCount: (rally: ScoreRally) => void
}) {
  const unsure = rally.unsure && rally.decided_by === "decoder"
  const winner = rally.counts ? (rally.winner as Team | null) : null
  const label = winner
    ? `Rally ${number}: point to ${teamName(names, winner)}, ${rally.score.near} to ${rally.score.far}${unsure ? ", not sure" : ""}. Tap to give it to ${teamName(names, other(winner))}`
    : `Rally ${number}: not a point${unsure ? ", not sure" : ""}. Tap to count it as a point`
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => (winner ? onFlip(rally) : onCount(rally))}
      data-testid="score-chip"
      data-unsure={unsure || undefined}
      aria-label={label}
      className="group flex h-11 shrink-0 items-center outline-none disabled:opacity-60"
    >
      <span
        className={cn(
          "flex h-[30px] items-center gap-1.5 rounded-full px-2.5 text-[13px] font-extrabold tabular-nums group-focus-visible:ring-2 group-focus-visible:ring-ring",
          unsure
            ? "border-[1.5px] border-highlight border-dashed bg-highlight/8"
            : "border bg-card group-hover:bg-secondary",
          !winner && "font-bold text-muted-foreground",
        )}
      >
        {winner && <TeamDot team={winner} />}
        {winner ? pointsText(rally.score) : "No point"}
        {unsure && <span className="text-highlight-text">Check</span>}
      </span>
    </button>
  )
}

/** A point the detector missed (no chapter), between two rallies. */
export function MissedPointRow({
  point,
  names,
}: {
  point: ScoreMissedPoint
  names: Names
}) {
  const winner = point.winner as Team | null
  return (
    <div
      data-testid="missed-point"
      className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground"
    >
      <span className="min-w-0 flex-1 truncate">
        A point with no rally here
        {winner ? `, won by ${teamName(names, winner)}` : ""}
      </span>
      <span className="flex h-6 items-center gap-1.5 rounded-full border border-dashed px-2 font-extrabold text-foreground tabular-nums">
        {winner && <TeamDot team={winner} />}
        {pointsText(point.score)}
      </span>
    </div>
  )
}

/** "MATCH STARTS" (pink) / "GAME 2" between rows. */
export function ListDivider({
  children,
  pink,
}: {
  children: string
  pink?: boolean
}) {
  return (
    <div
      data-testid="list-divider"
      className={cn(
        "flex items-center gap-2 px-2 py-1.5 text-[11px] font-extrabold tracking-[0.04em] uppercase",
        pink ? "text-highlight-text" : "text-muted-foreground",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("h-px flex-1", pink ? "bg-highlight/50" : "bg-border")}
      />
      <span>{children}</span>
      <span
        aria-hidden="true"
        className={cn("h-px flex-1", pink ? "bg-highlight/50" : "bg-border")}
      />
    </div>
  )
}

/** "Warm-up" / "After match" on a rally outside the match. */
export function OutsideTag({ children }: { children: string }) {
  return (
    <span className="flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full border border-muted-foreground/60 px-2 text-[11px] font-bold text-muted-foreground">
      {children}
    </span>
  )
}

/** Change mode: make this rally the match's first or last. */
export function BoundsButtons({
  number,
  onStart,
  onEnd,
}: {
  number: number
  onStart: () => void
  onEnd: () => void
}) {
  const button = (label: string, aria: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={aria}
      className="group flex h-11 shrink-0 items-center outline-none"
    >
      <span className="flex h-[30px] items-center rounded-[8px] border border-chapter px-2 text-[11px] font-extrabold text-success-text group-hover:bg-success-soft group-focus-visible:ring-2 group-focus-visible:ring-ring">
        {label}
      </span>
    </button>
  )
  return (
    <span className="flex shrink-0 gap-1 pr-1.5">
      {button("Start", `The match starts at rally ${number}`, onStart)}
      {button("End", `The match ends at rally ${number}`, onEnd)}
    </span>
  )
}

/** A card above the rally list: the score's next step. Green ring like the prototype. */
function StepCard({
  testId,
  title,
  help,
  children,
}: {
  testId: string
  title: string
  help: ReactNode
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className="mx-4 mb-2.5 flex flex-col gap-2 rounded-[16px] bg-card px-3.5 py-3 ring-[1.5px] ring-chapter ring-inset md:mx-0"
    >
      <p className="text-sm leading-[1.35] font-extrabold">{title}</p>
      <div className="text-xs leading-[1.35] text-muted-foreground">{help}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

/** After analysis: which rallies are the match (warm-up before, practice after). */
export function ConfirmCard({
  start,
  end,
  picking,
  busy,
  error,
  details,
  canConfirm = true,
  onLooksRight,
  onChange,
  onDone,
}: {
  /** The proposed first and last rally's numbers. */
  start: number
  end: number
  picking: boolean
  busy: boolean
  error?: string
  /** The match facts (switch ends, more details), under the help. */
  details?: ReactNode
  /** False while the details have a problem (said under them). */
  canConfirm?: boolean
  onLooksRight: () => void
  onChange: () => void
  onDone: () => void
}) {
  return (
    <StepCard
      testId="confirm-match"
      title={
        picking
          ? "Tap Start on the first real rally and End on the last."
          : `The match starts at rally ${start} and ends at rally ${end}. Right?`
      }
      help={
        <>
          Rallies before the start (warm-up) and after the end don't count
          toward the score.
          {error && <p className="mt-1 text-highlight-text">{error}</p>}
          {details && !picking && (
            <div className="mt-3 flex flex-col gap-3 border-t pt-3 text-foreground">
              {details}
            </div>
          )}
        </>
      }
    >
      {picking ? (
        <Button
          size="sm"
          onClick={onDone}
          className="h-[38px] px-4 font-extrabold"
        >
          Done
        </Button>
      ) : (
        <>
          <Button
            size="sm"
            onClick={onLooksRight}
            disabled={busy || !canConfirm}
            className="h-[38px] bg-chapter px-4 font-extrabold text-chapter-foreground hover:bg-chapter/90"
          >
            {busy && <LoaderCircle className="animate-spin" />}
            Looks right
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onChange}
            disabled={busy}
            className="h-[38px] px-3.5 font-bold"
          >
            Change
          </Button>
        </>
      )}
    </StepCard>
  )
}

/** Scored: points to check, questions left, or serves still being read. */
export function CheckCard({
  unsure,
  questions,
  reading,
  busy,
  onFine,
  onAnswer,
}: {
  unsure: number
  questions: number
  /** Serves are still being read for some rallies: the score fills in by itself. */
  reading: boolean
  busy: boolean
  onFine: () => void
  onAnswer: () => void
}) {
  if (questions > 0) {
    return (
      <StepCard
        testId="score-questions"
        title={`${questions} ${questions === 1 ? "question" : "questions"} left`}
        help="A few rallies the serves can't settle. Answer them for a better score."
      >
        <Button
          size="sm"
          onClick={onAnswer}
          className="h-[38px] bg-chapter px-4 font-extrabold text-chapter-foreground hover:bg-chapter/90"
        >
          Answer them
        </Button>
      </StepCard>
    )
  }
  if (unsure > 0) {
    return (
      <StepCard
        testId="score-check"
        title={`${unsure} ${unsure === 1 ? "point" : "points"} to check`}
        help="We weren't sure who won these. Tap a score to give the point to the other side; the rest updates."
      >
        <Button
          size="sm"
          onClick={onFine}
          disabled={busy}
          className="h-[38px] bg-chapter px-4 font-extrabold text-chapter-foreground hover:bg-chapter/90"
        >
          {busy && <LoaderCircle className="animate-spin" />}
          {unsure === 1 ? "It's fine" : "They're fine"}
        </Button>
      </StepCard>
    )
  }
  if (reading) {
    return (
      <p
        data-testid="score-reading"
        className="mx-4 mb-2 flex items-center gap-2 text-xs text-muted-foreground md:mx-0"
      >
        <LoaderCircle className="size-3.5 animate-spin" />
        Reading the serves… the score updates by itself.
      </p>
    )
  }
  return null
}

/** Doubles without scoring: offer it (leads to the same confirm step). */
export function AddScoreCard({
  busy,
  error,
  onAdd,
  onDismiss,
}: {
  busy: boolean
  error?: string
  onAdd: () => void
  onDismiss: () => void
}) {
  return (
    <section
      aria-label="Add the score?"
      data-testid="add-score"
      className="mx-4 mb-2.5 flex items-start gap-2.5 rounded-[16px] bg-court py-3 pr-1.5 pl-3.5 text-court-foreground md:mx-0"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[15px] font-extrabold">Add the score?</p>
        <p className="text-xs leading-[1.35] text-court-muted">
          We can work out who won each point from the rallies. It takes a few
          seconds, and you can fix any point.
        </p>
        {error && <p className="text-xs text-highlight-text">{error}</p>}
        <Button
          size="sm"
          onClick={onAdd}
          disabled={busy}
          className="mt-1.5 h-9 self-start rounded-[10px] bg-court-foreground px-3.5 font-extrabold text-court-ink hover:bg-court-foreground/90"
        >
          {busy && <LoaderCircle className="animate-spin" />}
          Add score
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Not now"
        onClick={onDismiss}
        className="size-11 shrink-0 text-court-muted hover:bg-court-foreground/10 hover:text-court-foreground"
      >
        <X className="size-4" strokeWidth={2.4} />
      </Button>
    </section>
  )
}
