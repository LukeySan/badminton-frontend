import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { apiFetch, FFMPEG_TIMEOUT_MS, RENDER_TIMEOUT_MS } from "./http"

// Talks to the backend directly to set up and clean up test videos (faster and
// steadier than uploading through the UI, which upload tests would cover).

const API = `${process.env.VITE_API_URL}/api/v1`
const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures",
)
/** 2 s, 320×180, H.264, 9 KB: for uploads that are never played. */
export const SHORT_CLIP = path.join(FIXTURES, "short-clip.mp4")
/** 12 s, 320×180, VP8 WebM: plays in every test browser (Playwright's own Chromium
 *  has no H.264). For tests that need playback. */
export const PLAYABLE_CLIP = path.join(FIXTURES, "rally-clip.webm")

export async function apiToken(email: string, password: string) {
  const response = await apiFetch(`${API}/login/access-token`, {
    method: "POST",
    body: new URLSearchParams({ username: email, password }),
  })
  if (!response.ok) throw new Error(`Login failed: ${response.status}`)
  return ((await response.json()) as { access_token: string }).access_token
}

/** 5 min, 320×180, 2 fps VP8 WebM: room for a scored match (a rally every 20 s). */
export const MATCH_CLIP = path.join(FIXTURES, "match-5min.webm")
/** 15 min of colour bars, 1 fps (72 KB): room for a whole game and the next (45 rallies). */
export const LONG_MATCH_CLIP = path.join(FIXTURES, "match-15min.webm")
/** 35 min of colour bars, 1 fps: room for three whole games (98 rallies). */
export const THREE_GAMES_CLIP = path.join(FIXTURES, "match-35min.webm")

/** The upload form's match fields (scoring needs doubles). */
export type MatchFields = {
  match_type?: "singles" | "doubles" | "unknown"
  track_score?: boolean
  near_name?: string
  far_name?: string
  first_server?: "near" | "far" | "unknown"
}

/** Uploads the fixture clip under `filename`; returns the new video's id. */
export async function uploadVideo(
  token: string,
  filename: string,
  fixture = SHORT_CLIP,
  match: MatchFields = {},
) {
  const body = new FormData()
  const type = fixture.endsWith(".webm") ? "video/webm" : "video/mp4"
  body.append("file", new Blob([fs.readFileSync(fixture)], { type }), filename)
  for (const [key, value] of Object.entries(match))
    body.append(key, String(value))
  const response = await apiFetch(`${API}/videos/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body,
    timeout: FFMPEG_TIMEOUT_MS,
  })
  if (!response.ok) throw new Error(`Upload failed: ${response.status}`)
  return ((await response.json()) as { id: string }).id
}

/** HTTP status of GET /videos/{id} (404 once deleted). */
export async function videoStatus(token: string, id: string) {
  const response = await apiFetch(`${API}/videos/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return response.status
}

/** Cleanup: deletes the video if it still exists. */
export async function deleteVideo(token: string, id: string) {
  await apiFetch(`${API}/videos/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  })
}

/** A clip of a reel (edit list v6: the API's Segment). */
export type TestClip = {
  id: string
  start: number
  end: number
  slow_mo?: boolean
  rally_id?: number | null
}

/** A text overlay (edit list v6): reel seconds, centre and size as fractions. */
export type TestOverlay = {
  id: string
  type: "text" | "score"
  start: number
  end: number
  x: number
  y: number
  size: number
  /** Texts only. */
  text?: string
}

export type TestReel = {
  id: string
  title: string
  updated_at: string
  edit: {
    version: 6
    format: string
    segments: (TestClip & { slow_mo: boolean; rally_id: number | null })[]
    overlays: TestOverlay[]
  }
}

/** Creates the video's reel (one per video) with this edit list (PUT, updated_at null). */
export async function createReel(
  token: string,
  videoId: string,
  edit: Record<string, unknown> = {},
  title = "Test highlights",
) {
  const response = await apiFetch(`${API}/videos/${videoId}/reel`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title, edit, updated_at: null }),
  })
  if (!response.ok) throw new Error(`Create reel failed: ${response.status}`)
}

/** GET /videos/{id}/reel as JSON, or null while the video has no reel. */
export async function readReel(
  token: string,
  videoId: string,
): Promise<TestReel | null> {
  const response = await apiFetch(`${API}/videos/${videoId}/reel`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (response.status === 404) return null
  return (await response.json()) as TestReel
}

/** The video's reel, which the test expects to exist by now. */
export async function reelOf(token: string, videoId: string) {
  const reel = await readReel(token, videoId)
  if (!reel) throw new Error("The video has no reel")
  return reel
}

/** Saves the reel the way another tab or device would (full replace). */
export async function saveReelElsewhere(
  token: string,
  videoId: string,
  edit: Record<string, unknown>,
) {
  const current = await reelOf(token, videoId)
  const response = await apiFetch(`${API}/videos/${videoId}/reel`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: current.title,
      edit: { ...current.edit, ...edit },
      updated_at: current.updated_at,
    }),
  })
  if (!response.ok) throw new Error(`Save reel failed: ${response.status}`)
}

/**
 * Seven rallies on the 12 s PLAYABLE_CLIP (start, end in seconds). Lengths 0.8, 0.3,
 * 1.2, 0.3, 1.8, 0.4, 1.0: the five longest are rallies 5, 3, 7, 1, 6.
 */
export const SEEDED_RALLIES: [number, number][] = [
  [0.5, 1.3],
  [2.3, 2.6],
  [3.4, 4.6],
  [5.6, 5.9],
  [6.8, 8.6],
  [9.4, 9.8],
  [10.6, 11.6],
]

/** A seeded rally: [start, end], or with the detector's confidence / "maybe" flag. */
export type SeedRally =
  | [number, number]
  | { start: number; end: number; confidence?: number; is_maybe?: boolean }

/**
 * Marks a video analyzed with real rallies through the backend's development-only
 * fixture, the same way the worker finishes a video. `thumbnails`: also make the
 * thumbnail strip from the uploaded file (ffmpeg, ~1 s). `detectorVersion`: which
 * detector "made" them (the fixture's default, "test-fixture", is never outdated).
 */
export async function seedAnalysis(
  videoId: string,
  rallies: SeedRally[] = SEEDED_RALLIES,
  {
    thumbnails = false,
    detectorVersion,
  }: { thumbnails?: boolean; detectorVersion?: string } = {},
) {
  const response = await apiFetch(`${API}/private/videos/${videoId}/analysis`, {
    method: "POST",
    timeout: thumbnails ? FFMPEG_TIMEOUT_MS : undefined,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rallies,
      thumbnails,
      ...(detectorVersion && { detector_version: detectorVersion }),
    }),
  })
  if (!response.ok) throw new Error(`Seeding failed: ${response.status}`)
}

/** The video's rallies as the API returns them (ids in match order). */
export async function readRallies(token: string, videoId: string) {
  const response = await apiFetch(`${API}/videos/${videoId}/rallies`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return (
    (await response.json()) as {
      data: {
        id: number
        number: number
        start: number
        end: number
        is_maybe: boolean
      }[]
    }
  ).data
}

/** [start, end] of each rally, in match order (for comparing after a fix). */
export const rallyBounds = async (token: string, videoId: string) =>
  (await readRallies(token, videoId)).map((r) => [r.start, r.end])

export type TestExport = {
  id: string
  status: "queued" | "processing" | "done" | "failed"
  progress: number
  quality: string
  format: string
  failure_reason: string | null
}

/** The video's exports, newest first. */
export async function readExports(
  token: string,
  videoId: string,
): Promise<TestExport[]> {
  const response = await apiFetch(`${API}/videos/${videoId}/reel/exports`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return ((await response.json()) as { data: TestExport[] }).data
}

/**
 * Moves an export along as a worker would, through the backend's development-only
 * fixture (no worker needed): rendering at some progress, or failed with a reason.
 */
export async function setExportState(
  exportId: string,
  state: {
    status: "queued" | "processing" | "failed"
    progress?: number
    failure_reason?: string
  },
) {
  const response = await apiFetch(`${API}/private/exports/${exportId}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  })
  if (!response.ok) throw new Error(`Export state failed: ${response.status}`)
}

/** Renders the export now with the worker's real renderer (ffmpeg) and finishes it. */
export async function renderExport(exportId: string) {
  const response = await apiFetch(`${API}/private/exports/${exportId}/render`, {
    method: "POST",
    timeout: RENDER_TIMEOUT_MS,
  })
  if (!response.ok) throw new Error(`Render failed: ${response.status}`)
}

/** POST /videos/{id}/reel/exports (the saved reel, 720p): the new export's id. */
export async function startExport(token: string, videoId: string) {
  const response = await apiFetch(`${API}/videos/${videoId}/reel/exports`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  })
  if (!response.ok) throw new Error(`Export failed: ${response.status}`)
  return ((await response.json()) as { id: string }).id
}

/** A finished export's MP4, saved to `file`. */
export async function downloadExport(
  token: string,
  exportId: string,
  file: string,
) {
  const response = await apiFetch(`${API}/exports/${exportId}/download`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Download link failed: ${response.status}`)
  const { url } = (await response.json()) as { url: string }
  const video = await apiFetch(`${process.env.VITE_API_URL}${url}`)
  if (!video.ok) throw new Error(`Download failed: ${video.status}`)
  fs.writeFileSync(file, Buffer.from(await video.arrayBuffer()))
}

/** GET /videos/{id} as JSON. */
export async function readVideo(token: string, videoId: string) {
  const response = await apiFetch(`${API}/videos/${videoId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return (await response.json()) as Record<string, unknown> & {
    match_type: string
    track_score: boolean
    near_name: string | null
    far_name: string | null
    first_server: string
    score_status: string
    match_start_rally_id: number | null
    match_end_rally_id: number | null
    players_switch_ends: "yes" | "no" | "unsure"
    games_played: number | null
    final_scores:
      | ({ finished?: boolean; near?: number; far?: number } | null)[]
      | null
  }
}

/** PATCH /videos/{id} (the match: type, names, scoring, first and last rally). */
export async function patchVideo(
  token: string,
  videoId: string,
  body: Record<string, unknown>,
) {
  const response = await apiFetch(`${API}/videos/${videoId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`PATCH failed: ${response.status}`)
}

/**
 * Finishes the video as a doubles match with these winners, through the backend's
 * development-only fixture: a rally every 20 s from 10 s (8 s long), with the serve
 * evidence a perfect read gives, so the real decoder scores it (no worker). `hidden`:
 * point indexes played without a chapter (a "missed point?" question); `blind`: rally
 * numbers whose serve wasn't seen (the point before turns unsure); `short`: rally
 * numbers cut to 1 s (a "real rally?" question); `stays`: end changes the players
 * skipped (they switch by the rules otherwise). Upload with MATCH_CLIP (a whole game:
 * LONG_MATCH_CLIP).
 */
export async function seedScoreMatch(
  videoId: string,
  winners: ("near" | "far" | null)[],
  extra: {
    hidden?: number[]
    blind?: number[]
    short?: number[]
    /** End changes where the players stayed put: "did they switch ends?" */
    stays?: ("after_game_1" | "after_game_2" | "game_3_at_11")[]
  } = {},
) {
  const response = await apiFetch(
    `${API}/private/videos/${videoId}/score-match`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ winners, ...extra }),
    },
  )
  if (!response.ok) throw new Error(`Score fixture failed: ${response.status}`)
}

export type TestScore = {
  status: string
  questions: number
  rallies: {
    rally_id: number
    number: number
    counts: boolean
    winner: "near" | "far" | null
    unsure: boolean
    decided_by: "decoder" | "user"
    score: { near: number; far: number; game: number }
  }[]
}

/** GET /videos/{id}/score as JSON. */
export async function readScore(token: string, videoId: string) {
  const response = await apiFetch(`${API}/videos/${videoId}/score`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return (await response.json()) as TestScore
}

/** POST /videos/{id}/score/answers (the quick check's, without the page). */
export async function answerScore(
  token: string,
  videoId: string,
  answers: { kind: string; rally_id: number; answer: string }[],
) {
  const response = await apiFetch(`${API}/videos/${videoId}/score/answers`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ answers }),
  })
  if (!response.ok) throw new Error(`Answers failed: ${response.status}`)
  return (await response.json()) as {
    data: { id: string; kind: string; rally_id: number }[]
  }
}

export type TestScoreboardPiece = {
  start: number
  end: number
  x: number
  y: number
  size: number
  board: {
    near_name: string
    far_name: string
    games_near: number
    games_far: number
    near: number
    far: number
    server: "near" | "far" | null
  }
}

/**
 * The scoreboard pieces an export draws, with their numbers (development-only
 * fixture, the same function the worker renders from): output seconds.
 */
export async function exportScoreboard(exportId: string) {
  const response = await apiFetch(
    `${API}/private/exports/${exportId}/scoreboard`,
  )
  if (!response.ok) throw new Error(`Scoreboard fixture: ${response.status}`)
  return (await response.json()) as TestScoreboardPiece[]
}
