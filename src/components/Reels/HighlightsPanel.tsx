import {
  Check,
  ChevronRight,
  EllipsisVertical,
  Merge,
  MoveHorizontal,
  SquareSplitHorizontal,
  Trash2,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"

import type { RallyPublic } from "@/client"
import { isMaybe, type Segment } from "@/components/Player/rallies"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CourtThumbnail } from "@/components/Videos/CourtThumbnail"
import { formatDuration, formatPlayhead } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FrameThumb, type Thumbnails } from "./thumbnails"

type Filter = "all" | "maybe" | "picked" | "longest"

/**
 * A rally fix from the ⋮ menu, or a maybe row's Keep (confirm) / Delete (the editor
 * opens a dialog or calls the backend).
 */
export type FixKind = "edit" | "split" | "merge" | "delete" | "confirm"

/**
 * What the score adds to the list (components/Score): content above and below a row
 * (match start / end, games, missed points; only when every rally is listed in
 * order), a control on the row (the score chip, "Warm-up", Start / End), dimmed rows
 * outside the match, and no fix menu while the match's bounds are being changed.
 */
export type RowScoring = {
  before?: (segment: Segment) => ReactNode
  after?: (segment: Segment) => ReactNode
  extra?: (segment: Segment) => ReactNode
  dim?: (segment: Segment) => boolean
  hideFixes?: boolean
}

/**
 * Highlights mode (the player's rally list): every rally of the match with a check to
 * put it in the reel or take it out. Tap a row to watch it; ⋮ fixes the rally itself
 * (everywhere, not just the reel). "Maybe" rallies (the detector was unsure) get a tag
 * and Keep / Delete right on the row, and a filter to go through them in a row. The
 * bar at the bottom sums up the reel and leads to the timeline.
 */
export function HighlightsPanel({
  segments,
  isPicked,
  keptOf,
  currentNumber,
  pickedCount,
  reelSeconds,
  thumbs,
  fixBusy,
  onToggle,
  onJump,
  onFix,
  onAddMissed,
  onEditReel,
  pickHint,
  onDismissHint,
  notice,
  scoreCard,
  scoring,
}: {
  /** Every rally, numbered in match order (as in the player). */
  segments: Segment[]
  isPicked: (rally: RallyPublic) => boolean
  /** Seconds kept in this reel, when the rally was cut here (undefined: not cut). */
  keptOf: (rally: RallyPublic) => number | undefined
  currentNumber: number | undefined
  pickedCount: number
  reelSeconds: number
  thumbs: Thumbnails | undefined
  /** A rally fix is running: no other one until it's done. */
  fixBusy: boolean
  onToggle: (rally: RallyPublic, pick: boolean) => void
  onJump: (segment: Segment) => void
  onFix: (kind: FixKind, segment: Segment) => void
  onAddMissed: () => void
  onEditReel: () => void
  /** "Pick from the list" (Edit's empty state): explain the circles and Picked. */
  pickHint: boolean
  onDismissHint: () => void
  /** Above the list (e.g. the court-out-of-frame warning). */
  notice?: ReactNode
  /** The score's next step (add it, confirm the match, points to check). */
  scoreCard?: ReactNode
  scoring?: RowScoring
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const longest = useMemo(
    () =>
      segments.reduce<Segment | undefined>(
        (best, s) =>
          !best || s.rally.duration > best.rally.duration ? s : best,
        undefined,
      ),
    [segments],
  )
  const maybeCount = useMemo(
    () => segments.filter((s) => isMaybe(s.rally)).length,
    [segments],
  )
  const rows = useMemo(() => {
    if (filter === "maybe") return segments.filter((s) => isMaybe(s.rally))
    if (filter === "picked") return segments.filter((s) => isPicked(s.rally))
    if (filter === "longest")
      return [...segments].sort((a, b) => b.rally.duration - a.rally.duration)
    return segments
  }, [filter, segments, isPicked])

  // Keep the playing rally in view (scrolls the list, never the page).
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const list = listRef.current
    if (!list || currentNumber === undefined) return
    const row = list.querySelector<HTMLElement>(
      `[data-number="${currentNumber}"]`,
    )
    if (!row || list.scrollHeight <= list.clientHeight) return
    const above = row.offsetTop < list.scrollTop
    const below =
      row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight
    if (above || below)
      list.scrollTo({
        top: row.offsetTop - list.clientHeight / 3,
        behavior: "smooth",
      })
  }, [currentNumber])

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: `All ${segments.length}` },
    // Only while there are maybes (or you're looking at them: "Maybe 0" when done)
    ...(maybeCount > 0 || filter === "maybe"
      ? [{ value: "maybe" as const, label: `Maybe ${maybeCount}` }]
      : []),
    { value: "picked", label: `Picked ${pickedCount}` },
    { value: "longest", label: "Longest" },
  ]
  const emptyText =
    filter === "maybe"
      ? "All checked: no maybe rallies left."
      : filter === "picked"
        ? "No rallies picked yet. Tap the circle next to a rally to add it."
        : "No rallies in this match yet. Add one with + Missed rally."
  const last = segments[segments.length - 1]
  // Dividers and missed points only make sense with every rally, in match order
  const inOrder = filter === "all"

  return (
    <section aria-label="Highlights" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 px-4 pb-2 md:px-0">
        {/* Scrolls sideways when the chips don't fit (a phone with maybes). Its
            edges fade over 12 px of padding, so a chip cut off at either end shows
            there's more; the vertical padding keeps the 44 px touch areas inside. */}
        <div className="-my-[7px] -ml-3 flex min-w-0 flex-1 overflow-x-auto px-3 py-[7px] [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ToggleGroup
            type="single"
            spacing={1}
            value={filter}
            onValueChange={(next) => next && setFilter(next as Filter)}
            aria-label="Show rallies"
            className="justify-start"
          >
            {filters.map((option) => (
              <ToggleGroupItem
                key={option.value}
                value={option.value}
                className={cn(
                  // 44 px tall touch target around the 30 px pill
                  "relative h-[30px] rounded-full px-3 text-xs after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
                  // The hint points here: what you pick shows under Picked
                  pickHint &&
                    option.value === "picked" &&
                    "ring-2 ring-highlight ring-offset-2 ring-offset-background",
                  "data-[state=off]:border data-[state=off]:bg-transparent data-[state=off]:font-semibold data-[state=off]:text-muted-foreground data-[state=off]:hover:text-foreground",
                  "data-[state=on]:bg-foreground data-[state=on]:font-extrabold data-[state=on]:text-background data-[state=on]:hover:bg-foreground data-[state=on]:hover:text-background",
                )}
              >
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <button
          type="button"
          onClick={onAddMissed}
          disabled={fixBusy}
          aria-label="Add a missed rally here"
          className="relative h-[30px] shrink-0 whitespace-nowrap rounded-full border border-dashed border-muted-foreground px-2.5 text-xs font-bold outline-none after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-[''] hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          + Missed rally
        </button>
      </div>

      {pickHint && (
        <div
          role="note"
          data-testid="pick-hint"
          className="mx-4 mb-2 flex items-start gap-2 rounded-[14px] bg-card py-2.5 pr-1 pl-3 text-[13px] leading-[1.35] md:mx-0"
        >
          <p className="min-w-0 flex-1">
            Tap the circle next to a rally to put it in your reel.{" "}
            <span className="font-extrabold text-highlight-text">Picked</span>{" "}
            shows the ones you chose.
          </p>
          <Button
            variant="ghost"
            size="icon"
            className="-my-1.5 size-9 shrink-0"
            aria-label="Hide the hint"
            onClick={onDismissHint}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
      {notice}

      {rows.length === 0 ? (
        <div className="flex-1">
          {scoreCard}
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">
            {emptyText}
          </p>
        </div>
      ) : (
        <ul
          ref={listRef}
          aria-label="Rallies"
          className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2 md:px-0"
        >
          {/* The score's step scrolls with the list: on a phone it would leave
              room for one row */}
          {scoreCard && (
            <li className="-mx-2 shrink-0 pt-0.5 md:mx-0">{scoreCard}</li>
          )}
          {rows.map((segment) => (
            <li key={segment.rally.id} data-number={segment.number}>
              {inOrder && scoring?.before?.(segment)}
              <RallyRow
                segment={segment}
                extra={scoring?.extra?.(segment)}
                dim={scoring?.dim?.(segment) ?? false}
                hideFixes={scoring?.hideFixes ?? false}
                picked={isPicked(segment.rally)}
                kept={keptOf(segment.rally)}
                current={segment.number === currentNumber}
                longest={segment === longest}
                isLast={segment === last}
                thumbs={thumbs}
                fixBusy={fixBusy}
                onToggle={onToggle}
                onJump={onJump}
                onFix={onFix}
              />
              {inOrder && scoring?.after?.(segment)}
            </li>
          ))}
        </ul>
      )}

      {/* Sticky on desktop (the page scrolls there); phones: the end of the screen */}
      <div
        data-testid="highlights-bar"
        className="sticky bottom-0 flex shrink-0 items-center gap-3 border-t border-track bg-background px-4 pt-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] md:px-0"
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-extrabold">{pickedCount} picked</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatDuration(reelSeconds)} reel
          </span>
        </div>
        <Button
          size="lg"
          onClick={onEditReel}
          className="gap-1.5 bg-foreground px-[18px] font-extrabold text-background hover:bg-foreground/90"
        >
          Edit reel
          <ChevronRight className="size-4" strokeWidth={2.6} />
        </Button>
      </div>
    </section>
  )
}

function RallyRow({
  segment,
  extra,
  dim,
  hideFixes,
  picked,
  kept,
  current,
  longest,
  isLast,
  thumbs,
  fixBusy,
  onToggle,
  onJump,
  onFix,
}: {
  segment: Segment
  /** The score's control on the row (chip, tag, Start / End): replaces the tags. */
  extra: ReactNode
  /** Outside the match: faded (its control stays as it is). */
  dim: boolean
  hideFixes: boolean
  picked: boolean
  kept: number | undefined
  current: boolean
  longest: boolean
  isLast: boolean
  thumbs: Thumbnails | undefined
  fixBusy: boolean
  onToggle: (rally: RallyPublic, pick: boolean) => void
  onJump: (segment: Segment) => void
  onFix: (kind: FixKind, segment: Segment) => void
}) {
  const { rally, number } = segment
  const maybe = isMaybe(rally)
  return (
    <div
      aria-current={current ? "true" : undefined}
      data-maybe={maybe || undefined}
      className={cn(
        "flex flex-wrap items-center rounded-[14px]",
        // Current: pink outline AND a surface (pink is never the only difference)
        current && "bg-card ring-2 ring-highlight ring-inset",
        dim && "[&>*:not([data-score-extra])]:opacity-50",
      )}
    >
      {/* A real checkbox (keyboard, screen readers), drawn as the round check */}
      <label className="group flex h-[52px] w-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px]">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={picked}
          onChange={() => onToggle(rally, !picked)}
          aria-label={`Rally ${number} in the reel`}
        />
        {picked ? (
          <span className="flex size-6 items-center justify-center rounded-full bg-chapter text-chapter-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
            <Check className="size-3.5" strokeWidth={3.2} />
          </span>
        ) : (
          <span className="size-[22px] rounded-full border-2 border-muted-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
        )}
      </label>
      <button
        type="button"
        onClick={() => onJump(segment)}
        aria-label={`Play rally ${number}${maybe ? " (maybe)" : ""}, at ${formatDuration(rally.start)}, ${formatDuration(rally.duration)} long`}
        className="flex h-14 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] pr-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CourtThumbnail
          duration={rally.duration}
          size="sm"
          frame={
            thumbs && (
              <FrameThumb
                thumbs={thumbs}
                // A moment into the rally: the serve, not the walk back
                t={Math.min(rally.end, rally.start + 1)}
                width={72}
                height={40}
              />
            )
          }
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-bold">Rally {number}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            at {formatDuration(rally.start)}
            {kept !== undefined && (
              <>
                {" · "}
                <span data-testid="kept" className="text-success-text">
                  {formatPlayhead(kept)} kept
                </span>
              </>
            )}
          </span>
        </span>
        {maybe && <MaybeTag />}
        {extra ? null : current ? (
          <Tag className="bg-highlight/16 text-highlight-text-strong">
            Playing
          </Tag>
        ) : (
          longest &&
          !maybe && (
            <Tag className="bg-success-soft text-success-text">Longest</Tag>
          )
        )}
      </button>
      {extra && (
        <span data-score-extra="" className="flex shrink-0">
          {extra}
        </span>
      )}
      {!hideFixes && (
        <FixMenu
          segment={segment}
          isLast={isLast}
          fixBusy={fixBusy}
          onFix={onFix}
        />
      )}
      {maybe && (
        // The question and its two answers, under the rally (they'd squeeze its name
        // on a phone). Both are rally fixes: undo puts the maybe back.
        <div className="-mt-1.5 flex w-full items-center gap-1.5 pr-2 pl-11">
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            Is this a rally?
          </span>
          <AnswerButton
            label={`Keep rally ${number}`}
            icon={<Check strokeWidth={3} />}
            disabled={fixBusy}
            onClick={() => onFix("confirm", segment)}
            className="bg-success-soft text-success-text"
          >
            Keep
          </AnswerButton>
          <AnswerButton
            label={`Delete rally ${number}`}
            icon={<Trash2 />}
            disabled={fixBusy}
            onClick={() => onFix("delete", segment)}
            className="bg-highlight/16 text-highlight-text-strong"
          >
            Delete
          </AnswerButton>
        </div>
      )}
    </div>
  )
}

/** ⋮ on a row: fix the rally itself (its chapter, everywhere). */
function FixMenu({
  segment,
  isLast,
  fixBusy,
  onFix,
}: {
  segment: Segment
  isLast: boolean
  fixBusy: boolean
  onFix: (kind: FixKind, segment: Segment) => void
}) {
  const { number } = segment
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Fix rally ${number}`}
          disabled={fixBusy}
          className="flex h-[52px] w-10 shrink-0 items-center justify-center rounded-[14px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          <EllipsisVertical className="size-[18px]" strokeWidth={2.2} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(18rem,calc(100vw-2rem))] rounded-[14px] border-0 bg-card p-1.5 shadow-lg"
      >
        <FixItem
          icon={<MoveHorizontal />}
          onSelect={() => onFix("edit", segment)}
        >
          Fix start and end
        </FixItem>
        <FixItem
          icon={<SquareSplitHorizontal />}
          onSelect={() => onFix("split", segment)}
        >
          Split into two rallies
        </FixItem>
        <FixItem
          icon={<Merge />}
          disabled={isLast}
          onSelect={() => onFix("merge", segment)}
        >
          Merge with next rally
        </FixItem>
        <FixItem
          icon={<Trash2 />}
          variant="destructive"
          onSelect={() => onFix("delete", segment)}
        >
          Not a rally, delete it
        </FixItem>
        <p className="mx-3 mt-1 mb-1.5 text-[11px] leading-[1.35] text-muted-foreground">
          Fixes change this rally's chapter and the rally list. Your reel's
          clips stay as they are: change them in Edit mode.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** "Maybe": the detector wasn't sure. Dashed, like its chapter (not color-only). */
export function MaybeTag() {
  return (
    <Tag className="border border-dashed border-muted-foreground text-subtle-foreground">
      Maybe
    </Tag>
  )
}

/** Keep / Delete on a maybe row: a 30 px pill in a 44 px tall target. */
function AnswerButton({
  label,
  icon,
  disabled,
  onClick,
  className,
  children,
}: {
  label: string
  icon: ReactNode
  disabled: boolean
  onClick: () => void
  className: string
  children: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="group flex h-11 shrink-0 items-center outline-none disabled:opacity-40"
    >
      <span
        className={cn(
          "flex h-[30px] items-center gap-1 rounded-full px-3 text-xs font-extrabold group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-ring [&_svg]:size-3.5",
          className,
        )}
      >
        {icon}
        {children}
      </span>
    </button>
  )
}

function FixItem({
  icon,
  children,
  variant,
  disabled,
  onSelect,
}: {
  icon: ReactNode
  children: string
  variant?: "destructive"
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem
      variant={variant}
      disabled={disabled}
      onSelect={onSelect}
      className="h-11 gap-2.5 rounded-[10px] px-3 text-[13px] font-bold [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
      {children}
    </DropdownMenuItem>
  )
}

function Tag({ className, children }: { className: string; children: string }) {
  return (
    <span
      className={cn(
        "flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-extrabold",
        className,
      )}
    >
      {children}
    </span>
  )
}
