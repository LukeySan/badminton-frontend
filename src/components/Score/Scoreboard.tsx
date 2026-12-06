import { cn } from "@/lib/utils"
import { type Board, TEAMS, teamName } from "./score"

/**
 * The match's scoreboard: a row per team (the near team first) with a pink dot for
 * who serves, its name, games won and points in this game (the leader's in green).
 * Drawn exactly like the export's (backend worker/scoreboard_image.py, from the
 * design's 12 px board): every size is in ems of its font size (`text-xs` in
 * Highlights, the overlay's size × the frame's height in the editor), in the
 * export's own fonts. On the video, so court tokens in both themes.
 *
 *   panel  court-ink 88%, radius 10/12 em, at least 15 em wide (180 px at 12 px),
 *          wider for long names up to its container; then names end in "…"
 *   row    10 | name | 22 | 30 (/12 em), gap 6, padding 5 8, a 1/12 em line between
 *   dot    7/12 em; games 1 em centred; points 14/12 em, right-aligned
 */
export function Scoreboard({
  names,
  board,
  className,
}: {
  names: { near_name?: string | null; far_name?: string | null }
  board: Board
  className?: string
}) {
  const label = TEAMS.map(
    (team) =>
      `${teamName(names, team)}: ${board.games[team]} ${board.games[team] === 1 ? "game" : "games"}, ${board.points[team]} ${board.points[team] === 1 ? "point" : "points"}${board.server === team ? ", serving" : ""}`,
  ).join(". ")
  return (
    <div
      role="img"
      aria-label={`Scoreboard. ${label}`}
      data-testid="scoreboard"
      data-board={`${board.games.near}-${board.games.far} ${board.points.near}-${board.points.far} ${board.server ?? "-"}`}
      className={cn(
        "min-w-[15em] overflow-hidden rounded-[0.8333em] bg-court-ink/88 font-extrabold font-overlay text-court-foreground leading-[1.366]",
        className,
      )}
    >
      {TEAMS.map((team, i) => {
        const leads = board.points[team] > board.points[TEAMS[1 - i]]
        return (
          <div
            key={team}
            data-team={team}
            className={cn(
              "grid grid-cols-[0.8333em_minmax(0,1fr)_1.8333em_2.5em] items-center gap-x-[0.5em] px-[0.6667em] py-[0.4167em]",
              // The line between the rows; the first row keeps its room (like the export)
              "border-t-[0.0833em]",
              i > 0 ? "border-court-foreground/8" : "border-transparent",
            )}
          >
            <span
              className={cn(
                "size-[0.5833em] justify-self-center rounded-full",
                board.server === team && "bg-highlight",
              )}
            />
            <span className="truncate whitespace-nowrap">
              {teamName(names, team)}
            </span>
            <span className="text-center text-court-subtle tabular-nums">
              {board.games[team]}
            </span>
            <span
              className={cn(
                "text-right text-[1.1667em] tabular-nums",
                leads ? "text-court-accent" : "text-court-foreground",
              )}
            >
              {board.points[team]}
            </span>
          </div>
        )
      })}
    </div>
  )
}
