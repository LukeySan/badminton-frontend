import { expect, type Locator, type Page, test } from "@playwright/test"

import { changedBox, type Frame, grabFrame, hasFfmpeg } from "./utils/frames"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { center, type Point, tapOn, touch } from "./utils/touch"
import { logInUser } from "./utils/user"
import {
  answerScore,
  apiToken,
  createReel,
  deleteVideo,
  downloadExport,
  exportScoreboard,
  MATCH_CLIP,
  PLAYABLE_CLIP,
  patchVideo,
  readRallies,
  reelOf,
  renderExport,
  SEEDED_RALLIES,
  saveReelElsewhere,
  seedAnalysis,
  seedScoreMatch,
  startExport,
  type TestOverlay,
  uploadVideo,
} from "./utils/videos"

// The scoreboard overlay in the editor (type "score"): the generic overlay box with
// the scoreboard as its content. Added with "Add scoreboard" (scored matches only, one
// per reel), top-left over the whole reel; moved, resized, trimmed, cut and deleted
// like text, never typed into. Its numbers follow the export's rule at the SOURCE
// time under the playhead, so a reel with reordered clips shows each clip's own
// moment; the export test checks the preview's numbers against the export's.
//
// Phone width with touch, both themes; the iphone project runs it in WebKit.

/** Renders MP4s (ffmpeg in the request): its own project, one at a time (playwright.config.ts). */
const RENDER = { tag: "@render" }

test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
  hasTouch: true,
})

let cleanup: (() => Promise<void>) | undefined
test.afterEach(async () => {
  await cleanup?.()
  cleanup = undefined
})

const SAVE_TIMEOUT = 10_000
/** The match (rally n at 10 + 20(n-1) s, 8 s long): after rally 4 it's 3-1. */
const W: ("near" | "far")[] = [
  "near",
  "near",
  "far",
  "near",
  "far",
  "far",
  "near",
  "near",
  "far",
  "near",
  "near",
  "far",
]
/**
 * Three clips out of match order, 12 s each (36 s at 6 px per second): rally 5 with
 * 2 s around it, then rally 2, then rally 8.
 *   reel  0-12: source 88-100    reel 12-24: 28-40    reel 24-36: 148-160
 */
const REORDERED = [
  { id: "r5", start: 88, end: 100 },
  { id: "r2", start: 28, end: 40 },
  { id: "r8", start: 148, end: 160 },
]
const scoreOverlay = (extra: Partial<TestOverlay> = {}) => ({
  id: "o1",
  type: "score",
  start: 0,
  end: 36,
  x: 0,
  y: 0,
  size: 0.03,
  ...extra,
})

type Theme = "dark" | "light"

async function logIn(page: Page, theme: Theme) {
  await page.addInitScript((t) => {
    localStorage.setItem("vite-ui-theme", t)
  }, theme)
  const email = randomEmail()
  const password = randomPassword()
  await createUser({ email, password })
  const token = await apiToken(email, password)
  await logInUser(page, email, password)
  return token
}

/** A scored doubles match (nothing left to check) with a reel of REORDERED. */
async function setUp(
  page: Page,
  {
    theme = "dark",
    overlays = [],
  }: { theme?: Theme; overlays?: Record<string, unknown>[] } = {},
) {
  const token = await logIn(page, theme)
  const videoId = await uploadVideo(token, "doubles.webm", MATCH_CLIP, {
    match_type: "doubles",
    track_score: true,
    near_name: "Britney & Mai",
    far_name: "Ken & Joe",
  })
  cleanup = () => deleteVideo(token, videoId)
  await seedScoreMatch(videoId, W)
  const rallies = await readRallies(token, videoId)
  await patchVideo(token, videoId, {
    match_start_rally_id: rallies[0].id,
    match_end_rally_id: rallies[rallies.length - 1].id,
  })
  await answerScore(token, videoId, [
    {
      kind: "last_point",
      rally_id: rallies[rallies.length - 1].id,
      answer: "far",
    },
  ])
  await createReel(token, videoId, {
    version: 6,
    segments: REORDERED,
    overlays,
  })
  await openEdit(page, videoId)
  return { token, videoId }
}

async function openEdit(page: Page, videoId: string) {
  await page.goto(`/videos/${videoId}?mode=edit`)
  await expect(page.getByTestId("clip").first()).toBeVisible()
  await page.waitForFunction(
    () => (document.querySelector("video")?.readyState ?? 0) >= 1,
  )
  await page.evaluate(() => document.fonts.ready)
}

const clipTools = (page: Page) =>
  page.getByRole("toolbar", { name: "Edit tools" })
const boardTools = (page: Page) =>
  page.getByRole("toolbar", { name: "Scoreboard tools" })
const addScoreboard = (page: Page) =>
  clipTools(page).getByRole("button", { name: /^Add scoreboard/ })
const box = (page: Page) => page.getByTestId("overlay")
const bars = (page: Page) => page.getByTestId("overlay-bar")
const undoButton = (page: Page) => page.getByTitle("Undo (⌘Z)")
const layer = (page: Page) => page.getByTestId("overlay-layer")

/** The server's overlays, once the autosave has caught up. */
async function expectSaved(
  token: string,
  videoId: string,
  expected: Partial<TestOverlay>[],
) {
  await expect
    .poll(async () => (await reelOf(token, videoId)).edit.overlays, {
      timeout: SAVE_TIMEOUT,
    })
    .toEqual(expected.map((o) => expect.objectContaining(o)))
}
const savedOverlays = async (token: string, videoId: string) =>
  (await reelOf(token, videoId)).edit.overlays

/** An element's box in fractions of the video frame. */
const rectInFrame = (target: Locator) =>
  target.evaluate((element) => {
    const frame = document
      .querySelector("[data-testid='overlay-layer']")!
      .getBoundingClientRect()
    const r = element.getBoundingClientRect()
    return {
      left: (r.left - frame.left) / frame.width,
      right: (r.right - frame.left) / frame.width,
      top: (r.top - frame.top) / frame.height,
      bottom: (r.bottom - frame.top) / frame.height,
    }
  })

/** The playhead at reel time `t` (REORDERED at 6 px per second, 2 px between clips). */
async function playheadAt(page: Page, t: number) {
  const clip = Math.min(2, Math.floor(t / 12))
  await page.getByTestId("timeline").evaluate(
    (element, left) => {
      element.scrollLeft = left
    },
    Math.round(6 * t + 2 * clip),
  )
}

/** What the board in the editor shows: "games score server", or "none". */
async function previewBoard(page: Page) {
  const board = layer(page).getByTestId("scoreboard")
  return (await board.count()) > 0
    ? ((await board.getAttribute("data-board")) ?? "")
    : "none"
}

/** One finger: down at `from`, moved to `to` in steps, up there. */
async function swipe(page: Page, target: Locator, from: Point, to: Point) {
  await touch(page, "pointerdown", [{ id: 1, ...from }], target)
  for (let i = 1; i <= 8; i++)
    await touch(
      page,
      "pointermove",
      [
        {
          id: 1,
          x: from.x + ((to.x - from.x) * i) / 8,
          y: from.y + ((to.y - from.y) * i) / 8,
        },
      ],
      target,
    )
  await touch(page, "pointerup", [{ id: 1, ...to }], target)
}

// --- Adding it ---------------------------------------------------------------------

for (const theme of ["dark", "light"] as const) {
  test(`Add scoreboard: the whole reel, top-left, one per reel; no text to edit (${theme})`, async ({
    page,
  }) => {
    const { token, videoId } = await setUp(page, { theme })
    await addScoreboard(page).click()

    await expect(box(page)).toHaveAccessibleName("Scoreboard")
    await expect(box(page)).toHaveAttribute("data-selected", "true")
    await expect(boardTools(page).getByRole("button")).toHaveText([
      "Cut",
      "Delete",
      "Done",
    ])
    await expect(bars(page)).toHaveCount(1)
    await expect(bars(page)).toHaveAccessibleName("Scoreboard, 0:00 to 0:36")
    await expectSaved(token, videoId, [
      { type: "score", start: 0, end: 36, x: 0, y: 0, size: 0.03 },
    ])
    // Top-left, inside the safe margin (3% of the frame's height in 16:9)
    const frame = (await layer(page).boundingBox())!
    const placed = await rectInFrame(box(page))
    expect(placed.left).toBeCloseTo((0.03 * frame.height) / frame.width, 2)
    expect(placed.top).toBeCloseTo(0.03, 2)
    // The match's names; font size = size × the frame's height
    await expect(box(page)).toContainText("Britney & Mai")
    await expect(box(page)).toContainText("Ken & Joe")
    expect(
      await box(page).evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).fontSize),
      ),
    ).toBeCloseTo(0.03 * frame.height, 1)

    // A double tap doesn't type into it
    const { x, y } = await center(box(page))
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await expect(page.getByTestId("overlay-editor")).toHaveCount(0)

    // One per reel
    await boardTools(page).getByRole("button", { name: "Done" }).click()
    await expect(addScoreboard(page)).toBeDisabled()
    await undoButton(page).click()
    await expect(box(page)).toHaveCount(0)
    await expect(addScoreboard(page)).toBeEnabled()
  })
}

test("no scoreboard tool for a match that isn't scored", async ({ page }) => {
  const token = await logIn(page, "dark")
  const videoId = await uploadVideo(token, "rallies.webm", PLAYABLE_CLIP)
  cleanup = () => deleteVideo(token, videoId)
  await seedAnalysis(videoId, SEEDED_RALLIES)
  await createReel(token, videoId, {
    version: 6,
    segments: [{ id: "c1", start: 2.4, end: 5.6 }],
  })
  await openEdit(page, videoId)
  await expect(
    clipTools(page).getByRole("button", { name: "Text" }),
  ).toBeVisible()
  await expect(addScoreboard(page)).toHaveCount(0)
})

// --- Like text ----------------------------------------------------------------------

test("moves, resizes, trims, cuts and deletes like text; parts never overlap; undo", async ({
  page,
}) => {
  const { token, videoId } = await setUp(page, {
    overlays: [scoreOverlay({ x: 0.3, y: 0.3 })],
  })
  await tapOn(page, box(page))
  await expect(boardTools(page)).toBeVisible()

  // Move: to the frame's centre (snaps there)
  const frame = (await layer(page).boundingBox())!
  await swipe(page, box(page), await center(box(page)), {
    x: frame.x + frame.width / 2 + 4,
    y: frame.y + frame.height / 2 + 3,
  })
  await expectSaved(token, videoId, [{ id: "o1", x: 0.5, y: 0.5 }])

  // Resize by the corner: twice as far from the centre, twice the size
  const handle = page.getByTestId("overlay-resize")
  const middle = await center(box(page))
  const corner = await center(handle)
  await swipe(page, handle, corner, {
    x: corner.x + (corner.x - middle.x),
    y: corner.y + (corner.y - middle.y),
  })
  await expect
    .poll(async () => (await savedOverlays(token, videoId))[0]?.size, {
      timeout: SAVE_TIMEOUT,
    })
    .toBeCloseTo(0.06, 2)

  // Cut at 18 s of the reel: two parts, the second selected
  await playheadAt(page, 18)
  await boardTools(page)
    .getByRole("button", { name: "Cut the scoreboard at the playhead" })
    .click()
  await expect(bars(page)).toHaveCount(2)
  await expectSaved(token, videoId, [
    { id: "o1", type: "score", start: 0, end: 18 },
    { id: "o2", type: "score", start: 18, end: 36 },
  ])

  // Trim: the first part's end can't go past the second's start
  await bars(page)
    .nth(0)
    .evaluate((el) => (el as HTMLElement).click())
  await expect(bars(page).nth(0)).toHaveAttribute("aria-pressed", "true")
  const end = page.getByTestId("overlay-edge-end")
  await end.focus()
  await page.keyboard.press("Shift+ArrowLeft")
  await expectSaved(token, videoId, [
    { id: "o1", start: 0, end: 17 },
    { id: "o2", start: 18, end: 36 },
  ])
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight")
  await expectSaved(token, videoId, [
    { id: "o1", start: 0, end: 18 },
    { id: "o2", start: 18, end: 36 },
  ])

  // Delete the second part
  await bars(page)
    .nth(1)
    .evaluate((el) => (el as HTMLElement).click())
  await boardTools(page)
    .getByRole("button", { name: "Delete the scoreboard" })
    .click()
  await expect(bars(page)).toHaveCount(1)
  await expect(clipTools(page)).toBeVisible()
  await expectSaved(token, videoId, [{ id: "o1", start: 0, end: 18 }])

  // Undo, step by step: delete, the trims, cut, resize, move
  await undoButton(page).click()
  await expect(bars(page)).toHaveCount(2)
  await undoButton(page).click()
  await undoButton(page).click()
  await expectSaved(token, videoId, [
    { id: "o1", start: 0, end: 18 },
    { id: "o2", start: 18, end: 36 },
  ])
  await undoButton(page).click()
  await expect(bars(page)).toHaveCount(1)
  await undoButton(page).click()
  await undoButton(page).click()
  await expectSaved(token, videoId, [
    { id: "o1", start: 0, end: 36, x: 0.3, y: 0.3, size: 0.03 },
  ])
})

// --- The numbers ---------------------------------------------------------------------

/**
 * Reel times and what the board shows there ("games score server"): the score at the
 * source time under the playhead, during a rally the score going into it.
 */
const SAMPLES: [number, string][] = [
  [1, "0-0 3-1 near"], // source 89: after rally 4, before rally 5
  [5, "0-0 3-1 near"], // 93: during rally 5, the score going into it
  [11, "0-0 3-2 far"], // 99: after rally 5's end
  [13, "0-0 1-0 near"], // 29 (back in the match): after rally 1
  [17, "0-0 1-0 near"], // 33: during rally 2
  [23, "0-0 2-0 near"], // 39: after rally 2
  [25, "0-0 4-3 near"], // 149: after rally 7
  [35, "0-0 5-3 near"], // 159: after rally 8
]

for (const theme of ["dark", "light"] as const) {
  test(`the numbers follow the source time under the playhead, also in reordered clips (${theme})`, async ({
    page,
  }) => {
    await setUp(page, { theme, overlays: [scoreOverlay()] })
    for (const [t, expected] of SAMPLES) {
      await playheadAt(page, t)
      await expect
        .poll(() => previewBoard(page), { message: `reel ${t} s` })
        .toBe(expected)
    }
    // Who serves: the pink dot on that team's row
    await playheadAt(page, 11)
    await expect.poll(() => previewBoard(page)).toBe("0-0 3-2 far")
    await expect(
      layer(page).locator("[data-team='far'] .bg-highlight"),
    ).toHaveCount(1)
  })
}

test(
  "preview and export show the same numbers, where the preview shows the board",
  RENDER,
  async ({ page }, testInfo) => {
    test.skip(!hasFfmpeg(), "needs ffmpeg to read the exported MP4's frames")
    test.slow()
    // Over the test pattern's bright bars (its top-left corner is dark: the board's
    // panel would hardly change those pixels, and the comparison couldn't see it)
    const { token, videoId } = await setUp(page, {
      overlays: [scoreOverlay({ x: 0.45, y: 0.35 })],
    })

    // The preview at each sample
    const preview: string[] = []
    for (const [t] of SAMPLES) {
      await playheadAt(page, t)
      await expect.poll(() => previewBoard(page)).not.toBe("none")
      // Settled: the same twice in a row
      let last = ""
      await expect
        .poll(async () => {
          const now = await previewBoard(page)
          const same = now === last
          last = now
          return same
        })
        .toBe(true)
      preview.push(last)
    }
    await playheadAt(page, 13)
    await expect.poll(() => previewBoard(page)).toBe("0-0 1-0 near")
    const placed = await rectInFrame(layer(page).getByTestId("scoreboard"))

    // The export: the numbers it draws (the worker's own function), and the MP4
    const exportId = await startExport(token, videoId)
    await renderExport(exportId)
    const pieces = await exportScoreboard(exportId)
    const exported = SAMPLES.map(([t]) => {
      const piece = pieces.find((p) => t >= p.start && t < p.end)
      if (!piece) return "none"
      const b = piece.board
      return `${b.games_near}-${b.games_far} ${b.near}-${b.far} ${b.server ?? "-"}`
    })
    expect(exported).toEqual(preview)
    expect(pieces[0].board).toMatchObject({
      near_name: "Britney & Mai",
      far_name: "Ken & Joe",
    })

    // In the MP4: where the board is matches the preview (the same reel without it
    // differs only there) ...
    const withBoard = testInfo.outputPath("with-board.mp4")
    const without = testInfo.outputPath("without.mp4")
    await downloadExport(token, exportId, withBoard)
    await saveReelElsewhere(token, videoId, { overlays: [] })
    const plain = await startExport(token, videoId)
    await renderExport(plain)
    await downloadExport(token, plain, without)
    const drawn = changedBox(
      grabFrame(withBoard, 13, 1280, 720),
      grabFrame(without, 13, 1280, 720),
    )
    expect(drawn).toBeDefined()
    for (const side of ["left", "right", "top", "bottom"] as const)
      expect(Math.abs(drawn![side] - placed[side])).toBeLessThan(0.01)

    // ... and its numbers change exactly where the preview's do: the board's pixels
    // are the same at two samples with the same numbers (0% measured) and differ
    // otherwise (one changed digit: about 0.3% of the board)
    const crops = SAMPLES.map(([t]) =>
      crop(grabFrame(withBoard, t, 1280, 720), drawn!),
    )
    for (let i = 0; i < SAMPLES.length; i++)
      for (let j = i + 1; j < SAMPLES.length; j++) {
        const same = preview[i] === preview[j]
        expect(
          changedShare(crops[i], crops[j]),
          `reel ${SAMPLES[i][0]} s vs ${SAMPLES[j][0]} s (${same ? "same" : "different"} numbers)`,
        )[same ? "toBeLessThan" : "toBeGreaterThan"](0.001)
      }
  },
)

/** The pixels of a frame inside a box (fractions), inset 2 px from its edges. */
function crop(
  frame: Frame,
  box: { left: number; right: number; top: number; bottom: number },
): Frame {
  const x0 = Math.round(box.left * frame.width) + 2
  const x1 = Math.round(box.right * frame.width) - 2
  const y0 = Math.round(box.top * frame.height) + 2
  const y1 = Math.round(box.bottom * frame.height) - 2
  const width = x1 - x0
  const height = y1 - y0
  const rgb = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++)
    frame.rgb.copy(
      rgb,
      y * width * 3,
      ((y0 + y) * frame.width + x0) * 3,
      ((y0 + y) * frame.width + x1) * 3,
    )
  return { width, height, rgb }
}

/** The share of pixels that differ a lot (the board's digits, not video showing through). */
function changedShare(a: Frame, b: Frame) {
  let changed = 0
  for (let i = 0; i < a.rgb.length; i += 3) {
    const d = Math.max(
      Math.abs(a.rgb[i] - b.rgb[i]),
      Math.abs(a.rgb[i + 1] - b.rgb[i + 1]),
      Math.abs(a.rgb[i + 2] - b.rgb[i + 2]),
    )
    if (d > 100) changed++
  }
  return changed / (a.rgb.length / 3)
}
