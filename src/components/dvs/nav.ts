import {
  BarChart3,
  Boxes,
  CalendarDays,
  Calculator,
  ClipboardList,
  Gauge,
  FileSignature,
  Inbox,
  Megaphone,
  Repeat,
  Home,
  Receipt,
  Send,
  UserRound,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { JobStep, Screen } from "@/lib/dvs/types";

export type NavItem = { id: Screen; en: string; he: string; icon: LucideIcon; hint: string };

/** The visit, step by step. */
export const STEPS: { id: JobStep; key: "intake" | "air" | "work" | "quote" | "send"; icon: LucideIcon }[] = [
  { id: "intake", key: "intake", icon: UserRound },
  { id: "air", key: "air", icon: Gauge },
  { id: "work", key: "work", icon: Wrench },
  { id: "quote", key: "quote", icon: Receipt },
  { id: "send", key: "send", icon: Send },
];

export const STEP_IDS = STEPS.map((step) => step.id) as Screen[];

export function isStep(screen: Screen): screen is JobStep {
  return STEP_IDS.includes(screen);
}

/** Every destination, in sidebar order. `hint` is the g-chord key. */
export const DESTINATIONS: NavItem[] = [
  { id: "home", en: "Today", he: "היום", icon: Home, hint: "h" },
  { id: "intake", en: "Visit", he: "ביקור", icon: ClipboardList, hint: "v" },
  { id: "schedule", en: "Schedule", he: "יומן", icon: CalendarDays, hint: "s" },
  { id: "leads", en: "Leads", he: "פניות", icon: Inbox, hint: "l" },
  { id: "clients", en: "Clients", he: "לקוחות", icon: Users, hint: "c" },
  { id: "proposals", en: "Proposals", he: "הצעות עבודה", icon: FileSignature, hint: "o" },
  { id: "plans", en: "Plans", he: "מנויים", icon: Repeat, hint: "p" },
  { id: "marketing", en: "Marketing", he: "שיווק", icon: Megaphone, hint: "r" },
  { id: "money", en: "Money", he: "כספים", icon: Wallet, hint: "m" },
  { id: "insights", en: "Insights", he: "תובנות", icon: BarChart3, hint: "i" },
  { id: "tools", en: "Toolbox", he: "ארגז כלים", icon: Calculator, hint: "t" },
  { id: "stock", en: "Stock", he: "מלאי", icon: Boxes, hint: "k" },
];

/** What the phone's bottom bar shows; the rest lives under "More". */
export const BOTTOM: Screen[] = ["home", "intake", "schedule", "clients"];
