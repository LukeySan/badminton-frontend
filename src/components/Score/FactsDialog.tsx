import { LoaderCircle } from "lucide-react"
import { useState } from "react"

import type { VideoPublic } from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  factsFromVideo,
  factsProblem,
  factsUpdate,
  MoreDetails,
  SwitchEndsField,
} from "@/components/Videos/MatchFacts"
import { extractErrorMessage } from "@/utils"
import { useUpdateMatch } from "./queries"

/**
 * The match details, to correct (the quick check's "Fix them" when no score fits the
 * final scores entered): saved with PATCH /videos/{id}, which re-decodes the score.
 */
export function FactsDialog({
  video,
  open,
  onOpenChange,
  onSaved,
}: {
  video: VideoPublic
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        {/* Keyed by opening: each time starts from what's saved */}
        {open && (
          <FactsForm
            video={video}
            onCancel={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FactsForm({
  video,
  onCancel,
  onSaved,
}: {
  video: VideoPublic
  onCancel: () => void
  onSaved: () => void
}) {
  const [facts, setFacts] = useState(() => factsFromVideo(video))
  const update = useUpdateMatch(video.id)
  const problem = factsProblem(facts)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        update.mutate(factsUpdate(facts), { onSuccess: onSaved })
      }}
    >
      <DialogHeader>
        <DialogTitle>Match details</DialogTitle>
        <DialogDescription>
          Leave out what you don't remember: we work it out from the rallies.
        </DialogDescription>
      </DialogHeader>
      <SwitchEndsField
        value={facts.switchEnds}
        onChange={(switchEnds) => setFacts({ ...facts, switchEnds })}
      />
      <MoreDetails
        value={facts}
        onChange={setFacts}
        names={{
          nearName: video.near_name ?? "",
          farName: video.far_name ?? "",
        }}
        defaultOpen
      />
      {update.isError && (
        <p className="text-xs text-highlight-text">
          {extractErrorMessage(update.error)}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="lg"
          disabled={problem !== undefined || update.isPending}
        >
          {update.isPending && <LoaderCircle className="animate-spin" />}
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}
