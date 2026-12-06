import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { QuickCheck } from "@/components/Score/QuickCheck"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { videoQueryOptions } from "@/components/Videos/queries"
import { extractErrorMessage } from "@/utils"

export const Route = createFileRoute("/_layout/videos/$id/check")({
  component: CheckPage,
  head: () => ({
    meta: [{ title: "Quick check - Rally Analyzer" }],
  }),
})

/** Scoring's quick rally check (after the match's first and last rally are confirmed). */
function CheckPage() {
  const { id } = Route.useParams()
  const video = useQuery(videoQueryOptions(id))
  if (video.isError)
    return (
      <Alert variant="destructive">
        <AlertDescription>{extractErrorMessage(video.error)}</AlertDescription>
      </Alert>
    )
  if (!video.data)
    return <Skeleton className="aspect-video w-full rounded-xl" />
  return (
    <div className="mx-auto w-full max-w-3xl">
      <QuickCheck video={video.data} />
    </div>
  )
}
