import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import {
  type ScoreAnswerIn,
  type ScorePublic,
  ScoreService,
  type VideoPublic,
  VideosService,
  type VideoUpdate,
} from "@/client"
import {
  invalidateVideoLists,
  POLL_INTERVAL_MS,
  videoQueryOptions,
} from "@/components/Videos/queries"
import type { Team } from "./score"

// Query keys sit under the video (["videos", id, "score"], its questions under that),
// so deleting a video drops them, and one invalidation refreshes both.

export const scoreKey = (videoId: string) =>
  ["videos", videoId, "score"] as const

/** Every point's winner and the score after it. Polls while serves are still being read. */
export function scoreQueryOptions(videoId: string, enabled = true) {
  return queryOptions({
    queryKey: scoreKey(videoId),
    queryFn: async () =>
      (await ScoreService.readScore({ path: { id: videoId } })).data,
    enabled,
    refetchInterval: (query) =>
      query.state.data?.evidence === "pending" ? POLL_INTERVAL_MS : false,
  })
}

/** What the serves can't settle (the quick check's questions), in time order. */
export function questionsQueryOptions(videoId: string, enabled = true) {
  return queryOptions({
    queryKey: [...scoreKey(videoId), "questions"],
    queryFn: async () =>
      (await ScoreService.readScoreQuestions({ path: { id: videoId } })).data,
    enabled,
  })
}

/**
 * The score changed on the server (an answer, new match bounds, a rally fix, a kept
 * maybe): read it again, and the video (its score_status).
 */
export function invalidateScore(queryClient: QueryClient, videoId: string) {
  void queryClient.invalidateQueries({ queryKey: scoreKey(videoId) })
  void queryClient.invalidateQueries({
    queryKey: videoQueryOptions(videoId).queryKey,
    exact: true,
  })
}

/** PATCH /videos/{id}: the match (type, names, scoring, first and last rally). */
export function useUpdateMatch(videoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: VideoUpdate) =>
      (await VideosService.updateVideo({ path: { id: videoId }, body })).data,
    onSuccess: (video: VideoPublic) => {
      queryClient.setQueryData(videoQueryOptions(videoId).queryKey, video)
      void queryClient.invalidateQueries({ queryKey: scoreKey(videoId) })
      void invalidateVideoLists(queryClient)
    },
  })
}

/** Say who won a point (a flip, or "it's fine"); the rest of the match follows. */
export function useSetWinner(videoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      rallyId,
      winner,
    }: {
      rallyId: number
      winner: Team | null
    }) =>
      (
        await ScoreService.setRallyWinner({
          path: { id: videoId, rally_id: rallyId },
          body: { winner },
        })
      ).data,
    onSuccess: (score: ScorePublic) => {
      queryClient.setQueryData(scoreKey(videoId), score)
      void queryClient.invalidateQueries({
        queryKey: [...scoreKey(videoId), "questions"],
      })
      void queryClient.invalidateQueries({
        queryKey: videoQueryOptions(videoId).queryKey,
        exact: true,
      })
    },
  })
}

/** Answer quick-check questions; returns the ones still open. */
export function useAnswerQuestions(videoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (answers: ScoreAnswerIn[]) =>
      (
        await ScoreService.answerScoreQuestions({
          path: { id: videoId },
          body: { answers },
        })
      ).data,
    onSuccess: () => invalidateScore(queryClient, videoId),
  })
}
