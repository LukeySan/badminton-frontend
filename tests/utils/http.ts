// fetch() for the tests' own API calls (setting up users, videos, reels; reading
// results), with two fixes over Node's fetch:
//
// - A time limit. Node's fetch has none: a request that never got an answer left the
//   test waiting until "Test timeout exceeded", without saying where. Now it fails
//   after `timeout` with the request in the message.
// - One retry on a stale keep-alive connection. Node's fetch keeps connections open
//   and reuses them; the API closes idle ones after 5 s. Node normally notices and
//   drops them, but not while its event loop is blocked (the frame comparisons run
//   ffmpeg synchronously): the next request then goes out on a connection that's
//   already closed and fails at once with "other side closed" (UND_ERR_SOCKET).
//   The API never received that request, so sending it again on a new connection is
//   safe.

/** Long enough for a busy machine. Requests that run ffmpeg / ffprobe get more:
 * uploads (probe), the thumbnail strip (seedAnalysis), the export render fixture. */
export const API_TIMEOUT_MS = 20_000
export const FFMPEG_TIMEOUT_MS = 45_000
export const RENDER_TIMEOUT_MS = 120_000

/** The connection was closed before any of the response arrived */
function closedConnection(error: unknown) {
  const cause = (error as { cause?: { code?: string; message?: string } }).cause
  return (
    error instanceof TypeError &&
    cause?.code === "UND_ERR_SOCKET" &&
    cause.message === "other side closed"
  )
}

export async function apiFetch(
  url: string,
  init: RequestInit & { timeout?: number } = {},
): Promise<Response> {
  const { timeout = API_TIMEOUT_MS, ...rest } = init
  const send = () =>
    fetch(url, { ...rest, signal: AbortSignal.timeout(timeout) })
  try {
    try {
      return await send()
    } catch (error) {
      if (!closedConnection(error)) throw error
      return await send()
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      const path = url
        .replace(/^https?:\/\/[^/]+/, "")
        .replace(/token=[^&]+/, "token=…")
      throw new Error(
        `${rest.method ?? "GET"} ${path} got no answer in ${timeout / 1000} s`,
      )
    }
    throw error
  }
}
