import { todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import { holdsSlot } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import { draftOn, exportIcs } from "./common";
import { useScheduleUi, type ScheduleView } from "./state";
import { remindersQueue } from "./Tools";

/** Every live appointment from today on, for the "export calendar" command and button. */
export function upcomingAppointments() {
  const today = todayISO();
  return useDvs
    .getState()
    .appointments.filter((appt) => appt.date >= today && holdsSlot(appt))
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Schedule", "יומן");
  const app = useDvs.getState();
  const ui = useScheduleUi.getState();

  const show = (view: ScheduleView) => () => {
    app.setScreen("schedule");
    ui.setView(view);
    ui.setCursor(todayISO());
  };
  const reminders = remindersQueue(app.appointments).length;

  const commands: Command[] = [
    {
      id: "sched-new",
      group,
      title: L("New appointment", "תור חדש"),
      keywords: "book appointment add schedule booking תור קביעה",
      run: () => {
        app.setScreen("schedule");
        ui.edit(draftOn(todayISO()), true);
      },
    },
    { id: "sched-today", group, title: L("Schedule: today", "יומן: היום"), keywords: "day calendar", run: show("day") },
    { id: "sched-week", group, title: L("Schedule: week", "יומן: שבוע"), keywords: "calendar", run: show("week") },
    { id: "sched-month", group, title: L("Schedule: month", "יומן: חודש"), keywords: "calendar", run: show("month") },
    { id: "sched-agenda", group, title: L("Schedule: agenda", "יומן: רשימה"), keywords: "upcoming list", run: show("agenda") },
    {
      id: "sched-reminders",
      group,
      title: L("Send tomorrow's reminders", "שלח תזכורות למחר"),
      keywords: "whatsapp remind tomorrow message",
      hint: reminders ? String(reminders) : undefined,
      run: () => {
        app.setScreen("schedule");
        ui.openPanel("reminders");
      },
    },
    {
      id: "sched-timeoff",
      group,
      title: L("Block time off", "חסימת זמן / חופש"),
      keywords: "day off vacation lunch block unavailable holiday חופש חסימה",
      run: () => {
        app.setScreen("schedule");
        ui.openPanel("timeoff");
      },
    },
    {
      id: "sched-waitlist",
      group,
      title: L("Waitlist", "רשימת המתנה"),
      keywords: "waitlist waiting earlier slot cancellation המתנה",
      hint: app.settings.waitlist?.length ? String(app.settings.waitlist.length) : undefined,
      run: () => {
        app.setScreen("schedule");
        ui.openPanel("waitlist");
      },
    },
    {
      id: "sched-ics",
      group,
      title: L("Export calendar (.ics)", "ייצוא יומן (.ics)"),
      keywords: "ical ics google calendar outlook export download",
      run: () => exportIcs(upcomingAppointments(), lang, "dvs-schedule"),
    },
  ];
  return commands;
});
