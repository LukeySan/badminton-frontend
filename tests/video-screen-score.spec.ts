import { expect, type Page, test } from "@playwright/test"
import { apiFetch } from "./utils/http"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"
import {
  answerScore,
  apiToken,
  deleteVideo,
  LONG_MATCH_CLIP,
  MATCH_CLIP,
  type MatchFields,
  patchVideo,
  readRallies,
  readScore,
  readVideo,
  SHORT_CLIP,
  seedAnalysis,
  seedScoreMatch,
  THREE_GAMES_CLIP,
  uploadVideo,
} from "./utils/videos"

// Automatic scoring (doubles), designs docs/design/Score*.dc.html: the upload's match
// settings (singles can't be scored yet), the confirm step (the match's first and
// last rally, Change), the quick check (one question at a time, Back, skip), the
// scored view (games, chips, flipping a point, points to check), the scoreboard on
// the video and its switch, and "Add the score?".
//
// Scored matches come from the backend's development-only fixture (a doubles match
// with known winners and the serve evidence a perfect read gives); the real decoder
// scores them. Phone width with touch; the iphone project runs it in WebKit.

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

const NAMES = { near_name: "Britney & Mai", far_name: "Ken & Joe" }
const DOUBLES: MatchFields = {
  match_type: "doubles",
  track_score: true,
  ...NAMES,
}
/** 12 points: 7-4 after 11; the last (Ken & Joe's) has no next serve to show it. */
const W: ("near" | "far" | null)[] = [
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

type Theme = "dark" | "light"

async function logIn(page: Page, theme: Theme = "dark") {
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

/**
 * A logged-in user with a doubles match on the 5 min clip (a rally every 20 s from
 * 10 s, 8 s long): `seed` gives the winners and fixture options. `bounds`: confirm
 * the match's first and last rally (all of them) through the API.
 */
async function setUp(
  page: Page,
  {
    theme = "dark",
    match = DOUBLES,
    winners = W,
    extra = {},
    bounds = false,
    clip = MATCH_CLIP,
  }: {
    theme?: Theme
    match?: MatchFields
    winners?: ("near" | "far" | null)[]
    extra?: Parameters<typeof seedScoreMatch>[2]
    bounds?: boolean
    /** A whole game and more: LONG_MATCH_CLIP. */
    clip?: string
  } = {},
) {
  const token = await logIn(page, theme)
  const videoId = await uploadVideo(token, "doubles.webm", clip, match)
  cleanup = () => deleteVideo(token, videoId)
  await seedScoreMatch(videoId, winners, extra)
  const rallies = await readRallies(token, videoId)
  if (bounds)
    await patchVideo(token, videoId, {
      match_start_rally_id: rallies[0].id,
      match_end_rally_id: rallies[rallies.length - 1].id,
    })
  return { token, videoId, rallies }
}

/** A scored match with nothing left to answer (the last point given to `last`). */
async function scoredMatch(
  page: Page,
  options: { theme?: Theme; extra?: { blind?: number[] } } = {},
) {
  const setup = await setUp(page, { ...options, bounds: true })
  const last = setup.rallies[setup.rallies.length - 1]
  await answerScore(setup.token, setup.videoId, [
    { kind: "last_point", rally_id: last.id, answer: "far" },
  ])
  await openVideo(page, setup.videoId)
  return setup
}

async function openVideo(page: Page, videoId: string) {
  await page.goto(`/videos/${videoId}`)
  await expect(page.getByRole("list", { name: "Rallies" })).toBeVisible()
  await page.waitForFunction(
    () => (document.querySelector("video")?.readyState ?? 0) >= 1,
  )
}

const row = (page: Page, n: number) => page.locator(`[data-number="${n}"]`)
const chip = (page: Page, n: number) => row(page, n).getByTestId("score-chip")
const card = (page: Page, testId: string) => page.getByTestId(testId)

/** Every scored row shows the API's score: a chip with it, or "No point". */
async function expectRowsMatch(page: Page, token: string, videoId: string) {
  const score = await readScore(token, videoId)
  for (const rally of score.rallies) {
    if (rally.counts)
      await expect(chip(page, rally.number)).toHaveText(
        new RegExp(`^${rally.score.near}-${rally.score.far}`),
      )
    else await expect(chip(page, rally.number)).toContainText("No point")
  }
}

/** Puts the paused video at `t` and waits until it's there. */
const seekTo = (page: Page, t: number) =>
  page.evaluate(
    (seconds) =>
      new Promise<void>((resolve) => {
        const video = document.querySelector("video")!
        video.pause()
        if (Math.abs(video.currentTime - seconds) < 1e-3 && !video.seeking) {
          resolve()
          return
        }
        video.addEventListener("seeked", () => resolve(), { once: true })
        window.setTimeout(resolve, 3000)
        video.currentTime = seconds
      }),
    t,
  )

// --- Upload: the match -------------------------------------------------------------

for (const theme of ["dark", "light"] as const) {
  test(`upload: singles can't be scored yet; doubles sends the names and first server (${theme})`, async ({
    page,
  }) => {
    const token = await logIn(page, theme)
    await page.goto("/upload")
    await page.getByTestId("video-file-input").setInputFiles(SHORT_CLIP)
    const settings = page.getByRole("group", { name: "The match" })
    const track = settings.getByRole("switch", { name: "Track the score" })
    // Doubles with scoring on to start with
    await expect(settings.getByRole("radio", { name: "Doubles" })).toBeChecked()
    await expect(track).toBeChecked()

    await settings.getByText("Singles", { exact: true }).click()
    await expect(track).not.toBeChecked()
    await expect(track).toBeDisabled()
    await expect(
      settings.getByText("Score tracking for singles is coming soon."),
    ).toBeVisible()
    await expect(
      settings.getByRole("textbox", { name: "Far side" }),
    ).toHaveCount(0)

    await settings.getByText("Doubles", { exact: true }).click()
    await expect(track).toBeEnabled()
    await expect(track).toBeChecked()
    await settings
      .getByLabel("Near side at the start (closest to the camera)")
      .fill("Britney & Mai")
    await settings.getByRole("textbox", { name: "Far side" }).fill("Ken & Joe")
    // Who served first is in "More details" (collapsed)
    await settings.getByRole("button", { name: /^More details/ }).click()
    await settings.getByText("Near side", { exact: true }).click()
    await expect(
      settings.getByRole("radio", { name: "Near side" }),
    ).toBeChecked()

    const uploaded = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/videos/") && r.request().method() === "POST",
    )
    await page.getByRole("button", { name: "Upload" }).click()
    const { id } = (await (await uploaded).json()) as { id: string }
    cleanup = () => deleteVideo(token, id)
    await page.waitForURL(`/videos/${id}/court`)
    expect(await readVideo(token, id)).toMatchObject({
      match_type: "doubles",
      track_score: true,
      near_name: "Britney & Mai",
      far_name: "Ken & Joe",
      first_server: "near",
      score_status: "needs_bounds",
    })
  })
}

test("upload: a singles match goes up without scoring", async ({ page }) => {
  const token = await logIn(page)
  await page.goto("/upload")
  await page.getByTestId("video-file-input").setInputFiles(SHORT_CLIP)
  await page
    .getByRole("group", { name: "The match" })
    .getByText("Singles", { exact: true })
    .click()
  const uploaded = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/videos/") && r.request().method() === "POST",
  )
  await page.getByRole("button", { name: "Upload" }).click()
  const { id } = (await (await uploaded).json()) as { id: string }
  cleanup = () => deleteVideo(token, id)
  await page.waitForURL(`/videos/${id}/court`)
  expect(await readVideo(token, id)).toMatchObject({
    match_type: "singles",
    track_score: false,
    score_status: "off",
  })
})

// --- Confirm the match ------------------------------------------------------------

for (const theme of ["dark", "light"] as const) {
  test(`confirm: the match's first and last rally, Change with Start / End (${theme})`, async ({
    page,
  }) => {
    const { token, videoId, rallies } = await setUp(page, { theme })
    await openVideo(page, videoId)
    const confirm = card(page, "confirm-match")
    await expect(confirm).toContainText(
      "The match starts at rally 1 and ends at rally 12. Right?",
    )
    await expect(page.getByTestId("list-divider").first()).toHaveText(
      "Match starts",
    )

    await confirm.getByRole("button", { name: "Change" }).click()
    await expect(confirm).toContainText(
      "Tap Start on the first real rally and End on the last.",
    )
    // No fix menu while picking
    await expect(page.getByRole("button", { name: "Fix rally 2" })).toHaveCount(
      0,
    )
    await page
      .getByRole("button", { name: "The match starts at rally 2" })
      .click()
    await page
      .getByRole("button", { name: "The match ends at rally 11" })
      .click()
    await confirm.getByRole("button", { name: "Done" }).click()
    await expect(confirm).toContainText(
      "The match starts at rally 2 and ends at rally 11. Right?",
    )
    // Outside the match: faded, with what it was
    await expect(row(page, 1)).toContainText("Warm-up")
    await expect(row(page, 12)).toContainText("After match")
    await expect(row(page, 2).getByTestId("list-divider")).toHaveText(
      "Match starts",
    )

    // Looks right: saved, then the quick check (who won the last point?)
    await confirm.getByRole("button", { name: "Looks right" }).click()
    await page.waitForURL(`/videos/${videoId}/check`)
    expect(await readVideo(token, videoId)).toMatchObject({
      match_start_rally_id: rallies[1].id,
      match_end_rally_id: rallies[10].id,
      score_status: "needs_check",
    })
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(
      "Who won the last point?",
    )
  })
}

// --- The quick check ----------------------------------------------------------------

test("quick check: one question at a time, Back, Not sure skip, then the score", async ({
  page,
}) => {
  // A point with no chapter (before rally 4), a rally that isn't a point (6), a
  // 1-second rally (10), and the last point
  const { token, videoId, rallies } = await setUp(page, {
    winners: [...W.slice(0, 6), null, ...W.slice(6)],
    extra: { hidden: [3], short: [10] },
    bounds: true,
  })
  await openVideo(page, videoId)
  const questionsCard = card(page, "score-questions")
  await expect(questionsCard).toContainText("4 questions left")
  await questionsCard.getByRole("button", { name: "Answer them" }).click()
  await page.waitForURL(`/videos/${videoId}/check`)

  const progress = page.getByTestId("check-progress")
  const question = page.getByRole("region", { name: "Question" })
  const heading = question.getByRole("heading", { level: 2 })
  await expect(progress).toHaveText("1 of 4 · about 40 seconds left")
  await expect(question).toContainText("Missed a point?")
  await expect(heading).toHaveText("Was there a point we missed here?")
  await expect(question).toContainText("32-second gap with two serve set-ups")
  await expect(page.getByText("Between rally 3 and 4")).toBeVisible()
  await expect(page.getByText(/^Looping/)).toBeVisible()
  // The gap, marked on the match bar
  await expect(page.getByTestId("match-bar-window")).toBeVisible()

  await question.getByRole("button", { name: /^Yes, a point/ }).click()
  await expect(progress).toHaveText(/^2 of \d+/)
  await expect(heading).toHaveText("Was this a real point?")
  // Back: the answer given is shown
  await question.getByRole("button", { name: "Back" }).click()
  await expect(progress).toHaveText(/^1 of \d+/)
  await expect(
    question.getByRole("button", { name: /^Yes, a point/ }),
  ).toHaveAttribute("aria-pressed", "true")
  await question.getByRole("button", { name: /^Yes, a point/ }).click()

  // Not sure about rally 6: skipped, it stays open
  await expect(page.getByText("Rally 6", { exact: true })).toBeVisible() // on the video
  await question.getByRole("button", { name: "Not sure, skip" }).click()
  await expect(question).toContainText("Only 1.0 seconds long")
  await question.getByRole("button", { name: /^Not a point/ }).click()
  await expect(heading).toHaveText("Who won the last point?")
  await question.getByRole("button", { name: /^Britney & Mai/ }).click()

  await expect(
    page.getByRole("heading", { name: "Rallies checked" }),
  ).toBeVisible()
  await expect(page.getByText(/You answered 3 of \d+/)).toBeVisible()
  await page.getByRole("link", { name: "See the score" }).click()
  await page.waitForURL(`/videos/${videoId}`)
  // The skipped one is still open
  await expect(card(page, "score-questions")).toContainText("1 question left")
  await expect
    .poll(async () => {
      const score = await readScore(token, videoId)
      const by = (n: number) => score.rallies.find((r) => r.number === n)
      return [
        score.questions,
        by(10)?.counts,
        by(12)?.winner,
        by(12)?.decided_by,
      ]
    })
    .toEqual([1, false, "near", "user"])
  expect(rallies).toHaveLength(12)
})

/** Game 1 to Britney & Mai 21-15 (36 points), then 8 points of game 2. */
const TWO_GAMES: ("near" | "far")[] = [
  ...Array.from({ length: 15 }, () => ["near", "far"] as const).flat(),
  ...Array.from({ length: 6 }, () => "near" as const),
  ...(["far", "far", "near", "far", "near", "near", "far", "near"] as const),
]

for (const theme of ["dark", "light"] as const) {
  test(`quick check: did they switch ends after game 1? Side hints name the game (${theme})`, async ({
    page,
  }) => {
    // Nobody changed ends after game 1: the serves don't settle it, so it's asked
    const { token, videoId } = await setUp(page, {
      theme,
      winners: TWO_GAMES,
      extra: { stays: ["after_game_1"] },
      bounds: true,
      clip: LONG_MATCH_CLIP,
    })
    await page.goto(`/videos/${videoId}/check`)
    const question = page.getByRole("region", { name: "Question" })
    const heading = question.getByRole("heading", { level: 2 })
    await expect(heading).toHaveText(
      "Did the players switch ends after game 1?",
    )
    await expect(question).toContainText("Switched ends?")
    await expect(question).toContainText(
      "Players often stay put after game 1, and the serves don't settle it",
    )
    await expect(
      page.getByText("Start of game 2", { exact: true }),
    ).toBeVisible()
    // Each answer says who'd be nearest the camera in game 2
    const yes = question.getByRole("button", { name: /^Yes, they switched/ })
    const no = question.getByRole("button", { name: /^No, same ends/ })
    await expect(yes).toContainText("Ken & Joe on the near side in game 2")
    await expect(no).toContainText("Britney & Mai on the near side in game 2")
    await no.click()

    // The last point (game 2): each team with the side it's on in that game
    await expect(heading).toHaveText("Who won the last point?")
    await expect(
      question.getByRole("button", { name: /^Britney & Mai/ }),
    ).toContainText("Near side in game 2")
    await expect(
      question.getByRole("button", { name: /^Ken & Joe/ }),
    ).toContainText("Far side in game 2")
    await question.getByRole("button", { name: /^Britney & Mai/ }).click()
    await expect(
      page.getByRole("heading", { name: "Rallies checked" }),
    ).toBeVisible()
    await expect
      .poll(async () => {
        const response = await apiFetch(
          `${process.env.VITE_API_URL}/api/v1/videos/${videoId}/score`,
          { headers: { Authorization: `Bearer ${token}` } },
        )
        return ((await response.json()) as { end_changes: unknown[] })
          .end_changes
      })
      .toEqual([
        expect.objectContaining({
          change: "after_game_1",
          switched: false,
          decided_by: "user",
        }),
      ])

    // The list: who's near the camera in each game
    await page.getByRole("link", { name: "See the score" }).click()
    await page.waitForURL(`/videos/${videoId}`)
    const dividers = page.getByTestId("list-divider")
    await expect(dividers.filter({ hasText: /^Game 1/ })).toHaveText(
      "Game 1 · Britney & Mai on the near side",
    )
    await expect(dividers.filter({ hasText: /^Game 2/ })).toHaveText(
      "Game 2 · Britney & Mai on the near side",
    )
  })
}

// --- Match facts: switch ends, games, final scores ----------------------------------

/** A game the winner takes 21-loser, the points alternating at first (the backend's). */
const game = (winner: "near" | "far", loser: number): ("near" | "far")[] => {
  const other = winner === "near" ? "far" : "near"
  return [
    ...Array.from({ length: loser }, () => [winner, other] as const).flat(),
    ...Array.from({ length: 21 - loser }, () => winner),
  ]
}
/** 21-12 to Britney & Mai, 9-21, 21-14 (98 points): the serves can tell sides apart. */
const THREE_GAMES = [
  ...game("near", 12),
  ...game("far", 9),
  ...game("near", 14),
]

/** GET /videos/{id}/score: what the facts tests look at. */
async function scoreFacts(token: string, videoId: string) {
  const response = await apiFetch(
    `${process.env.VITE_API_URL}/api/v1/videos/${videoId}/score`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  return (await response.json()) as {
    facts: "none" | "used" | "ignored"
    end_changes: { change: string; switched: boolean; decided_by: string }[]
  }
}
/** "Not sure, skip" until the question is `text` (the check asks in match order). */
async function skipTo(page: Page, text: string) {
  const question = page.getByRole("region", { name: "Question" })
  const heading = question.getByRole("heading", { level: 2 })
  await expect(heading).toBeVisible()
  for (let i = 0; i < 20 && (await heading.textContent()) !== text; i++) {
    const before = await page.getByTestId("check-progress").textContent()
    await question.getByRole("button", { name: "Not sure, skip" }).click()
    await expect(page.getByTestId("check-progress")).not.toHaveText(
      before ?? "",
    )
  }
  await expect(heading).toHaveText(text)
}

const openQuestions = async (token: string, videoId: string) =>
  (
    (await (
      await apiFetch(
        `${process.env.VITE_API_URL}/api/v1/videos/${videoId}/score/questions`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
    ).json()) as { data: { kind: string; reason: string }[] }
  ).data

for (const theme of ["dark", "light"] as const) {
  test(`upload: switch ends and more details (games, final scores, first server) are saved (${theme})`, async ({
    page,
  }) => {
    const token = await logIn(page, theme)
    await page.goto("/upload")
    await page.getByTestId("video-file-input").setInputFiles(SHORT_CLIP)
    const settings = page.getByRole("group", { name: "The match" })
    const switchEnds = settings.getByRole("radiogroup", {
      name: "Do you switch ends between games?",
    })
    // Not sure to start with; only with scoring on (doubles)
    await expect(
      switchEnds.getByRole("radio", { name: "Not sure" }),
    ).toBeChecked()
    await settings.getByText("Singles", { exact: true }).click()
    await expect(switchEnds).toHaveCount(0)
    await settings.getByText("Doubles", { exact: true }).click()
    await switchEnds.getByText("No", { exact: true }).click()

    // More details: collapsed until opened
    const more = settings.getByRole("button", { name: /^More details/ })
    await expect(more).toHaveAttribute("aria-expanded", "false")
    await expect(settings.getByText("Games in the video")).toHaveCount(0)
    await more.click()
    await settings
      .getByRole("radiogroup", { name: "Games in the video" })
      .getByText("2", { exact: true })
      .click()
    await expect(page.getByTestId("final-score-3")).toHaveCount(0)
    await settings.getByLabel("Game 1: Side A's points").fill("21")
    await settings.getByLabel("Game 1: Side B's points").fill("20")
    // Not a final score: said, and Upload waits
    await expect(settings.getByRole("alert")).toContainText(
      "Game 1: 21-20 isn't a final score",
    )
    await expect(page.getByRole("button", { name: "Upload" })).toBeDisabled()
    await settings.getByLabel("Game 1: Side B's points").fill("15")
    await expect(settings.getByRole("alert")).toHaveCount(0)
    // The last game: didn't finish
    await page.getByTestId("final-score-2").getByText("Didn't finish").click()
    await expect(settings.getByLabel("Game 2: Side A's points")).toBeDisabled()
    await settings
      .getByRole("radiogroup", { name: "Who served first?" })
      .getByText("Far side", { exact: true })
      .click()

    const uploaded = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/videos/") && r.request().method() === "POST",
    )
    await page.getByRole("button", { name: "Upload" }).click()
    const { id } = (await (await uploaded).json()) as { id: string }
    cleanup = () => deleteVideo(token, id)
    await page.waitForURL(`/videos/${id}/court`)
    expect(await readVideo(token, id)).toMatchObject({
      first_server: "far",
      players_switch_ends: "no",
      games_played: 2,
      final_scores: [
        { finished: true, near: 21, far: 15 },
        { finished: false },
      ],
    })
  })
}

test('confirm step: "Yes, we switch ends" decides every end change; no question when the serves agree', async ({
  page,
}) => {
  const { token, videoId } = await setUp(page, {
    winners: TWO_GAMES,
    clip: LONG_MATCH_CLIP,
  })
  await openVideo(page, videoId)
  const confirm = card(page, "confirm-match")
  await confirm
    .getByRole("radiogroup", { name: "Do you switch ends between games?" })
    .getByText("Yes", { exact: true })
    .click()
  await confirm.getByRole("button", { name: /^More details/ }).click()
  await confirm
    .getByRole("radiogroup", { name: "Games in the video" })
    .getByText("2", { exact: true })
    .click()
  await confirm.getByLabel("Game 1: Britney & Mai's points").fill("21")
  await confirm.getByLabel("Game 1: Ken & Joe's points").fill("15")
  await confirm.getByRole("button", { name: "Looks right" }).click()
  await page.waitForURL(`/videos/${videoId}/check`)
  expect(await readVideo(token, videoId)).toMatchObject({
    players_switch_ends: "yes",
    games_played: 2,
    final_scores: [{ finished: true, near: 21, far: 15 }],
  })
  const score = await scoreFacts(token, videoId)
  expect(score.facts).toBe("used")
  expect(score.end_changes).toEqual([
    expect.objectContaining({
      change: "after_game_1",
      switched: true,
      decided_by: "setting",
    }),
  ])
  expect((await openQuestions(token, videoId)).map((q) => q.kind)).toEqual([
    "last_point",
  ])
})

test('"No, we don\'t switch": the setting decides it (the serves agree: they stayed)', async ({
  page,
}) => {
  const { token, videoId } = await setUp(page, {
    winners: TWO_GAMES,
    extra: { stays: ["after_game_1"] },
    bounds: true,
    clip: LONG_MATCH_CLIP,
  })
  await patchVideo(token, videoId, { players_switch_ends: "no" })
  const score = await scoreFacts(token, videoId)
  expect(score.end_changes).toEqual([
    expect.objectContaining({ switched: false, decided_by: "setting" }),
  ])
  // Unlike "Not sure" (the decoder asked), nothing to ask about the ends
  expect(
    (await openQuestions(token, videoId)).some(
      (q) => q.kind === "switched_ends",
    ),
  ).toBe(false)
})

for (const theme of ["dark", "light"] as const) {
  test(`the serves disagree with "we switch ends": asked, and the answer overrides the setting (${theme})`, async ({
    page,
  }) => {
    // They said they switch, but they never did: after game 1 the serves are
    // sure enough to ask (the backend's test_facts)
    const { token, videoId } = await setUp(page, {
      theme,
      winners: THREE_GAMES,
      extra: { stays: ["after_game_1", "after_game_2", "game_3_at_11"] },
      bounds: true,
      clip: THREE_GAMES_CLIP,
    })
    await patchVideo(token, videoId, { players_switch_ends: "yes" })
    await page.goto(`/videos/${videoId}/check`)
    const question = page.getByRole("region", { name: "Question" })
    await skipTo(page, "Did the players switch ends after game 1?")
    await expect(question).toContainText(
      "You said you switch ends, but the serves say you stayed after game 1",
    )
    await question.getByRole("button", { name: /^No, same ends/ }).click()
    await expect(question.getByRole("heading", { level: 2 })).not.toHaveText(
      "Did the players switch ends after game 1?",
    )
    // That end change: the answer; the others: still the setting ("yes")
    await expect
      .poll(async () => (await scoreFacts(token, videoId)).end_changes)
      .toEqual([
        expect.objectContaining({
          change: "after_game_1",
          switched: false,
          decided_by: "user",
        }),
        expect.objectContaining({
          change: "after_game_2",
          decided_by: "setting",
        }),
        expect.objectContaining({
          change: "game_3_at_11",
          decided_by: "setting",
        }),
      ])
    expect((await readVideo(token, videoId)).players_switch_ends).toBe("yes")
  })
}

test("final scores no score fits: asked; Remove them, or Fix them in the match details", async ({
  page,
}) => {
  // Game 1 was 21-15 to Britney & Mai; 30-29 can't be (59 points: the video has 44)
  const { token, videoId } = await setUp(page, {
    winners: TWO_GAMES,
    bounds: true,
    clip: LONG_MATCH_CLIP,
  })
  await patchVideo(token, videoId, {
    games_played: 2,
    final_scores: [{ near: 30, far: 29 }],
  })
  expect((await scoreFacts(token, videoId)).facts).toBe("ignored")
  await page.goto(`/videos/${videoId}/check`)
  const question = page.getByRole("region", { name: "Question" })
  const heading = question.getByRole("heading", { level: 2 })
  await expect(heading).toContainText("final scores you entered")
  await expect(question).toContainText(
    "The score doesn't add up with the final scores you entered",
  )

  // Fix them: the details, with what was entered
  await question.getByRole("button", { name: /^Fix them/ }).click()
  const dialog = page.getByRole("dialog", { name: "Match details" })
  await expect(dialog.getByLabel("Game 1: Britney & Mai's points")).toHaveValue(
    "30",
  )
  await dialog.getByLabel("Game 1: Britney & Mai's points").fill("21")
  await dialog.getByLabel("Game 1: Ken & Joe's points").fill("15")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  // On to the next question
  await expect(heading).not.toContainText("final scores you entered")
  await expect
    .poll(async () => (await scoreFacts(token, videoId)).facts)
    .toBe("used")

  // Wrong again, then Remove them: scored from the serves only
  await patchVideo(token, videoId, { final_scores: [{ near: 30, far: 29 }] })
  await page.goto(`/videos/${videoId}/check`)
  await question.getByRole("button", { name: /^Remove them/ }).click()
  await expect
    .poll(async () => {
      const video = await readVideo(token, videoId)
      return [video.games_played, video.final_scores]
    })
    .toEqual([null, null])
  expect((await scoreFacts(token, videoId)).facts).toBe("none")
})

// --- The scored view ------------------------------------------------------------------

for (const theme of ["dark", "light"] as const) {
  test(`scored: games, a chip per point; flip one and everything after follows; points to check (${theme})`, async ({
    page,
  }) => {
    // Rallies 5 and 9's serves weren't seen: points 4 and 8 are unsure
    const { token, videoId } = await scoredMatch(page, {
      theme,
      extra: { blind: [5, 9] },
    })
    await expect(page.getByTestId("list-divider").first()).toHaveText(
      "Match starts",
    )
    await expect(row(page, 1).getByText("Game 1")).toBeVisible()
    await expect(chip(page, 2)).toHaveText("2-0")
    await expect(chip(page, 2)).toHaveAccessibleName(
      "Rally 2: point to Britney & Mai, 2 to 0. Tap to give it to Ken & Joe",
    )
    await expect(chip(page, 12)).toHaveText("7-5")
    // Not sure: dashed, "Check", and a card counting them
    await expect(chip(page, 4)).toHaveAttribute("data-unsure", "true")
    await expect(chip(page, 4)).toContainText("Check")
    await expect(card(page, "score-check")).toContainText("2 points to check")

    // Flip point 2: it goes to Ken & Joe, the scores after it follow
    // (A tap that waits for the list to settle: the cards above it load in)
    await chip(page, 2).tap()
    await expect(chip(page, 2)).toHaveText("1-1")
    await expect
      .poll(async () => {
        const r = (await readScore(token, videoId)).rallies[1]
        return [r.winner, r.decided_by]
      })
      .toEqual(["far", "user"])
    // Everything after it is re-decoded: every row shows the new score
    await expectRowsMatch(page, token, videoId)

    // Flip an unsure one: decided by the user, so no longer "Check"; the card
    // counts the points still unsure (the decoder's, after both flips)
    const unsureNumbers = async () =>
      (await readScore(token, videoId)).rallies
        .filter((r) => r.unsure && r.decided_by === "decoder")
        .map((r) => r.number)
    const [first] = await unsureNumbers()
    await chip(page, first).tap()
    await expect(chip(page, first)).not.toHaveAttribute("data-unsure", "true")
    await expect
      .poll(async () => (await unsureNumbers()).includes(first))
      .toBe(false)
    const left = await unsureNumbers()
    if (left.length > 0) {
      await expect(card(page, "score-check")).toContainText(
        `${left.length} ${left.length === 1 ? "point" : "points"} to check`,
      )
      // "They're fine": the decoder's answer for the rest
      await card(page, "score-check")
        .getByRole("button", { name: /fine$/ })
        .click()
    }
    await expect(card(page, "score-check")).toHaveCount(0)
    await expect.poll(unsureNumbers).toEqual([])
    await expect(page.locator("[data-unsure]")).toHaveCount(0)
  })
}

for (const theme of ["dark", "light"] as const) {
  test(`scoreboard on the video follows the playhead; the live score in the header; the switch (${theme})`, async ({
    page,
  }) => {
    await scoredMatch(page, { theme })
    const scoreboard = page.getByTestId("scoreboard")
    // Before the match's first rally: no board (like the export); 0-0 in the header
    await expect(page.getByTestId("live-score")).toHaveText(
      "Game 1 · Britney & Mai 0, Ken & Joe 0",
    )
    await expect(scoreboard).toHaveCount(0)
    // During the first rally: 0-0
    await seekTo(page, 12)
    await expect(scoreboard).toHaveAttribute("data-board", "0-0 0-0 near")
    // After rally 3 (it ends at 58 s): 2-1, Ken & Joe serving
    await seekTo(page, 60)
    await expect(page.getByTestId("live-score")).toHaveText(
      "Game 1 · Britney & Mai 2, Ken & Joe 1",
    )
    await expect(scoreboard).toHaveAccessibleName(
      "Scoreboard. Britney & Mai: 0 games, 2 points. Ken & Joe: 0 games, 1 point, serving",
    )
    // During rally 4 (70-78 s): still the score going into it
    await seekTo(page, 72)
    await expect(page.getByTestId("live-score")).toHaveText(
      "Game 1 · Britney & Mai 2, Ken & Joe 1",
    )
    // The rally badge's corner: the board instead
    await expect(page.getByText(/^Rally \d+ of \d+$/)).toHaveCount(0)

    // The switch hides it (the rally badge comes back), and is remembered
    const toggle = page.getByRole("button", { name: "Scoreboard" })
    await expect(toggle).toHaveAttribute("aria-pressed", "true")
    await toggle.click()
    await expect(scoreboard).toHaveCount(0)
    await expect(toggle).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByText("Rally 4 of 12")).toBeVisible()
    await page.reload()
    await expect(page.getByRole("list", { name: "Rallies" })).toBeVisible()
    await expect(
      page.getByRole("button", { name: "Scoreboard" }),
    ).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByTestId("scoreboard")).toHaveCount(0)
    await page.getByRole("button", { name: "Scoreboard" }).click()
    await page.waitForFunction(
      () => (document.querySelector("video")?.readyState ?? 0) >= 1,
    )
    await seekTo(page, 60)
    await expect(page.getByTestId("scoreboard")).toBeVisible()
  })
}

test("a rally fix refreshes the score", async ({ page }) => {
  const { token, videoId } = await scoredMatch(page)
  await expect(chip(page, 12)).toHaveText("7-5")
  // Rally 3 wasn't a rally: one point fewer
  await page.getByRole("button", { name: "Fix rally 3" }).click()
  await page.getByRole("menuitem", { name: "Not a rally, delete it" }).click()
  await expect(page.locator("[data-number]")).toHaveCount(11)
  await expect
    .poll(async () => (await readScore(token, videoId)).rallies.length)
    .toBe(11)
  await expect(chip(page, 11)).toHaveText("6-5")
})

// --- Adding the score later --------------------------------------------------------

test('"Add the score?" on doubles without scoring leads to the confirm step', async ({
  page,
}) => {
  const token = await logIn(page)
  const videoId = await uploadVideo(token, "doubles.webm", MATCH_CLIP, {
    match_type: "doubles",
  })
  cleanup = () => deleteVideo(token, videoId)
  await seedScoreMatch(videoId, W)
  await openVideo(page, videoId)
  const add = card(page, "add-score")
  await expect(add).toContainText("Add the score?")
  await add.getByRole("button", { name: "Add score" }).click()
  await expect(card(page, "confirm-match")).toContainText(
    "The match starts at rally 1 and ends at rally 12. Right?",
  )
  await expect
    .poll(async () => (await readVideo(token, videoId)).track_score)
    .toBe(true)
})

test('"Add the score?" can be put off, and never shows for singles', async ({
  page,
}) => {
  const token = await logIn(page)
  const doubles = await uploadVideo(token, "doubles.webm", MATCH_CLIP, {
    match_type: "doubles",
  })
  const singles = await uploadVideo(token, "singles.webm", MATCH_CLIP, {
    match_type: "singles",
  })
  cleanup = async () => {
    await deleteVideo(token, doubles)
    await deleteVideo(token, singles)
  }
  await seedAnalysis(doubles, [
    [10, 18],
    [30, 38],
  ])
  await seedAnalysis(singles, [
    [10, 18],
    [30, 38],
  ])

  await openVideo(page, doubles)
  await card(page, "add-score").getByRole("button", { name: "Not now" }).click()
  await expect(card(page, "add-score")).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("list", { name: "Rallies" })).toBeVisible()
  await expect(card(page, "add-score")).toHaveCount(0)

  await openVideo(page, singles)
  await expect(page.getByRole("list", { name: "Rallies" })).toBeVisible()
  await expect(card(page, "add-score")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Scoreboard" })).toHaveCount(0)
})
