import { useMemo } from "react";
import { latestJobs } from "@/lib/dvs/book";
import { buildAudience } from "@/lib/dvs/campaigns";
import { useDvs } from "@/lib/dvs/store";

/** The audience (segments, people, opt-outs) from live store data. */
export function useAudience() {
  const archive = useDvs((s) => s.archive);
  const clientNotes = useDvs((s) => s.clientNotes);
  const plans = useDvs((s) => s.plans);
  const leads = useDvs((s) => s.leads);
  const settings = useDvs((s) => s.settings);
  return useMemo(
    () => buildAudience({ archive, clientNotes, plans, leads, settings }, settings.uiLang),
    [archive, clientNotes, plans, leads, settings],
  );
}

/** Deduped job list from the archive, for attribution. */
export function useJobs() {
  const archive = useDvs((s) => s.archive);
  return useMemo(() => latestJobs(archive), [archive]);
}
