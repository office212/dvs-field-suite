import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Voice mode settings. Kept in their own localStorage key, apart from the main
 * store, so the feature can be dropped in or out without a store migration.
 */
export type VoicePrefs = {
  /** Show the mic button on the visit steps. */
  enabled: boolean;
  /** Say what was understood out loud. */
  speak: boolean;
  /** Keep listening after each phrase and run every command heard. */
  continuous: boolean;
  /** The "this browser can't listen" note was shown and dismissed. */
  unsupportedSeen: boolean;
};

type VoicePrefsState = VoicePrefs & { setPrefs: (partial: Partial<VoicePrefs>) => void };

export const VOICE_PREFS_KEY = "dvs-voice-v1";

export const useVoicePrefs = create<VoicePrefsState>()(
  persist(
    (set) => ({
      enabled: true,
      speak: true,
      continuous: false,
      unsupportedSeen: false,
      setPrefs: (partial) => set(partial),
    }),
    {
      name: VOICE_PREFS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ enabled, speak, continuous, unsupportedSeen }) => ({ enabled, speak, continuous, unsupportedSeen }),
    },
  ),
);
