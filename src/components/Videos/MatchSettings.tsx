import { useId } from "react"

import type { Body_videos_upload_video } from "@/client"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  DEFAULT_FACTS,
  type MatchFactsValue,
  MoreDetails,
  Segmented,
  SwitchEndsField,
} from "./MatchFacts"

export type MatchSettingsValue = {
  matchType: "singles" | "doubles"
  trackScore: boolean
  nearName: string
  farName: string
  /** Switch ends, games, final scores, first server (MatchFacts). */
  facts: MatchFactsValue
}

export const DEFAULT_MATCH: MatchSettingsValue = {
  matchType: "doubles",
  trackScore: true,
  nearName: "",
  farName: "",
  facts: DEFAULT_FACTS,
}

/** Scoring is on (the facts only matter then). */
export const isScoring = (value: MatchSettingsValue) =>
  value.matchType === "doubles" && value.trackScore

/** The upload form's match fields (the backend refuses scoring for singles too). */
export function matchFields(
  value: MatchSettingsValue,
): Omit<Body_videos_upload_video, "file"> {
  const scoring = value.matchType === "doubles" && value.trackScore
  return {
    match_type: value.matchType,
    track_score: scoring,
    ...(scoring && {
      near_name: value.nearName.trim() || null,
      far_name: value.farName.trim() || null,
      first_server: value.facts.firstServer,
    }),
  }
}

/**
 * Upload: the match on the video. Singles or doubles, then "Track the score" (doubles
 * only for now: for singles the switch is off and says it's coming), and with scoring
 * on, the teams' names by side, "Do you switch ends between games?", and collapsed
 * "More details" (games, final scores, first server): all optional, they help the
 * decoder. The upload sends the names; the facts go in a PATCH right after
 * (upload.tsx).
 */
export function MatchSettings({
  value,
  onChange,
  disabled,
}: {
  value: MatchSettingsValue
  onChange: (value: MatchSettingsValue) => void
  disabled?: boolean
}) {
  const id = useId()
  const singles = value.matchType === "singles"
  const on = !singles && value.trackScore
  const set = (patch: Partial<MatchSettingsValue>) =>
    onChange({ ...value, ...patch })

  return (
    <fieldset
      disabled={disabled}
      className="flex flex-col gap-3 rounded-[16px] bg-secondary p-3.5 dark:bg-background"
    >
      <legend className="sr-only">The match</legend>
      <div className="flex flex-col gap-1.5">
        <span
          id={`${id}-type`}
          className="text-xs font-bold text-muted-foreground"
        >
          Match type
        </span>
        <Segmented
          labelledBy={`${id}-type`}
          options={[
            ["singles", "Singles"],
            ["doubles", "Doubles"],
          ]}
          value={value.matchType}
          onChange={(matchType) => set({ matchType })}
        />
      </div>

      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <label htmlFor={`${id}-track`} className="text-[15px] font-extrabold">
            Track the score
          </label>
          <span
            id={`${id}-track-help`}
            className="text-xs leading-[1.35] text-muted-foreground"
          >
            {singles
              ? "Score tracking for singles is coming soon."
              : "We'll work out who won each point. You can also add it later."}
          </span>
        </div>
        {/* 44 px target around the switch */}
        <span className="flex size-11 shrink-0 items-center justify-center">
          <Switch
            id={`${id}-track`}
            checked={on}
            disabled={singles || disabled}
            aria-describedby={`${id}-track-help`}
            onCheckedChange={(trackScore) => set({ trackScore })}
            className="h-8 w-[52px] data-[state=checked]:bg-chapter [&>span]:size-[26px] [&>span]:data-[state=checked]:translate-x-[22px] [&>span]:data-[state=checked]:bg-court-foreground [&>span]:data-[state=unchecked]:translate-x-[2px]"
          />
        </span>
      </div>

      {on && (
        <div className="flex flex-col gap-3 border-t pt-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${id}-near`}
              className="text-xs font-bold text-muted-foreground"
            >
              Near side at the start (closest to the camera)
            </label>
            <Input
              id={`${id}-near`}
              value={value.nearName}
              onChange={(event) => set({ nearName: event.target.value })}
              placeholder="Side A"
              maxLength={60}
              className="h-11 text-[15px]"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${id}-far`}
              className="text-xs font-bold text-muted-foreground"
            >
              Far side at the start
            </label>
            <Input
              id={`${id}-far`}
              value={value.farName}
              onChange={(event) => set({ farName: event.target.value })}
              placeholder="Side B"
              maxLength={60}
              className="h-11 text-[15px]"
            />
          </div>
          <SwitchEndsField
            value={value.facts.switchEnds}
            onChange={(switchEnds) =>
              set({ facts: { ...value.facts, switchEnds } })
            }
          />
          <MoreDetails
            value={value.facts}
            onChange={(facts) => set({ facts })}
            names={value}
          />
          <p className="text-xs leading-[1.35] text-muted-foreground">
            After we find the rallies, you'll confirm where the match starts and
            ends, so warm-up doesn't count.
          </p>
        </div>
      )}
    </fieldset>
  )
}
