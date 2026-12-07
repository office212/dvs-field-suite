import { toast } from "sonner";
import { flushStorage } from "./idb";
import { t } from "./i18n";
import { buzz, useDvs } from "./store";
import { tx } from "./tx";

/** Save the visit on screen, flush to disk, and tell the tech how it went. */
export function saveWithToast() {
  const { saveJob, settings, job } = useDvs.getState();
  saveJob();
  buzz([12, 30, 12]);
  const lang = settings.uiLang;
  const who = [job.clientName.trim(), job.id].filter(Boolean).join(" · ");
  void flushStorage().then((ok) =>
    ok
      ? toast.success(t(lang, "jobSaved"), {
          // One toast per save (pressing Ctrl+S twice doesn't stack two), naming the job saved.
          id: "job-saved",
          description: who,
          action: { label: tx(lang, "Saved jobs", "עבודות שמורות"), onClick: () => useDvs.getState().setOverlay("jobs") },
        })
      : toast.error(t(lang, "saveFailed"), {
          id: "job-saved",
          duration: 12000,
          action: { label: tx(lang, "Try again", "נסה שוב"), onClick: saveWithToast },
        }),
  );
}
