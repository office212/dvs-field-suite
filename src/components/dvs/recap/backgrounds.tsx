import type { SlideKind, SlideTheme } from "./slides";

/**
 * Moving backgrounds for the story, one per slide, drawn with CSS and inline
 * SVG only. The keyframes live here (scoped with an rc- prefix) so the
 * feature carries its own motion; the global reduced-motion rule in
 * styles.css freezes all of it, and so does RECAP_CSS below.
 */

export const RECAP_CSS = `
@keyframes rc-spin { to { transform: rotate(360deg); } }
@keyframes rc-spin-rev { to { transform: rotate(-360deg); } }
@keyframes rc-ring { 0% { transform: scale(.35); opacity: .0; } 15% { opacity: .55; } 100% { transform: scale(1.6); opacity: 0; } }
@keyframes rc-drift { 0%,100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(6%, -4%, 0) scale(1.12); } }
@keyframes rc-flow { to { stroke-dashoffset: -600; } }
@keyframes rc-rise-ember { 0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; } 10% { opacity: 1; } 100% { transform: translate3d(var(--dx, 0px), -110vh, 0) scale(.3); opacity: 0; } }
@keyframes rc-draw { from { stroke-dashoffset: var(--len, 1200); } to { stroke-dashoffset: 0; } }
@keyframes rc-bar { from { transform: scaleY(.05); } to { transform: scaleY(1); } }
@keyframes rc-ping { 0% { transform: scale(.2); opacity: .9; } 100% { transform: scale(3.2); opacity: 0; } }
@keyframes rc-twinkle { 0%,100% { opacity: .15; transform: scale(.6) rotate(0deg); } 50% { opacity: 1; transform: scale(1) rotate(45deg); } }
@keyframes rc-stripes { to { background-position: 160px 0; } }
@keyframes rc-in { from { opacity: 0; transform: translate3d(0, 28px, 0); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
@keyframes rc-pop { 0% { opacity: 0; transform: scale(.6); } 70% { opacity: 1; transform: scale(1.04); } 100% { opacity: 1; transform: scale(1); } }
@keyframes rc-grow-x { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes rc-slide-in { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: none; } }
.rc-in { opacity: 0; animation: rc-in .8s cubic-bezier(.2,.8,.2,1) forwards; }
.rc-pop { opacity: 0; animation: rc-pop .7s cubic-bezier(.2,.8,.2,1) forwards; }
.rc-grow-x { transform: scaleX(0); transform-origin: var(--origin, left); animation: rc-grow-x 1s cubic-bezier(.2,.8,.2,1) forwards; }
.rc-slide { animation: rc-slide-in .45s ease-out; }
@media (prefers-reduced-motion: reduce) {
  .rc-motion, .rc-motion * { animation: none !important; transition: none !important; }
  .rc-in, .rc-pop { opacity: 1 !important; transform: none !important; filter: none !important; }
  .rc-grow-x { transform: none !important; }
}
`;

const NAVY = "#1B365D";
const ORANGE = "#C2570B";
const CREAM = "#FDF8F0";

/** Text colors that sit well on each theme. */
export const THEME_INK: Record<SlideTheme, { ink: string; soft: string; accent: string; dark: boolean }> = {
  navy: { ink: CREAM, soft: "rgba(253,248,240,.72)", accent: "#F08A3E", dark: true },
  orange: { ink: CREAM, soft: "rgba(253,248,240,.82)", accent: NAVY, dark: true },
  air: { ink: CREAM, soft: "rgba(253,248,240,.72)", accent: "#7FD3E8", dark: true },
  ember: { ink: CREAM, soft: "rgba(253,248,240,.74)", accent: "#FFB067", dark: true },
  cream: { ink: NAVY, soft: "rgba(27,54,93,.72)", accent: ORANGE, dark: false },
  money: { ink: CREAM, soft: "rgba(253,248,240,.76)", accent: "#FFC48A", dark: true },
  map: { ink: CREAM, soft: "rgba(253,248,240,.72)", accent: "#F08A3E", dark: true },
  gold: { ink: CREAM, soft: "rgba(253,248,240,.74)", accent: "#FFC170", dark: true },
};

/** Base fill per theme, also used by the share card. */
export const THEME_FILL: Record<SlideTheme, [string, string]> = {
  navy: ["#22436F", "#0A1628"],
  orange: ["#E2701A", "#A8430A"],
  air: ["#163B66", "#06111F"],
  ember: ["#5A1E06", "#140603"],
  cream: [CREAM, "#F3E6D2"],
  money: ["#1B365D", "#3B1E0E"],
  map: ["#17304F", "#08121F"],
  gold: ["#203F68", "#0B1423"],
};

/** The three-blade fan from the logo, centered on 0,0, radius ~100. */
const FAN = "M0-12C10-60 40-96 70-100C48-78 38-48 34-14C20-20 10-18 0-12Z";

function Fan({ className, style, fill }: { className?: string; style?: React.CSSProperties; fill: string }) {
  return (
    <svg viewBox="-110 -110 220 220" className={className} style={style} aria-hidden="true">
      {[0, 120, 240].map((angle) => (
        <path key={angle} d={FAN} fill={fill} transform={`rotate(${angle})`} />
      ))}
      <circle r="16" fill="none" stroke={fill} strokeWidth="8" />
    </svg>
  );
}

/** Deterministic pseudo-random so the backgrounds look the same every time. */
function seq(seed: number, count: number) {
  let a = seed;
  return Array.from({ length: count }, () => {
    a = (a * 9301 + 49297) % 233280;
    return a / 233280;
  });
}

const EMBERS = seq(7, 30);
const STARS = seq(31, 18);

export function SlideBackground({ theme, kind }: { theme: SlideTheme; kind: SlideKind }) {
  const [top, bottom] = THEME_FILL[theme];
  const base = <div className="absolute inset-0" style={{ background: `linear-gradient(165deg, ${top} 0%, ${bottom} 100%)` }} />;

  switch (theme) {
    case "navy":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div
            className="absolute -top-1/4 -left-1/2 size-[160%] rounded-full opacity-60 blur-3xl"
            style={{ background: `conic-gradient(from 0deg, ${ORANGE}00, ${ORANGE}aa, ${ORANGE}00 40%, #3E6BA8aa 60%, ${ORANGE}00)`, animation: "rc-spin 22s linear infinite" }}
          />
          <div className="absolute inset-0 grid place-items-center">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="absolute size-[110vmin] rounded-full border-2" style={{ borderColor: "rgba(253,248,240,.35)", animation: `rc-ring 6s ${i * 1.5}s ease-out infinite`, opacity: 0 }} />
            ))}
          </div>
          <Fan className="absolute -right-[30%] -bottom-[12%] size-[110%] opacity-[.09]" style={{ animation: "rc-spin 30s linear infinite" }} fill={CREAM} />
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 40%, transparent 30%, rgba(5,12,24,.55) 100%)" }} />
        </div>
      );
    case "orange":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div
            className="absolute inset-0 opacity-[.12]"
            style={{ backgroundImage: `repeating-linear-gradient(-45deg, ${CREAM} 0 18px, transparent 18px 80px)`, backgroundSize: "160px 160px", animation: "rc-stripes 4s linear infinite" }}
          />
          <svg viewBox="-100 -100 200 200" className="absolute -right-[38%] top-[6%] size-[120%] opacity-25" aria-hidden="true">
            <circle r="92" fill="none" stroke={CREAM} strokeWidth="3" />
            {Array.from({ length: 60 }, (_, i) => (
              <line key={i} x1="0" y1={i % 5 === 0 ? -84 : -88} x2="0" y2="-92" stroke={CREAM} strokeWidth={i % 5 === 0 ? 3 : 1.2} transform={`rotate(${i * 6})`} />
            ))}
            <g style={{ animation: "rc-spin 6s linear infinite", transformOrigin: "0 0" }}>
              <line x1="0" y1="8" x2="0" y2="-80" stroke={CREAM} strokeWidth="3" strokeLinecap="round" />
            </g>
            <g style={{ animation: "rc-spin 72s linear infinite", transformOrigin: "0 0" }}>
              <line x1="0" y1="6" x2="0" y2="-52" stroke={NAVY} strokeWidth="6" strokeLinecap="round" />
            </g>
            <circle r="5" fill={NAVY} />
          </svg>
          <div className="absolute -bottom-1/3 -left-1/3 size-[90%] rounded-full blur-3xl" style={{ background: `${NAVY}40`, animation: "rc-drift 9s ease-in-out infinite" }} />
        </div>
      );
    case "air":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <svg viewBox="0 0 400 800" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {Array.from({ length: 14 }, (_, i) => {
              const y = 60 + i * 52;
              const amp = 18 + (i % 4) * 8;
              const d = `M-40 ${y} C 60 ${y - amp}, 140 ${y + amp}, 220 ${y} S 360 ${y - amp}, 460 ${y}`;
              const warm = i % 5 === 2;
              return (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke={warm ? ORANGE : CREAM}
                  strokeOpacity={warm ? 0.8 : 0.18 + (i % 3) * 0.1}
                  strokeWidth={warm ? 3 : 1.5 + (i % 3)}
                  strokeLinecap="round"
                  strokeDasharray={`${80 + (i % 4) * 40} ${120 + (i % 3) * 60}`}
                  style={{ animation: `rc-flow ${3 + (i % 4)}s linear infinite`, animationDelay: `${-i * 0.7}s` }}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 35%, rgba(127,211,232,.18), transparent 60%)" }} />
        </div>
      );
    case "ember":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div className="absolute -bottom-1/4 left-1/2 h-[70%] w-[140%] -translate-x-1/2 rounded-[50%] blur-3xl" style={{ background: `radial-gradient(ellipse, ${ORANGE} 0%, #E8731Acc 30%, transparent 70%)`, animation: "rc-drift 5s ease-in-out infinite" }} />
          {EMBERS.map((r, i) => (
            <span
              key={i}
              className="absolute rounded-full"
              style={{
                left: `${(r * 100).toFixed(1)}%`,
                bottom: "-4%",
                width: 3 + (i % 4) * 2,
                height: 3 + (i % 4) * 2,
                background: i % 3 ? "#FFB067" : "#FFE2B8",
                boxShadow: "0 0 10px 2px rgba(255,140,40,.7)",
                opacity: 0,
                ["--dx" as string]: `${((EMBERS[(i + 7) % EMBERS.length] - 0.5) * 120).toFixed(0)}px`,
                animation: `rc-rise-ember ${5 + (i % 5)}s ${(r * 6).toFixed(2)}s linear infinite`,
              }}
            />
          ))}
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(20,6,3,.55), transparent 45%)" }} />
        </div>
      );
    case "cream":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div className="absolute inset-0 opacity-[.5]" style={{ backgroundImage: "radial-gradient(rgba(27,54,93,.14) 1.2px, transparent 1.2px)", backgroundSize: "22px 22px" }} />
          {kind === "duct" ? <Bridge /> : <CreamGlow />}
        </div>
      );
    case "money":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div className="absolute -top-1/4 -right-1/4 size-[80%] rounded-full blur-3xl" style={{ background: `${ORANGE}88`, animation: "rc-drift 8s ease-in-out infinite" }} />
          <div className="absolute inset-x-0 bottom-0 flex h-[42%] items-end gap-[3%] px-[4%] opacity-30">
            {[0.35, 0.5, 0.42, 0.66, 0.58, 0.8, 0.72, 0.95, 0.86, 1].map((h, i) => (
              <div
                key={i}
                className="flex-1 origin-bottom rounded-t-md"
                style={{ height: `${h * 100}%`, background: `linear-gradient(180deg, #FFC48A, ${ORANGE})`, animation: `rc-bar 1.4s ${0.1 + i * 0.08}s cubic-bezier(.2,.8,.2,1) both` }}
              />
            ))}
          </div>
        </div>
      );
    case "map":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: "linear-gradient(rgba(253,248,240,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(253,248,240,.08) 1px, transparent 1px)", backgroundSize: "36px 36px" }} />
          <svg viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full opacity-30">
            <path d="M-20 520 C 80 480, 120 600, 210 560 S 330 420, 420 470" fill="none" stroke={CREAM} strokeWidth="2" strokeDasharray="6 8" />
            <path d="M40 -20 C 90 180, 30 300, 140 420 S 260 700, 230 820" fill="none" stroke={CREAM} strokeWidth="2" strokeDasharray="6 8" />
          </svg>
          {[
            [24, 70, 0],
            [70, 58, 1.2],
            [52, 84, 2.1],
            [82, 78, 0.6],
            [36, 62, 1.7],
          ].map(([x, y, delay], i) => (
            <div key={i} className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
              <span className="absolute -inset-3 rounded-full" style={{ background: i === 0 ? ORANGE : CREAM, animation: `rc-ping 2.6s ${delay}s ease-out infinite`, opacity: 0 }} />
              <span className="relative block size-2.5 rounded-full" style={{ background: i === 0 ? ORANGE : CREAM }} />
            </div>
          ))}
        </div>
      );
    case "gold":
      return (
        <div className="rc-motion absolute inset-0 overflow-hidden" aria-hidden="true">
          {base}
          <div
            className="absolute top-[30%] left-1/2 size-[220vmax] -translate-x-1/2 -translate-y-1/2"
            style={{ animation: "rc-spin 60s linear infinite" }}
          >
            <div className="size-full opacity-[.12]" style={{ background: `repeating-conic-gradient(from 0deg, ${ORANGE} 0deg 6deg, transparent 6deg 18deg)` }} />
          </div>
          <div className="absolute top-[30%] left-1/2 size-[90%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" style={{ background: "radial-gradient(circle, rgba(255,193,112,.3), transparent 65%)" }} />
          {STARS.map((r, i) => (
            <svg
              key={i}
              viewBox="-10 -10 20 20"
              className="absolute"
              style={{ left: `${(r * 92 + 4).toFixed(1)}%`, top: `${((STARS[(i + 5) % STARS.length] ?? 0.5) * 90 + 3).toFixed(1)}%`, width: 10 + (i % 3) * 6, animation: `rc-twinkle ${2 + (i % 3)}s ${(r * 3).toFixed(2)}s ease-in-out infinite` }}
            >
              <path d="M0-10 L2-2 L10 0 L2 2 L0 10 L-2 2 L-10 0 L-2-2Z" fill="#FFC170" />
            </svg>
          ))}
        </div>
      );
  }
}

/** The Verrazzano, in navy line work: towers, main cable, deck, drawn on as the slide opens. */
function Bridge() {
  return (
    <svg viewBox="0 0 400 260" className="absolute inset-x-0 bottom-[4%] w-full" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="rc-water" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={NAVY} stopOpacity=".16" />
          <stop offset="1" stopColor={NAVY} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="200" width="400" height="60" fill="url(#rc-water)" />
      <g fill="none" stroke={NAVY} strokeLinecap="round" strokeLinejoin="round">
        {/* towers */}
        <path d="M92 204 V64 M104 204 V64 M92 90 H104 M92 130 H104 M92 170 H104 M296 204 V64 M308 204 V64 M296 90 H308 M296 130 H308 M296 170 H308" strokeWidth="3" style={{ ["--len" as string]: 900, strokeDasharray: 900, animation: "rc-draw 2.2s .2s ease-out both" }} />
        {/* main cable */}
        <path d="M-10 176 Q 50 120 98 64 Q 200 196 302 64 Q 350 120 410 176" strokeWidth="2.5" stroke={ORANGE} style={{ ["--len" as string]: 700, strokeDasharray: 700, animation: "rc-draw 2.6s .6s ease-out both" }} />
        {/* hangers */}
        {Array.from({ length: 19 }, (_, i) => {
          const x = 108 + i * 10;
          const t = (x - 98) / 204;
          const cable = (1 - t) * (1 - t) * 64 + 2 * (1 - t) * t * 196 + t * t * 64;
          return <line key={i} x1={x} y1={cable} x2={x} y2="178" strokeWidth="1" strokeOpacity=".55" style={{ opacity: 0, animation: `rc-in .5s ${1.4 + i * 0.04}s ease-out forwards` }} />;
        })}
        {/* deck */}
        <path d="M-10 178 H410" strokeWidth="4" style={{ ["--len" as string]: 420, strokeDasharray: 420, animation: "rc-draw 1.6s ease-out both" }} />
      </g>
    </svg>
  );
}

function CreamGlow() {
  return (
    <>
      <div className="absolute -top-[20%] -right-[30%] size-[90%] rounded-full blur-3xl" style={{ background: `${ORANGE}40`, animation: "rc-drift 10s ease-in-out infinite" }} />
      <div className="absolute -bottom-[25%] -left-[30%] size-[90%] rounded-full blur-3xl" style={{ background: `${NAVY}30`, animation: "rc-drift 12s ease-in-out infinite reverse" }} />
      <Fan className="absolute -bottom-[14%] -right-[24%] size-[80%] opacity-[.07]" style={{ animation: "rc-spin 40s linear infinite" }} fill={NAVY} />
    </>
  );
}
