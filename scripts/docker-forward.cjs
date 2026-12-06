// Runs inside the Playwright Docker container (scripts/test-webkit-docker.sh): makes
// localhost:5175 / 8001 / 8025 in the container reach the e2e app, the e2e API and
// Mailpit on the Mac, so the browser and the tests use the same URLs as on the host
// (and the e2e API's CORS origin, http://localhost:5175, still matches).
//
// Docker Desktop's link to the Mac (host.docker.internal) now and then leaves a new
// connection hanging or drops it before it connects (measured: 15 of 5,883 in a full
// WebKit run; each one a test stuck waiting for a request that never arrived). So
// nothing is forwarded until the connection to the Mac is up: the browser's bytes wait
// (the socket is paused), and a connect that fails or takes longer than
// CONNECT_TIMEOUT_MS is simply tried again, up to ATTEMPTS times.
//
// FORWARD_LOG=<file>: one line per connection (port, ms to connect, retries, bytes
// each way, how it ended).
const fs = require("node:fs")
const net = require("node:net")

const PORTS = [
  [5175, 5175], // the built app, served on the Mac's 127.0.0.1:5175
  [8001, 8001], // the e2e API (scripts/e2e-api.sh)
  [8025, 8025], // Mailpit (password reset emails)
]
const HOST = "host.docker.internal"
const CONNECT_TIMEOUT_MS = 1500 // normal: 0-60 ms
const ATTEMPTS = 6

const logFile = process.env.FORWARD_LOG
const log = (line) =>
  logFile && fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`)

let next = 0
for (const [local, remote] of PORTS) {
  net
    .createServer((client) => {
      const id = ++next
      const opened = Date.now()
      let up = 0
      let down = 0
      let retries = 0
      let connectedAt
      let upstream
      let ended = false
      const end = (how) => {
        if (ended) return
        ended = true
        log(
          `#${id} :${local} connect=${connectedAt ? `${connectedAt - opened}ms` : "never"} retries=${retries} up=${up} down=${down} life=${Date.now() - opened}ms ${how}`,
        )
      }

      // The browser's request waits here until the Mac answers
      client.pause()
      client.on("data", (chunk) => {
        up += chunk.length
      })
      client.on("error", (e) => {
        end(`client-error ${e.code}`)
        upstream?.destroy()
      })
      client.on("close", () => {
        end("closed")
        upstream?.destroy()
      })

      const attempt = () => {
        if (client.destroyed) return
        const socket = net.connect(remote, HOST)
        const retry = (why) => {
          socket.destroy()
          if (client.destroyed) return
          if (++retries >= ATTEMPTS) {
            end(`gave up (${why})`)
            client.destroy()
            return
          }
          log(`#${id} :${local} retry ${retries} (${why})`)
          attempt()
        }
        const timer = setTimeout(() => retry("timeout"), CONNECT_TIMEOUT_MS)
        socket.once("error", (e) => {
          clearTimeout(timer)
          retry(e.code)
        })
        socket.once("connect", () => {
          clearTimeout(timer)
          socket.removeAllListeners("error")
          connectedAt = Date.now()
          upstream = socket
          socket.on("data", (chunk) => {
            down += chunk.length
          })
          socket.on("error", (e) => {
            end(`upstream-error ${e.code}`)
            client.destroy()
          })
          socket.on("close", () => end("upstream-closed"))
          // Now forward both ways (pipe resumes the paused client)
          client.pipe(socket)
          socket.pipe(client)
        })
      }
      attempt()
    })
    .listen(local, "127.0.0.1")
}
