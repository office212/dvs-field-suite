import { BRAND, logoSrc, markSrc } from "@/lib/dvs/brand";
import { useDvs } from "@/lib/dvs/store";
import { cn } from "@/lib/cn";

/** Full lockup (dryer + wordmark + tagline). `tone` picks the light or dark artwork. */
export function Logo({ className, tone }: { className?: string; tone?: "light" | "dark" }) {
  const settings = useDvs((state) => state.settings);
  const dark = (tone ?? (settings.theme === "dark" ? "dark" : "light")) === "dark";
  return <img src={logoSrc(settings, dark)} alt={settings.businessName || "Dryer Vent Services"} className={cn("object-contain", className)} draggable={false} />;
}

/** Just the dryer mark, for headers and small badges. */
export function LogoMark({ className }: { className?: string }) {
  const logo = useDvs((state) => state.settings.logo);
  return <img src={markSrc({ logo })} alt="" className={cn("object-contain", className)} draggable={false} />;
}

/** Logo on paper: always the light artwork, since paper is always light. */
export function PaperLogo({ className }: { className?: string }) {
  const settings = useDvs((state) => state.settings);
  return <img src={settings.logo || BRAND.logo} alt={settings.businessName || "Dryer Vent Services"} className={cn("object-contain", className)} draggable={false} />;
}
