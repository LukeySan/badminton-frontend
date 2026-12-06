import { type RefObject, useCallback } from "react"

/**
 * Let go of a video's file: pause, drop its src and load() the empty element, so the
 * browser closes the connection now. A <video> that's only removed from the page can
 * keep its connection open until it's garbage-collected, and Safari (WebKit) allows
 * about 6 connections per host: a few of those (the video is served by the API's host)
 * and the app's API calls queue behind them.
 */
export function releaseVideo(element: HTMLVideoElement) {
  element.pause()
  element.removeAttribute("src")
  element.load()
}

/**
 * A ref callback for a <video> that releases it when it leaves the page (React 19 ref
 * cleanup). Stable, so it isn't called again (and the video released) on every render.
 * `ref`: also keep the element there (the player's videoRef).
 *
 * Only once the element is really off the page, checked after React's commit: in
 * development StrictMode cleans every ref up and attaches it again on mount, and the
 * player moves its <video> between the inline and full-screen slots; neither may drop
 * the src (React wouldn't set it again: the prop didn't change).
 */
export function useReleasingRef(ref?: RefObject<HTMLVideoElement | null>) {
  return useCallback(
    (element: HTMLVideoElement | null) => {
      if (ref) ref.current = element
      if (!element) return
      return () => {
        queueMicrotask(() => {
          if (element.isConnected) return
          if (ref?.current === element) ref.current = null
          releaseVideo(element)
        })
      }
    },
    [ref],
  )
}
