import { toast } from "sonner";
import { flushStorage } from "./idb";
import { t } from "./i18n";
import { buzz, useDvs } from "./store";

/** Save the visit on screen, flush to disk, and tell the tech how it went. */
export function saveWithToast() {
  const { saveJob, settings } = useDvs.getState();
  saveJob();
  buzz([12, 30, 12]);
  void flushStorage().then((ok) =>
    ok ? toast.success(t(settings.uiLang, "jobSaved")) : toast.error(t(settings.uiLang, "saveFailed"), { duration: 8000 }),
  );
}
