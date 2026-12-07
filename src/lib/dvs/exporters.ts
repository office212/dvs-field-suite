import { clockMinutes, equivalentLength, totals } from "./calc";
import { ACTIONS, DRYERS, HAZARDS, TERMINATIONS } from "./content";
import { jobMetrics } from "./report";
import type { Job } from "./types";

/** Trigger a file download from in-memory text. */
export function download(filename: string, text: string, type = "text/plain") {
  const blob = new Blob([type === "text/csv" ? "﻿" + text : text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function cell(value: unknown) {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Generic CSV from a header row and data rows. */
export function toCsv(header: string[], rows: unknown[][]) {
  return [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

const name = (list: { id: string; name: { en: string } }[], id: string) => list.find((item) => item.id === id)?.name.en ?? id;

/** One row per job, Excel-friendly (UTF-8 BOM added by download()). */
export function jobsCsv(jobs: Job[]) {
  const header = [
    "Job", "Service date", "Stage", "Client", "Phone", "Address", "Termination", "Dryer",
    "Unit", "Before", "After", "Before CFM", "After CFM", "Recovery %", "Equivalent ft", "CO ppm",
    "Hazards", "Work", "Subtotal", "Discount", "Tax", "Tip", "Total", "Deposit", "Balance",
    "Pay status", "Pay method", "Paid at", "Minutes on site", "Tags", "Notes",
  ];
  const rows = jobs.map((job) => {
    const m = jobMetrics(job);
    const sum = totals(job);
    return [
      job.id, job.serviceDate, job.stage, job.clientName, job.clientPhone, job.clientAddress,
      name(TERMINATIONS, job.termination), name(DRYERS, job.dryer),
      job.unit, job.airBefore, job.airAfter, Math.round(m.beforeCfm), Math.round(m.afterCfm), m.pct ?? "",
      equivalentLength(job), job.coPpm || "",
      job.hazards.map((id) => name(HAZARDS, id)).join("; "),
      job.actions.map((id) => name(ACTIONS, id)).join("; "),
      sum.subtotal.toFixed(2), sum.discount.toFixed(2), sum.tax.toFixed(2), sum.tip.toFixed(2), sum.total.toFixed(2),
      sum.deposit.toFixed(2), sum.balance.toFixed(2),
      job.payStatus, job.payMethod, job.paidAt ?? "", clockMinutes(job.clock) || "", job.tags.join(" "), job.notes,
    ];
  });
  return toCsv(header, rows);
}
