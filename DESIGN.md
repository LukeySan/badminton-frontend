# DESIGN.md — Rally Analyzer visual design

The single source of truth for how the app looks. Follow it for every screen.
Reference mockups (read their source for exact layout and inline styles; they need the
design tool's runtime, so they won't render on their own):
`docs/design/home-dark.mockup.html`, `home-light`, `player-dark`, `player-light`.
They are plain HTML mockups, not React; rebuild them with our shadcn/ui components.
Their rally data is generated placeholder data (match 5's real totals: 73 rallies,
21:24 long, 5:09 of play) — use real API data in the app.

**App icon and splash (iOS app, home screen):** the app mark (the bars, `--court-foreground`
on `--court`) full-bleed as the icon; the splash is the rounded mark centered on the
dark `--background` (the default theme), up until the first screen is drawn. Drawn by
`scripts/make-icons.ts` (`bun run icons`). The status bar's text follows the app's theme
(`lib/native.ts`), hidden in the player's full screen.

**Top safe area (notch, status bar):** in the iOS app and a home-screen web app the page
runs under the status bar. `body` is padded by `env(safe-area-inset-top)` and a strip of
`--background` covers that area (z-40: below dialogs, above sticky headers), so pages
need nothing for it; full-height screens use `h-page` / `min-h-page`. In a browser tab
it's 0.

## Rules (read first)

1. **No hard-coded colors, fonts or radii in components or pages.** Use the theme
   variables below through Tailwind classes (`bg-background`, `text-muted-foreground`,
   `bg-highlight`…). If a color is missing, add a token here and in `src/index.css` first.
2. **Pink means "look here."** `--highlight` (#FF3366) marks only the rally being
   watched and things that need fixing (failed videos, errors). Everything else is
   green or neutral. Never let pink vs green be the only difference: the current
   chapter is also taller, the current row also has an outline.
3. **Restyle through tokens and shared components first**, pages last. Prefer existing
   shadcn components (Button, Badge, Switch, ToggleGroup, ScrollArea, Progress, Card,
   Dialog); add missing ones with the shadcn CLI.
4. **Both themes** must work. Default stays `dark` (ThemeProvider), user can switch.
5. **Phone first** (390 px wide), then desktop. Touch targets at least 44×44 px even
   when the visible icon is small.
6. **Contrast:** body text 4.5:1 minimum. White text on `#399E5A` fails — use ink
   (`#191923`) on that green (`--chapter-foreground`). White on pink fails too (3.5:1):
   destructive buttons/badges use ink (`--destructive-foreground`). Small pink text uses
   `--highlight-text` (never `text-destructive`). `/styleguide` measures every pair.

## Palette

| Name  | Hex       | Role                                                     |
| ----- | --------- | -------------------------------------------------------- |
| Ink   | `#191923` | dark background / light-mode text                        |
| Mint  | `#DEFFF2` | light background / dark-mode text                        |
| Green | `#399E5A` | primary action (dark), chapters, progress, length bars   |
| Court | `#03440C` | video/court areas, featured card, primary action (light) |
| Pink  | `#FF3366` | highlight: current rally, needs-attention                |

Derived shades (already chosen, keep them): dark `#23232F` `#2E2E3B` `#34343F` `#2A2A36`
`#20202B`, text `#9DB8AC` `#B9D1C6`, green text `#7FD69B`, pink text `#FF8FAB`;
light `#FFFFFF` `#EAF7F0` `#D3EEE1` `#BFE6D3` `#C6F0D6`, text `#46574F` `#2F3D36`,
pink text `#C2184A` / `#B0123F`, pink tint `#FFF0F4` `#FFE3EA`.

## Theme tokens (`src/index.css`)

Replace the template's values. Hex is fine in CSS variables.

| Token                                        | Dark (`.dark`)    | Light (`:root`) |
| -------------------------------------------- | ----------------- | --------------- |
| `--background`                               | `#191923`         | `#DEFFF2`       |
| `--foreground`                               | `#DEFFF2`         | `#191923`       |
| `--card` / `--popover`                       | `#23232F`         | `#FFFFFF`       |
| `--card-foreground` / `--popover-foreground` | `#DEFFF2`         | `#191923`       |
| `--primary`                                  | `#399E5A`         | `#03440C`       |
| `--primary-foreground`                       | `#191923`         | `#DEFFF2`       |
| `--secondary`                                | `#2E2E3B`         | `#EAF7F0`       |
| `--secondary-foreground`                     | `#DEFFF2`         | `#191923`       |
| `--muted`                                    | `#2E2E3B`         | `#EAF7F0`       |
| `--muted-foreground`                         | `#9DB8AC`         | `#46574F`       |
| `--subtle-foreground`                        | `#B9D1C6`         | `#2F3D36`       |
| `--accent`                                   | `#03440C`         | `#C6F0D6`       |
| `--accent-foreground`                        | `#DEFFF2`         | `#03440C`       |
| `--destructive`                              | `#FF3366`         | `#FF3366`       |
| `--destructive-foreground`                   | `#191923`         | `#191923`       |
| `--border` / `--input`                       | `#34343F`         | `#BFE6D3`       |
| `--ring`                                     | `#399E5A`         | `#399E5A`       |
| `--radius`                                   | `0.875rem` (14px) | same            |

Custom tokens (add with `@theme inline` mappings so `bg-*` / `text-*` classes work):

| Token                     | Dark                    | Light                 | Use                                                                        |
| ------------------------- | ----------------------- | --------------------- | -------------------------------------------------------------------------- |
| `--court`                 | `#03440C`               | `#03440C`             | video areas, thumbnails, featured card                                     |
| `--court-foreground`      | `#DEFFF2`               | `#DEFFF2`             | mint text on `--court` (featured card)                                     |
| `--court-muted`           | `#B9D1C6`               | `#B9D1C6`             | secondary text on `--court` ("out of 21:24 recorded")                      |
| `--court-accent`          | `#7FD69B`               | `#7FD69B`             | label on `--court` ("Last match")                                          |
| `--court-subtle`          | `#9DB8AC`               | `#9DB8AC`             | the scoreboard's games column (as the export draws it)                     |
| `--court-ink`             | `#191923`               | `#191923`             | ink on court areas: Watch button text, length chip (`bg-court-ink/85`)     |
| `--court-line`            | `#399E5A`               | `#399E5A`             | court drawings                                                             |
| `--chapter`               | `#399E5A`               | `#399E5A`             | rally segments, length bars, progress                                      |
| `--chapter-foreground`    | `#191923`               | `#191923`             | ink text on green (skip pill, court handles)                               |
| `--chapter-dim`           | `#34343F`               | `#D3EEE1`             | filtered-out segments                                                      |
| `--track`                 | `#2A2A36`               | `#BFE6D3`             | scrubber / bar backgrounds                                                 |
| `--highlight`             | `#FF3366`               | `#FF3366`             | current rally fill, failed badge fill tint                                 |
| `--highlight-foreground`  | `#191923`               | `#191923`             | text on pink                                                               |
| `--highlight-text`        | `#FF8FAB`               | `#C2184A`             | small pink text                                                            |
| `--highlight-text-strong` | `#FF8FAB`               | `#B0123F`             | pink text on a pink tint (Failed pill)                                     |
| `--highlight-soft`        | `rgba(255,51,102,0.12)` | `#FFF0F4`             | current row background                                                     |
| `--success-text`          | `#7FD69B`               | `#03440C`             | "Ready", play-time numbers                                                 |
| `--success-soft`          | `rgba(57,158,90,0.18)`  | `#C6F0D6`             | "Ready" badge background                                                   |
| `--sheet`                 | `#20202B`               | `#FFFFFF`             | bottom sheet behind the rally list                                         |
| `--team-near`             | `#399E5A`               | `#399E5A`             | scoring: the dot of a point won by the near team (side at the match start) |
| `--team-far`              | `#DEFFF2`               | `#191923`             | scoring: the far team's dot (ink in light: mint would vanish on white)     |
| `--overlay`               | `rgba(25,25,35,0.75)`   | `rgba(25,25,35,0.45)` | dimmed page behind dialogs and sheets (ink)                                |
| `--letterbox`             | `#000000`               | `#000000`             | full-screen player background and its control gradients                    |
| `--tool-primary`          | `#DEFFF2`               | `#DEFFF2`             | Edit's primary tool tile (Cut), with `--tool-primary-foreground` `#191923` |
| `--tool-primary-edge`     | `#DEFFF2` (none)        | `#BFE6D3`             | its edge: the light theme's page is mint too                               |

`--subtle-foreground` is the softer text between foreground and muted: unselected sort
buttons, rally lengths in the list. `shadow-sheet` (utility in `index.css`) is the light
mode's soft shadow above the bottom sheet, made from `--court`; dark mode has none.

The template's `--sidebar-*` tokens have no colors of their own: they point at the tokens
above (`--sidebar` = `--card`, `--sidebar-accent` = `--secondary`, `--sidebar-primary` =
`--primary`, border/ring the same). The unused `--chart-*` tokens were removed.
A `.light` class forces the light theme on part of a page (like `.dark`); `/styleguide`
uses both to show the themes side by side.

## Typography

- Font: **Manrope** (install `@fontsource-variable/manrope`, bundled so it works
  offline in the iOS app; set it as the Tailwind `--font-sans`).
- Text on the video (Edit's overlays) uses `font-overlay`: the export's own font
  files (Manrope ExtraBold, then Noto Sans Thai ExtraBold for Thai; `src/assets/fonts/`,
  OFL), so the preview matches the exported MP4. One font, no font picker.
- Weights: 800 titles/numbers that matter, 700 labels/buttons, 600 secondary, 400-500 body.
- Sizes: page title 26/800 (tracking -0.01em); section title 15/800; body 14; secondary 12-13;
  badge 11/800; stat numbers 20/800; app name 18/800.
- All times and lengths use `tabular-nums`.

## Shape and spacing

- Radius: cards/featured 18px, list items 12-16px, buttons and stat tiles 12-14px,
  pills/badges full. Bottom sheet 22px top corners.
- Page side padding 16px on phone, 24px desktop. 8px spacing grid.
- No heavy shadows; dark mode uses surfaces, light mode at most a soft shadow on the sheet.
- Icons: lucide, 20px in controls (stroke 2), 14px in pills.

## Components

**Status badge** (video list): pill, 22px tall, 11px/800.

- Ready → `bg-success-soft text-success-text` "Ready · 73 rallies"
- Analyzing → "Analyzing 42%" text + 4px progress bar (`bg-track`, fill `bg-chapter`)
- Needs court → outline pill "Mark the court ›"
- Failed → `bg-highlight/16 text-highlight-text-strong` "Failed · Court not visible" (a
  short form of the backend's `failure_reason`, `components/Videos/failure.ts`). Below it
  the one fix that can help: an outline "Re-mark court" (court not visible) or
  "Try again" button, 32px with a 44px touch area

**Video row:** 96×54 court thumbnail (`bg-court` + simple court lines, length in a
`bg-court-ink/85 text-court-foreground` chip bottom-right), title 14/700 (ellipsis), date 12 muted, status badge. Light theme:
each row is a white card; dark: flat rows.

**Featured "Last match" card:** `bg-court text-court-foreground`, 18px radius:
"Last match" (`text-court-accent`), "5:09 of play" (22/800), "out of 21:24 recorded"
(`text-court-muted`), and a **Watch** button `bg-court-foreground text-court-ink`.
Play time = sum of the most recent done video's rally durations.

**Chapter scrubber:** 12px track (`bg-track`, 6px radius), segments `bg-chapter`
(min 2px wide), filtered-out `bg-chapter-dim`, **current** segment `bg-highlight`,
3px taller above and below, min 4px wide. Playhead 4px bar in foreground color with a
2px background-colored ring, 7px taller than the track. Maybe rallies: see below.

**Maybe rallies** (detector v1.1+: `is_maybe`, the detector was unsure). The style is
**faded + dashed**, never a different color alone: the same hue as a sure rally at
lower opacity, inside a dashed outline of that hue at full strength. No new tokens.

- Scrubber chapter: `bg-chapter/30` + 1px dashed `border-chapter`; current
  `bg-highlight/40` + dashed `border-highlight` (still taller); filtered-out a dashed
  `border-chapter-dim` with no fill.
- Timeline: a maybe rally's clip has its frames at 55% with a 1.5px dashed
  `border-court-foreground/80` inset outline (mint on the court-green clip). Labels
  and aria-labels say "(maybe)". Add footage's match scrubber draws them faded and
  dashed like the chapters.
- Rally list: a **Maybe** tag (the 22px tag, 1px dashed `border-muted-foreground`,
  `text-subtle-foreground`, no fill) instead of "Longest"; "Playing" still shows. Under
  the row (aligned with the thumbnail): "Is this a rally?" (12 muted) and two 30px pills
  in 44px targets, icon + label, 12/800: **Keep** (`bg-success-soft text-success-text`,
  ✓) and **Delete** (`bg-highlight/16 text-highlight-text-strong`, trash). Both are
  rally fixes with a toast and Undo ("Rally 12 kept" / "Rally 12 deleted").
- Filter chip **Maybe 5** after All, only while there are maybes (or while it's
  selected: then "Maybe 0" with "All checked: no maybe rallies left."). Answered rows
  leave the filter, so the user goes through them in a row.
- Counts and play time (header, stat strip, quick starts) are over sure rallies; the
  header adds "· 5 to check" (700, `text-subtle-foreground`). Skip-breaks still plays
  maybes (a missed rally is worse than a fake one). The rally badge keeps counting all
  rallies ("Rally 12 of 73"): numbers include maybes.

**Full screen (our own, never the browser's video player):** a layer over the whole
viewport (`fixed inset-0`, `bg-letterbox` black), portaled to `<body>`, with OUR player:

- the video centered and as big as fits, keeping its shape (black bars around it);
  overlays that must line up with the picture live in the video frame
- top: gradient (`from-letterbox/75`), the rally badge top-left (stays while playing:
  it says what you're watching), the skip-breaks pill top-right
- bottom: gradient (`from-letterbox/90`), the chapter bar, then the same control row as
  inline (time · previous / play / next) ending in **Exit full screen** where the
  Full screen button was
- always the dark theme (`dark` class on the layer re-points the tokens)
- every bar keeps clear of the notch and home indicator in both orientations:
  `env(safe-area-inset-*)` paddings (`viewport-fit=cover` in index.html)
- controls fade out after 3 s of playback (cursor too) and come back on a tap or mouse
  move; the first tap on the video only shows them; tapping the black bars toggles them
- exit: the button, Escape, or Back (a history entry is pushed on entering); the page
  behind is scroll-locked and `inert`; focus returns to the Full screen button

**Portrait only on phones:** a phone held sideways gets a full-page "Turn your phone
upright" message (phone icon in a `bg-success-soft` tile, 15/800 title, 13px muted
text), not a landscape layout. Full-screen video is the exception.

**Control row (TikTok style):** one slim row, no button backgrounds: current time
left ("4:12 / 21:24", 13px tabular, total muted), centered previous / play-pause /
next as plain filled icons (20px, play 26px) in 44×44 targets, full-screen icon right.

**Skip-breaks pill:** sits on the **video's bottom-right corner** (playback setting,
like "Skip intro"). On: solid `bg-chapter text-chapter-foreground` "✓ Skipping breaks"; off: dark
translucent pill with mint text "Skip breaks". 30px tall inside a 44px target.
Rally badge on the video's top-left: pink pill "Rally 12 of 73".

**Destructive actions:** buttons and badges are solid `bg-destructive
text-destructive-foreground` (ink on pink) in both themes, no darker dark-mode tint.
Error text (form messages, destructive alerts, destructive menu items) is
`text-highlight-text`.

**Overlays:** dialogs and sheets dim the page with `bg-overlay`.

**Video areas:** the player's video box is `bg-court`; messages on top of a video use
`bg-court/90 text-court-foreground`. Court-marking handles: `bg-chapter
text-chapter-foreground` with a `border-court-foreground` ring (visible on any frame);
a mis-tapped corner turns `bg-highlight text-highlight-foreground`; the court outline
and magnifier ring use `--court-line` / `--court-foreground`.

**Buttons, inputs, cards (shared components):** button labels 700; default button
40px tall (like the mockup's Watch button), `size="lg"` 44px for a screen's main
actions and anything tapped on a phone; inputs 40px, `bg-card` (white fields on the mint
page in light mode); `Card` is a plain `bg-card` surface with 18px radius, no border or
shadow, `CardTitle` 15/800, `CardDescription` 13px muted; labels and alert titles 700;
`Progress` = `bg-track` with a `bg-chapter` fill. Icon tiles next to text (upload, recording
tips) are `bg-success-soft text-success-text`. Text links: 700 `text-success-text`,
underlined. `Switch`: 24×40px, off = `bg-muted-foreground` track with a `bg-background`
thumb, on = `bg-primary` with a `bg-primary-foreground` thumb (the pale `--input` track
was invisible on white cards); put it in a row-sized `<label>` for a big tap target.

**Video menu (⋮):** 44px ghost icon button, on each video row (beside the row's link,
never inside it) and in the video screen header. "Delete video" is a destructive menu item;
it opens a confirm dialog whose action is a destructive button (ink on pink) and whose
errors (the backend's message) show in a destructive alert inside the dialog.

**Beta tag:** after the app name, `bg-success-soft text-success-text`, 18px pill,
10px/800 uppercase. Green, not pink: it's information, not something to fix.

**Small pieces:** avatar = round `bg-card border text-card-foreground`, 13/800 initials
(as in the mockups); admin status dot `bg-chapter` (active) / `bg-muted-foreground`
(inactive); the login page's logo panel `bg-muted`.

**Stat strip:** three tiles (This rally / Actual play / Breaks cut), tile `bg-card`,
label 11/700 muted, value 20/800; "Actual play" value in `text-success-text`.

**Rally list:** bottom sheet (`bg-sheet shadow-sheet`, 22px top radius) with sort ToggleGroup
(Time / Longest; selected = foreground fill) and length filter pills (All / 5s+ / 10s+;
selected = green outline + soft fill), a count line, then rows 50px:
`#12 · start time · length bar · 4.2s`. Length bar 8px, width = length ÷ longest rally,
`bg-chapter`. Current row: `bg-highlight-soft`, 1.5px `--highlight` outline, number in
`text-highlight-text`, bar in `bg-highlight`.

**Navigation:** phones get a **bottom tab bar** (76px, top border): Matches, a raised
52px rounded-square **Upload** button in `bg-primary`, Profile. Desktop (`md`) keeps
the template's sidebar, restyled with the tokens. `md` means **at least 768px wide AND
480px tall** (overridden in `index.css`, same query in `useMobile.ts`): a phone held
sideways is wide but short, so it keeps the phone layout.

## Screens

- **Home / Matches** (`/`): header (logo mark + "Rally Analyzer", avatar), "Your matches"
  - summary line, featured Last match card, "Recent" + filters (All / Ready / To do),
    video rows, bottom tab bar. See `home-*.mockup.html`.
- **Video screen** (`/videos/$id` once analyzed; `?mode=edit` for Edit): ONE screen
  per video in two modes. Highlights is the player (watch the match, pick and fix
  rallies), Edit is the video's reel (one per video). See `EditorHighlights.dc.html`
  for Highlights, `EditV2Select` / `EditV2Drag` / `EditV2Reorder` / `EditV2Add.dc.html`
  for Edit (one prototype in four starting states; the v1 `EditorEdit` /
  `EditorFull` are superseded; since then, decided: no Reorder tool or mode, no
  rally tags on clips, no rally badge in Edit, as described below) and, for the player parts, `player-*.mockup.html`. Phones (portrait):
  one screen, exactly the viewport below the status bar (`h-page` = `100dvh` minus the
  top safe area; never `h-screen`: iOS Safari's toolbar would make it overflow), a flex column that **never scrolls**. The top half
  (header, video, controls, mode toggle) keeps its size; the mode's panel is `flex-1
  min-h-0` with its last row **pinned to the bottom** (Edit: the tool row; Highlights:
  the bottom bar), padded `calc(1rem + env(safe-area-inset-bottom))`. What's between
  takes the rest: Edit's timeline area (tracks at its top, the playhead running down
  it, as in the prototype; it scrolls inside if even the tracks don't fit), the rally
  list (scrolls by itself). Only the rally list and the timeline scroll. Checked at
  390×844, 390×664 and 430×932. Desktop: the same single column (max 48rem), the page
  scrolls, the timeline is as tall as its tracks (the old side-panel player is gone).
  - Shared top: header (back to Home, the video's title 15/800, "68 rallies · 18:20
    play · 5 to check" 12 muted (sure rallies; "to check" only with maybes; in Edit
    the reel instead: "7 clips · 1:24"), plus "· Saved" once the video has a reel (on a phone the summary truncates first, the save
    state never), **Export** (`size="sm"` primary; while an export renders, a
    `bg-foreground text-background` 20px badge "42%" on its top-right corner with a
    2px `ring-background`), ⋮ More options:
    **Re-analyze with the latest detector** (only when the API says
    `detector_outdated`; a confirm dialog says the rally fixes are replaced, primary
    "Re-analyze"), Re-mark court, Delete video), the video
    (max 40% of the screen; in Highlights the pink "Rally 19 of 73" badge and the skip
    pill bottom-right, in Edit neither: it plays clips, not rallies; a 9:16
    reel shows the middle of the footage), then the mode's controls, then the
    Highlights | Edit tabs (`bg-card` track, selected = foreground fill).
  - Highlights controls (the player): the match's chapter scrubber, the stat strip
    (This rally / Actual play in `text-success-text` / Breaks cut; `bg-card` boxes, 11px
    labels, 18/800 values), the control row (time · previous / play / next centered ·
    Undo and Full screen on the right). Keys: space, ←/→ previous/next rally, ⌘Z / ⇧⌘Z.
  - Edit controls: the time row (reel time · play · undo · redo · format chip · full
    screen; 44px targets, so play sits right of the time instead of centered as in the
    prototype).
  - Edit with nothing picked: "Your reel is empty" (clapperboard in a 48px `bg-card`
    circle, 15/800 title, 13px muted line) and three quick starts, `bg-card` rows (14px
    radius, 56px, icon in a `bg-success-soft` square, title 14/800, detail 12 muted, ›):
    **Longest 5**, **All rallies** (both over sure rallies only; All says "Leaves out
    the 5 to check"), **Pick from the list** (back to Highlights with a
    `bg-card` hint "Tap the circle next to a rally to put it in your reel. **Picked**
    shows the ones you chose." and a pink ring on the Picked chip until dismissed).
    Nothing is picked by default, and the reel is only created by the first change
    (a pick, a cut, a setting); watching never creates one.
  - Highlights: filter chips (All 73 / Maybe 5 / Picked 6 / Longest = longest first;
    the chips scroll sideways in their own row when they don't fit, edges faded over
    12px) and a dashed "+ Missed rally" chip on the right, rally rows (round check in a 44px target:
    `bg-chapter` filled when picked, `border-muted-foreground` ring when not; 72×40
    thumbnail, a real frame from the sprite sheet 1 s into the rally (court drawing
    until it loads / when the match has no strip) with the length; "Rally 19" 14/700,
    "at 7:48" 12 muted, plus "· 0:06.5 kept" in `text-success-text` when the rally is
    cut in this reel; "Longest" tag `bg-success-soft`, "Playing" tag on the current row
    `bg-highlight/16 text-highlight-text-strong`; ⋮ at the end), current row =
    `bg-card` + 2px pink inset ring, 14px radius. Bottom bar (top border
    `border-track`): "6 picked" 14/800, "1:24 reel" 12 muted, **Edit reel ›**
    (foreground fill, 44px).
  - Rally fix menu (⋮, "Fix rally 19"): `bg-card` popover, 14px radius, 44px items
    with an icon: Fix start and end, Split into two rallies, Merge with next rally,
    **Not a rally, delete it** (`text-highlight-text`), then the 11px muted note
    "Fixes change this rally's chapter and the rally list. Your reel's clips stay as
    they are: change them in Edit mode." Fixes change the match's rallies on the
    server, never the reel (its clips are times in the video; a deleted rally's
    clips keep playing, unlabelled); a toast says what changed ("Rally 5 split into 5
    and 6"; "Its clip stays in your reel." for a picked rally that's deleted) with an
    Undo action.
  - Fix dialog (Fix start and end / Split / + Missed rally): on phones at the bottom
    of the screen over a clear overlay, so the video above stays visible and shows
    each new time. Per time: label + value (17/800, tenths) and five 44px
    `secondary` buttons: −1 s, −0.1, ⌖ at the playhead, +0.1, +1 s. The backend's
    refusal (overlaps) shows inline in `text-highlight-text`.
  - **Edit (Editor v2):** the reel is a flat list of clips played in list order
    (edit list v6): no "Rallies only | Full video", no Lead, no gap markers, cut
    stripes or restored breaks, no skip pill on the video. Picking a rally (the
    Highlights check, quick starts) adds a clip of it plus 1 s each side (inside the
    video), in match order relative to the clips already there; unchecking removes
    all of its clips. The time row shows reel time ("0:12 / 1:24").
  - Timeline: fixed center playhead (2px foreground, ringed) with the reel time in a
    bubble above it (`bg-foreground text-background`, 11/800, tenths), native
    horizontal scroll (mouse: click and drag), 2px between clips, 6 px per second of
    reel time to start. **Zoom**: pinch with two fingers, ctrl + wheel / a trackpad
    pinch (Safari's gesture events too), 0.5 to 80 px per second, around the pinch's
    center (what's under the fingers stays there; no zoom buttons). Ruler ticks (10px
    muted) every 0.5 s to 10 min, whatever keeps them 48px apart. Clip track 72px:
    frames from the sprite sheet (one per 60px, only near the view; without a strip
    `bg-court` with faint `--chapter` stripes), clips at least 4px wide, the clip's
    length in a "0:09" chip (`bg-court-ink/85`, only where it fits: 52px, or 90px
    between a selected clip's handles) and a "Slow-mo" chip (`bg-court-foreground`)
    at the bottom. **No rally names on clips** (no "R19" tags, here or while moving
    one): a clip is footage, its edges can go anywhere. Maybe rallies as
    below. After the last clip a 48×72 **+** tile (1.5px dashed
    `border-muted-foreground/60`, 8px radius): Add footage.
  - **Overlay track** under the clips, in reel time: a 28px bar per text (`bg-secondary`,
    6px radius, "Aa" 11/800 then the start of the text 11/700), lanes 32px apart when
    texts overlap in time. Selected: 2px pink inset ring and 12px `bg-highlight` edge
    tabs with a 3×14 grip (44px targets); while an edge or the bar moves, a pink label
    above it says the time ("0:03.2", "0:01.0 – 0:03.0"). Edges snap to 0.1 s and to
    where clips meet (10px); hold 250 ms and drag to move it in time (it lifts 4px with
    a shadow). Tapping a bar selects its text and puts the playhead in it.
  - Selection: the clip under the playhead is selected (a tap selects a clip and
    puts the playhead where you tapped): a 3px pink inset ring over its frames and
    two **edge handles**: 16px `bg-highlight` tabs with a 3×22 `bg-highlight-foreground`
    grip, inside the clip's edges (outside when the clip is under 48px wide), each in
    a 44px touch area. A press on a handle that doesn't move is a tap on the clip
    under it (a narrow clip's handles cover its neighbours).
  - **Edge drag**: out shows more footage, in shortens; anywhere in the video, at
    least 0.3 s. Snaps to the clip's rally's detected start / end (within 10px; a
    short vibration where the phone has one), otherwise to 0.1 s. While dragging: the
    video shows the frame under the handle (a seek at most every 70 ms); the footage
    past the detected bound on the dragged side is tinted `bg-court-foreground/18`
    with a 2px dashed `border-court-foreground` line at the bound; a pink label over
    the handle (`bg-highlight text-highlight-foreground`, 11/800, 8px radius, ending
    at the handle so it stays on screen): "+1.2 s past rally end" / "+0.8 s before
    rally start" ("At rally end" when snapped). The start handle keeps the clip's end
    in place on screen. Release: one undo step, and the playhead lands on the moved
    edge (the frame you were looking at stays). Arrow keys on a focused handle: 0.1 s
    (Shift: 1 s).
  - **Moving a clip** (no mode, no tool): press and hold it (250 ms) and drag. A quick
    swipe still scrolls the timeline (moving before 250 ms cancels the hold) and a tap
    still selects. While the press lasts, every clip shrinks to a 52px-tall thumbnail
    over the timeline (20-36px wide: as wide as fits so the whole reel shows; past
    that the strip scrolls, and scrolls itself while the clip is near its edges), with
    its length where it fits (34px). The held clip lifts (14px up, ×1.12, 2px
    `ring-highlight`, `shadow-xl shadow-letterbox/50`) and moves as far as the finger
    does from where it was (held and let go without moving = nothing changes); the
    others fade to 55% and slide aside (150 ms) to make room. Release: normal size
    again, the moved clip selected (playhead at its start), one undo step. Keyboard:
    Alt + ← / → on a focused clip moves it one place.
  - **Add footage** (the + tile): bottom sheet on phones over a clear overlay (the
    video above previews the range), a dialog on desktop; `bg-sheet shadow-sheet`,
    22px radius. "Add footage" 16/800 with "Whole match · 21:24" (12 muted), a 12px
    muted line, then a 56px scrubber of the whole match (`bg-court-ink`, frames at
    50%, rallies as `bg-chapter/85` bars, maybes faded and dashed) with the range on
    it (`bg-highlight/25`, 2px `ring-highlight`, 12px pink handles in 44px targets;
    drag the middle to move it, tap the strip to move it there; arrow keys 0.1 s,
    Shift 1 s). Under it "12:24 to 12:32" and "0:08 · between rally 33 and 34"
    (800 `text-success-text`; "in rally 12", "rallies 12–14", "before rally 1"),
    then Cancel (outline) and **Add at playhead** (primary), 1fr : 1.6fr, 44px. The
    range starts where the clip under the playhead ends, 5 s long; the new clip goes
    right after that clip, labelled with the rally it shows most of. Cancel puts the
    video back where the playhead was. At this scale a long match is a few seconds
    per pixel: the clip's edge handles do the fine-tuning.
  - Under the timeline, the hint (12px muted): "Drag the pink edges to show more or
    less. Hold and drag a clip to move it. Pinch to zoom." (with a mouse: "Pinch or
    Ctrl + scroll to zoom."); while an edge or a clip moves it says what's happening. Then the tool
    row (68×64 tiles, 14px radius; top border `border-track`, pinned to the bottom):
    **Cut** (primary: the prototype's mint tile with ink text in both themes,
    `bg-tool-primary text-tool-primary-foreground` with a 1.5px `--tool-primary-edge`
    inset ring, which only shows in light, on the mint page; it splits the selected
    clip at the playhead, off within 0.3 s of its edges: the tile stays mint and only
    its icon and label fade to 40%, never a grey tile), Delete, Slow-mo (per clip),
    Text (a new text at the playhead, typed on the video), **Scoreboard** (scored
    matches only; "Add scoreboard": over the whole reel, top-left, the smallest size;
    off once the reel has one), Format. With a text selected the row is **Edit text,
    Cut** (primary; splits it at the playhead), **Delete, Done**; with the scoreboard
    **Cut, Delete, Done** (nothing to type). Tapping a clip brings the clip tools
    back. At 20 overlays Text is off and the hint says why. Others `bg-card`; active =
    `bg-success-soft text-success-text` with a 1.5px `--chapter` ring. On the video:
    "Slow-mo" tag top-right while a slow clip plays. Every change (a drag, a drop,
    an add, a resize, a text edit) is one undo step.
  - **Text on the video (overlays):** Edit shows the output frame (16:9, or 9:16 cut
    from the middle) and the texts on screen at the playhead, drawn exactly as the
    export draws them: `font-overlay` (the export's Manrope ExtraBold + Noto Sans
    Thai ExtraBold files), `text-court-foreground` on `bg-court-ink/75`, padding
    0.7 / 0.3 em, corners 0.5 em, centred lines, font size = size × the frame's
    height (0.03-0.15, new texts 0.06), kept 3% of the frame's shorter side from every
    edge, the box as wide as its widest line. Lines break at spaces, Thai between
    words, a word too long for a line anywhere. Selected: 2px pink ring 3px outside
    the box and a 14px pink dot with a mint ring on its bottom-right corner (44px
    target) to resize; two fingers anywhere on the video pinch it. Dragging snaps to
    the frame's centre lines (1px `bg-highlight` guides while snapped). Double tap
    (or Edit text) types into it in place, with "Your text" as the placeholder; a tap
    on the empty video deselects. In 9:16, while a text is selected or moved, a faint
    guide (`bg-court-foreground/12`, dashed `border-court-foreground/45`, 9px label
    "TikTok / Reels buttons") marks the right-hand button column and the bottom
    caption area; only a hint, texts can go there.
  - **Scoreboard overlay** (type `score`): the same box (select, move with snapping,
    corner or pinch to resize, never typed into) holding the Scoreboard at the
    overlay's size; its numbers are the score at the source time under the playhead
    (what the video shows: reordered clips and replays show their own moment), like
    the export. Where the export draws none (before the match) the editor shows a
    dashed outline "No score here" instead (`border-court-foreground/60`,
    `bg-court-ink/30`), so it can still be found. On the track its parts are bars
    with a trophy and "Scoreboard"; cutting makes parts, which never overlap (their
    edges stop at the next part).
  - **Export sheet** (header Export): a bottom sheet on phones (`bg-sheet shadow-sheet`,
    22px top radius, max 90dvh, scrolls), a right side panel on desktop. Title 15/800
    "Export highlight", 13px muted line. On the sheet, sections are `bg-background`
    and tiles on them `bg-card` (`--sheet` and `--card` are both white in light).
    - New export (18px radius): three fact tiles like the stat strip (Length / Clips
      / Format: the reel's length, as Edit plays it), a 12px muted note that the
      export plays what Edit plays (the clips in order, slow-mo at half speed, the
      text), Quality pills 720p / 1080p
      (like the filter chips; 1080p disabled with "1080p needs a 1080p recording"),
      then a full-width 44px primary **Export**. Disabled with its reason under it
      (12px muted, centered): "Pick some rallies first: your reel is empty." / "One
      export at a time: wait for this one to finish." Errors in `text-highlight-text`.
    - "Your exports" (15/800), newest first, each a 14px-radius box: "0:24 · 720p ·
      9:16" 14/700, "Exported from your edit at 2:14 PM" 12 muted (edits made since
      don't change it), a trash icon (44px) that turns into a small destructive
      "Delete" for 4 s to confirm. Then by status: `Progress` + "Exporting… 42%" (or
      "Waiting to start…") and "You can close this and keep editing" muted; done =
      the MP4 with native controls (12px radius, `bg-letterbox`; the newest done one
      open, older ones behind a "Preview" link), two 44px buttons **Share** (primary)
      and **Download** (secondary), "Available until Nov 24 · 2:14 PM · 12 MB" 12
      muted; failed = "Failed: <reason>" 13/700 `text-highlight-text` and an outline
      **Try again** (re-renders the same snapshot); expired = a muted line.
    - Closed sheet: the button's badge, and a toast when an export finishes ("Your
      highlight is ready") or fails (the reason), each with **Show** (opens it).
- **How to record** (`/recording-tips`, linked from Upload and Profile): side-view and
  camera-view drawings on `bg-court` (court lines `--court-line`, labels
  `--court-foreground`, sight lines `--court-accent`), good/bad captions in
  `text-success-text` / `text-highlight-text`, then the tips as numbered cards.
- **Scoring (doubles)**, designs `docs/design/Score{Upload,Confirm,Check,Scored,Card}.dc.html`:
  - **Upload:** under the file, a card (`bg-secondary`, `bg-background` in dark; 16px
    radius) with "Match type" (12/700 muted) and a segmented Singles | Doubles
    (`bg-background`/`bg-card` track, the picked one `bg-foreground text-background`
    800, 36px in 44px targets), then **Track the score** 15/800 with a 12px muted line
    and a 52×32 switch (`bg-chapter` on, mint knob). Singles: off and faded, "Score
    tracking for singles is coming soon." On: Near side (closest to the camera) / Far
    side name fields, labelled "at the start" (teams keep the name after changing
    ends; 44px), "Who served first? (optional)" Near side | Far side | Not
    sure, and a 12px note that the match's start and end get confirmed after analysis.
    Doubles with scoring on to start with.
  - **Match facts** (doubles with scoring on; all optional, the decoder takes them as
    constraints): after the names, "Do you switch ends between games?" Yes / No / Not
    sure (default Not sure; "And at 11 in game 3" under it), then a collapsed **More
    details (optional, improves accuracy)** row (13/700, chevron, 44px): Games in the
    video 1 / 2 / 3 / Not sure, "Final scores, if you remember them" (a row per game:
    "Game 1" and two 44px number fields with the team names as placeholders, near team
    first; the last game also "Didn't finish"), and Who served first. A score a game
    can't end on is said under them (`text-highlight-text`) and holds Upload / Looks
    right. The same fields are in the confirm card (under its help, above a border-t)
    and in the quick check's "Fix them" dialog ("Match details").
  - **Cards above the rally list** (they scroll with it: on a phone a fixed card left
    room for one row): `bg-card` with a 1.5px `--chapter` inset ring, 16px radius,
    14/800 title, 12px muted help, 38px buttons (main one `bg-chapter
    text-chapter-foreground`). Confirm: "The match starts at rally 6 and ends at rally
    52. Right?" Looks right / Change; Change: "Tap Start on the first real rally and End
    on the last." + Done, and each row gets **Start** / **End** (30px, 1px `--chapter`
    border, `text-success-text`, 11/800) instead of its ⋮. Scored: "3 points to check"
    - They're fine, or "2 questions left" + Answer them, or a muted spinner line while
      serves are still being read.
  - **"Add the score?"** (doubles without scoring; never singles): `bg-court` card,
    15/800 `text-court-foreground`, 12px `text-court-muted`, a mint **Add score** button
    (`bg-court-foreground text-court-ink`), an × "Not now" (remembered per video in
    this browser). Add score → the confirm step.
  - **The list:** pink dividers "MATCH STARTS" / "MATCH ENDS" (11/800 uppercase,
    `text-highlight-text`, lines `bg-highlight/50`) and muted game ones that say who's
    nearest the camera that game, "GAME 2 · KEN & JOE ON THE NEAR SIDE" (lines
    `bg-border`; also "ENDS CHANGED AT 11 · …" where they switched in game 3); rows outside the match faded to 50% with a "Warm-up" / "After match"
    tag. Each point: a **score chip** where the tags were (30px pill in a 44px target,
    `bg-card` 1px border, 13/800 tabular "5-3" with an 8px dot: `bg-team-near` /
    `bg-team-far`, who won it; its label names the team). Unsure (decoder, not the
    user): 1.5px dashed `border-highlight`, `bg-highlight/8`, and "Check" in
    `text-highlight-text`. Tap: the point goes to the other team and every score after
    it follows. "No point" (muted) for a rally that doesn't count: tap counts it. A
    point with no rally (missed by the detector): a slim muted line with a dashed chip.
  - **Scoreboard** on the video's top-left corner (in place of the rally badge, also
    in full screen), the same component as the editor's and drawn like the export's
    (`worker/scoreboard_image.py`): in ems of its font size (12 px here),
    `font-overlay`, `bg-court-ink/88`, radius 10/12 em, at least 15 em wide, a row per
    team (columns 10 | name | 22 | 30 /12 em, gap 6, padding 5 8, a 1/12 em
    `border-court-foreground/8` line between): 7/12 em pink dot for the server, name
    (ellipsis), games (`text-court-subtle`), points 14/12 em (the leader's
    `text-court-accent`). The export's rule: nothing before the match's first rally,
    during a rally the score going into it, after its end the new one; after a game's
    last point that game's final score (e.g. 21-17, the games count already updated)
    until the next rally starts, then 0-0; after the match its final score, no dot.
    No name: "Side A" / "Side B".
    A **Scoreboard** pill next to the Highlights | Edit toggle switches it (on:
    `bg-chapter`, off: outlined muted; remembered). The header's second line is the
    live score: "Game 1 · Britney & Mai 2, Ken & Joe 1".
  - **Quick check** (`/videos/$id/check`): × close, "Quick check before scoring"
    15/800, "1 of 5 · about 50 seconds left", a 4px progress bar (`bg-track`,
    `bg-chapter`); the video loops the moment (pink tag "Rally 12" / "Between rally 23
    and 24" top-left, "Looping 0:06" pill top-right), a 10px match bar (`bg-track`)
    with the moment in pink; then at the bottom the kind (12/800 uppercase muted), the
    question 22/800, the reason 13px muted, two 68px answers (first `bg-foreground
    text-background`, second `bg-card` 1.5px border; the given one with a 3px pink
    ring), Back and "Not sure, skip" (13/700 muted). Done: a 56px `bg-chapter` check,
    "Rallies checked", "You answered 3 of 5…", **See the score**.
    Teams are named by their side at the start and change ends, so every side hint
    names the game: the last point's answers are the team names over "Near side in
    game 2" / "Far side in game 2". **Switched ends?** ("Did the players switch ends
    after game 1?" / "…at 11 in game 3?", tag "Start of game 2" / "Game 3 at 11", the
    start of that rally looping): **Yes, they switched** / **No, same ends**, each
    saying who'd then be nearest the camera ("Ken & Joe on the near side in game 2").
- **Upload, Mark court, Processing, login/signup/password pages:** not mocked — they use
  the same tokens, type and shared components (page title 26/800, 13px muted subtitle,
  cards, 44px main buttons, progress) so they match.

## Desktop

Same tokens. Video screen: one column (max 48rem) like on phones, the page scrolls and
the Highlights bottom bar sticks to the bottom. Home: video rows in a wider list or
2-column grid; featured card spans the top.
