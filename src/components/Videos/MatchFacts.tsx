import { ChevronDown } from "lucide-react"
import { useId, useState } from "react"

import type { GameFinalScore, VideoPublic, VideoUpdate } from "@/client"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// What the user knows about the match, which the score's decoder takes as
// constraints (backend app/scoring: "match facts"): whether they switch ends between
// games, how many games the video has, and each game's final score. All optional;
// "Not sure" leaves it to the serves. Used on the upload screen and the confirm step.

export type SwitchEnds = "yes" | "no" | "unsure"
export type FirstServer = "near" | "far" | "unknown"
/** A game's final score as typed (strings: the fields can be empty or half done). */
export type FinalDraft = { near: string; far: string; unfinished: boolean }

export type MatchFactsValue = {
  switchEnds: SwitchEnds
  /** null: not sure. */
  gamesPlayed: 1 | 2 | 3 | null
  /** Games 1, 2, 3. */
  finals: FinalDraft[]
  firstServer: FirstServer
}

const EMPTY_FINAL: FinalDraft = { near: "", far: "", unfinished: false }
export const DEFAULT_FACTS: MatchFactsValue = {
  switchEnds: "unsure",
  gamesPlayed: null,
  finals: [EMPTY_FINAL, EMPTY_FINAL, EMPTY_FINAL],
  firstServer: "unknown",
}

/** The video's saved facts, as the fields show them. */
export function factsFromVideo(video: VideoPublic): MatchFactsValue {
  const finals = [0, 1, 2].map((i): FinalDraft => {
    const saved = video.final_scores?.[i]
    if (!saved) return EMPTY_FINAL
    if (saved.finished === false) return { ...EMPTY_FINAL, unfinished: true }
    return {
      near: String(saved.near ?? ""),
      far: String(saved.far ?? ""),
      unfinished: false,
    }
  })
  return {
    switchEnds: video.players_switch_ends ?? "unsure",
    gamesPlayed:
      video.games_played === 1 ||
      video.games_played === 2 ||
      video.games_played === 3
        ? video.games_played
        : null,
    finals,
    firstServer: video.first_server ?? "unknown",
  }
}

/**
 * A score a game can end on (the backend's is_final_score, repeated here only to say
 * so while typing; the backend checks it again): 21 with a 2-point lead, beyond 21
 * exactly 2 ahead, or 30-29.
 */
export function isFinalScore(a: number, b: number) {
  const winner = Math.max(a, b)
  const loser = Math.min(a, b)
  return (
    (winner === 21 && loser <= 19) ||
    (winner >= 22 && winner <= 30 && loser === winner - 2) ||
    (winner === 30 && loser === 29)
  )
}

/** How many game rows to show: the games count, or all three when not sure. */
const rowsShown = (value: MatchFactsValue) => value.gamesPlayed ?? 3

type FinalCheck = "empty" | "ok" | "unfinished" | "half" | "invalid"
function checkFinal(final: FinalDraft): FinalCheck {
  if (final.unfinished) return "unfinished"
  if (final.near === "" && final.far === "") return "empty"
  if (final.near === "" || final.far === "") return "half"
  return isFinalScore(Number(final.near), Number(final.far)) ? "ok" : "invalid"
}

/** Problems that keep the facts from being saved (shown under the fields). */
export function factsProblem(value: MatchFactsValue): string | undefined {
  const rows = value.finals.slice(0, rowsShown(value))
  for (const [i, final] of rows.entries()) {
    const check = checkFinal(final)
    if (check === "half") return `Game ${i + 1}: give both teams' points`
    if (check === "invalid")
      return `Game ${i + 1}: ${final.near}-${final.far} isn't a final score (21 with a 2-point lead, 2 ahead from 22, or 30-29)`
  }
  return undefined
}

/**
 * The facts as the API takes them (PATCH /videos/{id}). Final scores: games not
 * remembered are null, trailing ones left out; none: null. Only the last shown game
 * can be one that didn't finish.
 */
export function factsUpdate(
  value: MatchFactsValue,
): Pick<
  VideoUpdate,
  "players_switch_ends" | "games_played" | "final_scores" | "first_server"
> {
  const rows = value.finals.slice(0, rowsShown(value))
  const scores: (GameFinalScore | null)[] = rows.map((final) => {
    const check = checkFinal(final)
    if (check === "unfinished") return { finished: false }
    if (check === "ok")
      return {
        finished: true,
        near: Number(final.near),
        far: Number(final.far),
      }
    return null
  })
  while (scores.length > 0 && scores[scores.length - 1] === null) scores.pop()
  return {
    players_switch_ends: value.switchEnds,
    games_played: value.gamesPlayed,
    final_scores: scores.length > 0 ? scores : null,
    first_server: value.firstServer,
  }
}

/** Anything besides the defaults (worth a PATCH after an upload). */
export const hasFacts = (value: MatchFactsValue) => {
  const update = factsUpdate(value)
  return (
    update.players_switch_ends !== "unsure" ||
    update.games_played !== null ||
    update.final_scores !== null
  )
}

type Names = { nearName: string; farName: string }

/** "Do you switch ends between games?" Yes / No / Not sure. */
export function SwitchEndsField({
  value,
  onChange,
}: {
  value: SwitchEnds
  onChange: (value: SwitchEnds) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-xs font-bold text-muted-foreground">
        Do you switch ends between games?
      </span>
      <Segmented
        labelledBy={id}
        options={[
          ["yes", "Yes"],
          ["no", "No"],
          ["unsure", "Not sure"],
        ]}
        value={value}
        onChange={onChange}
      />
      <span className="text-xs leading-[1.35] text-muted-foreground">
        And at 11 in game 3. Not sure: we work it out from the serves.
      </span>
    </div>
  )
}

/**
 * "More details (optional, improves accuracy)": collapsed until opened. Games in the
 * video, each game's final score (the last one can be "Didn't finish") and who served
 * first.
 */
export function MoreDetails({
  value,
  onChange,
  names,
  defaultOpen = false,
}: {
  value: MatchFactsValue
  onChange: (value: MatchFactsValue) => void
  names: Names
  defaultOpen?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(defaultOpen)
  const set = (patch: Partial<MatchFactsValue>) =>
    onChange({ ...value, ...patch })
  const setFinal = (i: number, patch: Partial<FinalDraft>) =>
    set({
      finals: value.finals.map((f, k) => (k === i ? { ...f, ...patch } : f)),
    })
  const rows = rowsShown(value)
  const problem = factsProblem(value)
  const near = names.nearName.trim() || "Side A"
  const far = names.farName.trim() || "Side B"

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-details`}
        onClick={() => setOpen(!open)}
        className="-mx-1 flex min-h-11 items-center gap-2 rounded-[10px] px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex-1 text-[13px] font-bold">
          More details{" "}
          <span className="font-semibold text-muted-foreground">
            (optional, improves accuracy)
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div id={`${id}-details`} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span
              id={`${id}-games`}
              className="text-xs font-bold text-muted-foreground"
            >
              Games in the video
            </span>
            <Segmented
              labelledBy={`${id}-games`}
              options={[
                ["1", "1"],
                ["2", "2"],
                ["3", "3"],
                ["unsure", "Not sure"],
              ]}
              value={
                value.gamesPlayed === null
                  ? "unsure"
                  : String(value.gamesPlayed)
              }
              onChange={(games) =>
                set({
                  gamesPlayed:
                    games === "unsure" ? null : (Number(games) as 1 | 2 | 3),
                  // Only the last game can be one that didn't finish
                  finals: value.finals.map((f, k) =>
                    games !== "unsure" && k < Number(games) - 1
                      ? { ...f, unfinished: false }
                      : f,
                  ),
                })
              }
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-xs font-bold text-muted-foreground">
              Final scores, if you remember them
            </legend>
            {value.finals.slice(0, rows).map((final, i) => {
              const last = i === rows - 1
              const game = i + 1
              return (
                <div
                  key={game}
                  data-testid={`final-score-${game}`}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="w-[52px] shrink-0 text-[13px] font-bold">
                    Game {game}
                  </span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={30}
                    aria-label={`Game ${game}: ${near}'s points`}
                    placeholder={near}
                    value={final.near}
                    disabled={final.unfinished}
                    onChange={(event) =>
                      setFinal(i, { near: event.target.value })
                    }
                    className="h-11 w-0 min-w-0 flex-1 text-[15px] tabular-nums"
                  />
                  <span aria-hidden="true" className="text-muted-foreground">
                    –
                  </span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={30}
                    aria-label={`Game ${game}: ${far}'s points`}
                    placeholder={far}
                    value={final.far}
                    disabled={final.unfinished}
                    onChange={(event) =>
                      setFinal(i, { far: event.target.value })
                    }
                    className="h-11 w-0 min-w-0 flex-1 text-[15px] tabular-nums"
                  />
                  {last && (
                    <div className="flex min-h-11 w-full items-center gap-2 pl-[60px] text-[13px]">
                      <Checkbox
                        id={`${id}-unfinished`}
                        checked={final.unfinished}
                        onCheckedChange={(checked) =>
                          setFinal(i, {
                            unfinished: checked === true,
                            ...(checked === true && { near: "", far: "" }),
                          })
                        }
                      />
                      <label htmlFor={`${id}-unfinished`}>Didn't finish</label>
                    </div>
                  )}
                </div>
              )
            })}
            <p className="text-xs leading-[1.35] text-muted-foreground">
              Points by team: {near} first (the near side at the start).
            </p>
            {problem && (
              <p role="alert" className="text-xs text-highlight-text">
                {problem}
              </p>
            )}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <span
              id={`${id}-server`}
              className="text-xs font-bold text-muted-foreground"
            >
              Who served first?
            </span>
            <Segmented
              labelledBy={`${id}-server`}
              options={[
                ["near", "Near side"],
                ["far", "Far side"],
                ["unknown", "Not sure"],
              ]}
              value={value.firstServer}
              onChange={(firstServer) => set({ firstServer })}
            />
          </div>
        </div>
      )}
    </div>
  )
}

/** A row of options, one picked: radio buttons drawn as a segmented control. */
export function Segmented<T extends string>({
  labelledBy,
  options,
  value,
  onChange,
}: {
  labelledBy: string
  options: [T, string][]
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="grid auto-cols-fr grid-flow-col rounded-[12px] bg-background p-[3px] dark:bg-card"
    >
      {options.map(([option, label]) => (
        // 44 px tall target around the 36 px segment
        <label
          key={option}
          className="group relative flex h-9 cursor-pointer items-center justify-center rounded-[9px] text-[13px] after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] has-checked:bg-foreground has-checked:font-extrabold has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-not-allowed not-has-checked:font-bold not-has-checked:text-muted-foreground not-has-checked:hover:text-foreground"
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          {label}
        </label>
      ))}
    </div>
  )
}
