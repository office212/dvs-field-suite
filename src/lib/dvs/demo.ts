import { addMonthsISO, isoFromDate, todayISO } from "./calc";
import { registerCommands } from "./commands";
import { demoCampaigns } from "./campaigns";
import { demoDiagram, visitPatch } from "./diagram";
import { demoInspection } from "./inspection";
import { markAccepted, markDeclined, markSent, newProposal, type ProposalKind } from "./proposals";
import { freshJob, useDvs } from "./store";
import { tx } from "./tx";
import type { Appointment, Expense, ExpenseCategory, Job, PayMethod, Proposal, SavedJob } from "./types";

/**
 * A believable six-month book for trying the app (and for the README
 * screenshots). Everything it creates carries the "demo" tag or a "demo-"
 * id, so "Remove demo data" takes out exactly that and nothing else.
 * Seeded PRNG: the same data every time.
 */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Maria", "David", "Yossi", "Linda", "Anthony", "Rachel", "Kevin", "Esther", "Michael", "Sofia", "Joseph", "Dina", "Carlos", "Nicole", "Shmuel", "Grace", "Patrick", "Leah", "Victor", "Aaliyah", "Thomas", "Miriam", "Frank", "Ana"];
const LAST = ["Russo", "Cohen", "Levy", "Gonzalez", "O'Brien", "Katz", "Nguyen", "Friedman", "Romano", "Patel", "Schwartz", "Rivera", "Kim", "Goldberg", "Murphy", "Ortiz", "Weiss", "Santos"];
const STREETS = ["Hylan Blvd", "Victory Blvd", "Ocean Pkwy", "Avenue J", "Bell Blvd", "Pelham Pkwy", "Amboy Rd", "Kings Hwy", "Forest Ave", "Bay Pkwy", "Austin St", "Main St", "Richmond Ave", "Coney Island Ave"];
const AREAS = [
  { text: "Staten Island, NY", w: 30 },
  { text: "Brooklyn, NY", w: 28 },
  { text: "Queens, NY", w: 16 },
  { text: "Bronx, NY", w: 7 },
  { text: "Manhattan, NY", w: 6 },
  { text: "Lakewood, NJ", w: 8 },
  { text: "Bayonne, NJ", w: 5 },
];
const TERMS = [
  { id: "side1", w: 55 },
  { id: "wall2", w: 22 },
  { id: "wall3", w: 9 },
  { id: "roof", w: 10 },
  { id: "commercial", w: 4 },
];
const NOTES = [
  "Long run through the basement joists, recommend annual cleaning.",
  "Dog in the yard, use the side gate.",
  "Landlord pays, send invoice to the office.",
  "Foil hose behind the stack was crushed, replaced.",
  "Bird nest at the hood, cleared and screened.",
  "Customer asked about a booster fan, quote next visit.",
  "",
  "",
  "",
];

function pick<T>(r: () => number, list: T[]) {
  return list[Math.floor(r() * list.length)];
}

function weighted<T extends { w: number }>(r: () => number, list: T[]) {
  const total = list.reduce((sum, item) => sum + item.w, 0);
  let x = r() * total;
  for (const item of list) {
    x -= item.w;
    if (x <= 0) return item;
  }
  return list[list.length - 1];
}

function phone(r: () => number) {
  const area = pick(r, ["718", "347", "917", "732", "201"]);
  const n = () => Math.floor(r() * 10);
  return `${area}-555-${n()}${n()}${n()}${n()}`;
}

function workday(r: () => number, daysBack: number) {
  const d = new Date();
  d.setDate(d.getDate() - daysBack);
  if (d.getDay() === 6) d.setDate(d.getDate() - 1); // no Saturdays
  d.setHours(8 + Math.floor(r() * 9), Math.floor(r() * 4) * 15, 0, 0);
  return d;
}

export function buildDemo() {
  const r = rng(212);
  const jobs: SavedJob[] = [];
  const clients: { name: string; phone: string; address: string; term: string }[] = [];
  for (let i = 0; i < 34; i++) {
    clients.push({
      name: `${pick(r, FIRST)} ${pick(r, LAST)}`,
      phone: phone(r),
      address: `${10 + Math.floor(r() * 880)} ${pick(r, STREETS)}, ${weighted(r, AREAS).text}`,
      term: weighted(r, TERMS).id,
    });
  }

  let n = 0;
  for (let back = 182; back >= 1; back--) {
    // Busier in the fall (lint season) and on weekdays.
    const perDay = r() < 0.36 + (back < 70 ? 0.16 : 0) ? (r() < 0.3 ? 2 : 1) : 0;
    for (let k = 0; k < perDay; k++) {
      n++;
      const when = workday(r, back);
      const client = r() < 0.18 && n > 12 ? clients[Math.floor(r() * 12)] : clients[(n * 7) % clients.length];
      const before = Math.round(20 + r() * 70);
      const after = Math.round(Math.max(before + 25, 110 + r() * 75));
      const hazards = ["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8", "h9"].filter((id) => r() < ({ h1: 0.62, h2: 0.35, h3: 0.38, h4: 0.22, h5: 0.12, h6: 0.16, h7: 0.07, h8: 0.08, h9: 0.04 } as Record<string, number>)[id]);
      const tier = { side1: "c1", wall2: "c2", wall3: "c3", roof: "c11", commercial: "c10" }[client.term] ?? "c1";
      const addons = [hazards.includes("h3") && r() < 0.8 ? "c4" : null, hazards.includes("h6") && r() < 0.6 ? "c5" : null, hazards.includes("h4") && r() < 0.5 ? "c6" : null, hazards.includes("h8") ? "c7" : null].filter((x): x is string => Boolean(x));
      const ageDays = back;
      const pay: Job["payStatus"] = r() < 0.07 ? "estimate" : ageDays < 20 && r() < 0.35 ? "due" : r() < 0.06 ? "due" : "paid";
      const method: PayMethod = pick(r, ["zelle", "zelle", "zelle", "cash", "card", "card", "check"] as PayMethod[]);
      const start = when.toISOString();
      const minutes = 35 + Math.floor(r() * 55) + addons.length * 12;
      const end = new Date(when.getTime() + minutes * 60000).toISOString();
      const job: Job = {
        ...freshJob(`DVS-${2000 + n}`),
        createdAt: start,
        serviceDate: isoFromDate(when),
        clientName: client.name,
        clientPhone: client.phone,
        clientAddress: client.address,
        termination: client.term,
        dryer: r() < 0.55 ? "gas" : r() < 0.7 ? "electric" : "stacked",
        airBefore: before,
        airAfter: pay === "estimate" ? 0 : after,
        ductFeet: Math.round(6 + r() * 28),
        elbows90: Math.floor(r() * 4),
        elbows45: Math.floor(r() * 2),
        hazards,
        actions: pay === "estimate" ? [] : ["a1", "a2", "a5", ...(addons.includes("c4") ? ["a3"] : []), ...(addons.includes("c5") ? ["a4"] : []), ...(addons.includes("c6") ? ["a6"] : [])],
        catalogOn: [tier, ...addons],
        discount: r() < 0.12 ? 25 : 0,
        payStatus: pay,
        payMethod: method,
        docKind: pay === "estimate" ? "estimate" : "certificate",
        paidAt: pay === "paid" ? end : null,
        stage: pay === "paid" ? "closed" : pay === "estimate" ? "lead" : "done",
        clock: pay === "estimate" ? [] : [{ start, end }],
        tags: ["demo", ...(r() < 0.1 ? ["landlord"] : []), ...(r() < 0.08 ? ["vip"] : [])],
        notes: pick(r, NOTES),
        tip: r() < 0.15 ? pick(r, [10, 20]) : 0,
      };
      jobs.push({ savedAt: end, job });
    }
  }
  jobs.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  // A couple of recent visits with a full code inspection, so the report and certificate block have data.
  for (const entry of jobs.filter((item) => item.job.hazards.length >= 2 && item.job.payStatus !== "estimate").slice(0, 2)) {
    const inspection = demoInspection(entry.savedAt);
    // Keep the visit's own measurements in step with what the inspection found.
    entry.job = { ...entry.job, inspection, ductFeet: inspection.run.straightFt, elbows90: inspection.run.elbows90, elbows45: inspection.run.elbows45 };
  }
  // And one with a sketch of the run (a long basement run that goes over the limit).
  const sketched = jobs.filter((item) => item.job.hazards.length >= 2 && item.job.payStatus !== "estimate" && !item.job.inspection)[0];
  if (sketched) {
    const diagram = demoDiagram(sketched.savedAt);
    sketched.job = { ...sketched.job, ...visitPatch(sketched.job, diagram), diagram };
  }

  const today = todayISO();
  const appointments: Appointment[] = [];
  const times = ["08:30", "10:00", "11:30", "13:30", "15:00", "16:30"];
  for (let day = 0; day < 10; day++) {
    const d = new Date();
    d.setDate(d.getDate() + day);
    if (d.getDay() === 6) continue;
    const count = day === 0 ? 4 : Math.floor(r() * 4);
    for (let k = 0; k < count; k++) {
      const client = clients[(day * 5 + k * 3 + 11) % clients.length];
      appointments.push({
        id: `demo-ap-${day}-${k}`,
        date: isoFromDate(d),
        time: times[k + (day === 0 ? 0 : Math.floor(r() * 2))] ?? "15:00",
        durationMin: pick(r, [45, 60, 60, 90]),
        clientName: client.name,
        clientPhone: client.phone,
        clientAddress: client.address,
        termination: client.term,
        note: day === 0 && k === 0 ? "Gate code 4412, dryer in the basement" : "",
        status: day === 0 && k === 0 ? "confirmed" : r() < 0.5 ? "confirmed" : "booked",
        jobId: null,
        createdAt: new Date().toISOString(),
      });
    }
  }

  const expenses: Expense[] = [];
  const cats: { c: ExpenseCategory; vendor: string; min: number; max: number; every: number }[] = [
    { c: "fuel", vendor: "Shell", min: 48, max: 78, every: 6 },
    { c: "tolls", vendor: "E-ZPass", min: 17, max: 17, every: 9 },
    { c: "parts", vendor: "Home Depot", min: 40, max: 160, every: 14 },
    { c: "meals", vendor: "Deli", min: 9, max: 18, every: 5 },
    { c: "marketing", vendor: "Google Ads", min: 150, max: 150, every: 30 },
    { c: "insurance", vendor: "Next Insurance", min: 89, max: 89, every: 30 },
    { c: "phone", vendor: "Verizon", min: 65, max: 65, every: 30 },
  ];
  for (const cat of cats) {
    for (let back = 180; back >= 1; back -= cat.every) {
      const d = new Date();
      d.setDate(d.getDate() - back);
      expenses.push({
        id: `demo-ex-${cat.c}-${back}`,
        date: isoFromDate(d),
        category: cat.c,
        amount: Math.round((cat.min + r() * (cat.max - cat.min)) * 100) / 100,
        vendor: cat.vendor,
        note: "demo",
        receipt: null,
      });
    }
  }
  expenses.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { jobs, appointments, expenses, today, nextYear: addMonthsISO(today, 12) };
}

/** A handful of proposals across the pipeline: drafts, sent, won, lost. */
function demoProposals(existing: Proposal[]): Proposal[] {
  const s = useDvs.getState();
  const daysAgo = (n: number, hour = 10) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const specs: {
    kind: ProposalKind;
    name: string;
    phone: string;
    address: string;
    created: number;
    status: "draft" | "sent" | "accepted" | "declined";
    decided?: number;
    pick?: number;
    note?: string;
    title?: string;
  }[] = [
    { kind: "booster", name: "Linda Romano", phone: "718-555-0142", address: "77 Amboy Rd, Staten Island, NY", created: 1, status: "draft", note: "Run is 48 ft equivalent through the finished basement ceiling." },
    { kind: "reroute", name: "David Katz", phone: "347-555-0188", address: "1420 Ocean Pkwy, Brooklyn, NY", created: 4, status: "sent", note: "Current run goes up and over the boiler with four elbows." },
    { kind: "multiunit", name: "Bay Ridge Management", phone: "917-555-0107", address: "8810 4th Ave, Brooklyn, NY", created: 26, status: "sent", title: "Six-unit building dryer vent service", note: "Super is Victor, buzz 1A. Roof access through the bulkhead." },
    { kind: "wall", name: "Esther Friedman", phone: "732-555-0175", address: "15 Forest Ave, Lakewood, NJ", created: 9, status: "accepted", decided: 2, pick: 1, note: "Laundry moved upstairs; new exit through the brick on the side yard." },
    { kind: "transition", name: "Carlos Rivera", phone: "718-555-0163", address: "302 Victory Blvd, Staten Island, NY", created: 40, status: "accepted", decided: 36, pick: 1 },
    { kind: "roof", name: "Thomas Murphy", phone: "201-555-0119", address: "41 Broadway, Bayonne, NJ", created: 33, status: "declined", decided: 20, note: "Went with the roofer's own guy." },
  ];
  const made: Proposal[] = [];
  specs.forEach((spec, index) => {
    let p = newProposal(
      spec.kind,
      { settings: s.settings, stock: s.stock, proposals: [...existing, ...made] },
      {
        id: `demo-prop-${index + 1}`,
        createdAt: daysAgo(spec.created),
        clientName: spec.name,
        clientPhone: spec.phone,
        clientAddress: spec.address,
        note: spec.note ?? "",
        ...(spec.title ? { title: spec.title } : {}),
      },
    );
    if (spec.status !== "draft") p = { ...markSent(p), sentAt: daysAgo(spec.created, 15) };
    if (spec.status === "accepted") p = { ...markAccepted(p, p.options[spec.pick ?? 1]?.id ?? p.options[0].id), decidedAt: daysAgo(spec.decided ?? 0, 12) };
    if (spec.status === "declined") p = { ...markDeclined(p), decidedAt: daysAgo(spec.decided ?? 0, 12) };
    made.push(p);
  });
  return made;
}

export function loadDemoBusiness() {
  const demo = buildDemo();
  const s = useDvs.getState();
  removeDemoBusiness();
  const fresh = useDvs.getState();
  useDvs.setState({
    archive: [...demo.jobs, ...fresh.archive].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1)),
    appointments: [...demo.appointments, ...fresh.appointments],
    expenses: [...demo.expenses, ...fresh.expenses],
    proposals: [...demoProposals(fresh.proposals), ...fresh.proposals],
    campaigns: [...demoCampaigns(demo.jobs, fresh.settings), ...fresh.campaigns],
  });
  return { jobs: demo.jobs.length, appointments: demo.appointments.length, expenses: demo.expenses.length, lang: s.settings.uiLang };
}

export function removeDemoBusiness() {
  const s = useDvs.getState();
  useDvs.setState({
    archive: s.archive.filter((entry) => !(entry.job.tags ?? []).includes("demo")),
    appointments: s.appointments.filter((item) => !item.id.startsWith("demo-")),
    expenses: s.expenses.filter((item) => !item.id.startsWith("demo-")),
    proposals: s.proposals.filter((item) => !item.id.startsWith("demo-")),
    campaigns: s.campaigns.filter((item) => !item.id.startsWith("demo-")),
  });
}

registerCommands((lang) => [
  {
    id: "demo-load",
    group: tx(lang, "App", "אפליקציה"),
    title: tx(lang, "Load a demo business (6 months of sample data)", "טען עסק לדוגמה (6 חודשים של נתונים)"),
    keywords: "demo sample try test data",
    run: () => {
      const out = loadDemoBusiness();
      void import("sonner").then(({ toast }) =>
        toast.success(tx(lang, "Demo loaded: {j} jobs, {a} appointments, {e} expenses", "נטען: {j} עבודות, {a} תורים, {e} הוצאות", { j: out.jobs, a: out.appointments, e: out.expenses })),
      );
    },
  },
  {
    id: "demo-remove",
    group: tx(lang, "App", "אפליקציה"),
    title: tx(lang, "Remove demo data", "הסר נתוני דוגמה"),
    keywords: "demo clear sample",
    run: removeDemoBusiness,
  },
]);
