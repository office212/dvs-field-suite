import { addMonthsISO, formatISODate, formatMonthYear, money, totals } from "./calc";
import type { Appointment, Job, Settings } from "./types";

export type TemplateVars = Record<string, string>;

/** Replace {name}-style placeholders; unknown ones are left visible so the tech notices. */
export function fillTemplate(body: string, vars: TemplateVars) {
  return body.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars && vars[key] !== "" ? vars[key] : whole));
}

/** Placeholders every template can use. */
export const TEMPLATE_KEYS = [
  "name",
  "tech",
  "biz",
  "phone",
  "address",
  "date",
  "time",
  "eta",
  "job",
  "total",
  "balance",
  "link",
  "next",
  "site",
  "email",
] as const;

export function baseVars(settings: Settings): TemplateVars {
  return {
    tech: settings.techName,
    biz: settings.businessName || "Dryer Vent Services",
    phone: settings.phone,
    link: settings.reviewLink,
    eta: "20",
    site: settings.site,
    email: settings.email,
  };
}

export function jobVars(job: Job, settings: Settings): TemplateVars {
  const sum = totals(job);
  return {
    ...baseVars(settings),
    name: job.clientName.trim().split(/\s+/)[0] || "there",
    address: job.clientAddress,
    date: formatISODate(job.serviceDate, "en-US"),
    job: job.id,
    total: money(sum.total),
    balance: money(sum.balance),
    next: formatMonthYear(addMonthsISO(job.serviceDate, settings.reminderMonths > 0 ? settings.reminderMonths : 12), "en-US"),
  };
}

export function apptVars(appt: Appointment, settings: Settings): TemplateVars {
  return {
    ...baseVars(settings),
    name: appt.clientName.trim().split(/\s+/)[0] || "there",
    address: appt.clientAddress,
    date: formatISODate(appt.date, "en-US"),
    time: appt.time,
  };
}

/* ------------------------------------------------------------------ */
/* Placeholder help and checks                                         */
/* ------------------------------------------------------------------ */

/** What each placeholder turns into, for the template editor and library. */
export const TEMPLATE_KEY_HELP: Record<(typeof TEMPLATE_KEYS)[number], { en: string; he: string }> = {
  name: { en: "Client's first name", he: "שם פרטי של הלקוח" },
  tech: { en: "Your name", he: "השם שלך" },
  biz: { en: "Business name", he: "שם העסק" },
  phone: { en: "Business phone", he: "טלפון העסק" },
  address: { en: "Service address", he: "כתובת השירות" },
  date: { en: "Visit date", he: "תאריך הביקור" },
  time: { en: "Arrival time", he: "שעת הגעה" },
  eta: { en: "Minutes away", he: "דקות עד ההגעה" },
  job: { en: "Job number", he: "מספר עבודה" },
  total: { en: "Job total", he: "סכום העבודה" },
  balance: { en: "Open balance", he: "יתרה פתוחה" },
  link: { en: "Google review link", he: "קישור לביקורת בגוגל" },
  next: { en: "Next cleaning due (month)", he: "הניקוי הבא (חודש)" },
  site: { en: "Website", he: "אתר" },
  email: { en: "Business email", he: "אימייל העסק" },
};

/** Placeholders in a body that are unknown, or known but empty for these values. */
export function templateIssues(body: string, vars: TemplateVars) {
  const unknown: string[] = [];
  const empty: string[] = [];
  const known = new Set<string>(TEMPLATE_KEYS);
  for (const match of body.matchAll(/\{(\w+)\}/g)) {
    const key = match[1];
    if (!known.has(key)) {
      if (!unknown.includes(key)) unknown.push(key);
    } else if (!vars[key] && !empty.includes(key)) empty.push(key);
  }
  return { unknown, empty };
}

/* ------------------------------------------------------------------ */
/* Ready-made library (en / es / he)                                    */
/* ------------------------------------------------------------------ */

export type LibraryTemplate = {
  id: string;
  group: "booking" | "visit" | "money" | "after" | "growth";
  name: { en: string; he: string };
  body: { en: string; es: string; he: string };
};

export const TEMPLATE_LIBRARY: LibraryTemplate[] = [
  {
    id: "lib-running-late",
    group: "booking",
    name: { en: "Running late", he: "מאחר קצת" },
    body: {
      en: "Hi {name}, it's {tech} from {biz}. The job before yours ran long, so I'm about {eta} minutes behind. Sorry for the wait, see you soon!",
      es: "Hola {name}, soy {tech} de {biz}. El trabajo anterior se alargó y voy unos {eta} minutos tarde. Disculpe la espera, ¡nos vemos pronto!",
      he: "שלום {name}, כאן {tech} מ-{biz}. העבודה הקודמת התארכה ואני מאחר בכ-{eta} דקות. סליחה על ההמתנה, נתראה בקרוב!",
    },
  },
  {
    id: "lib-weather",
    group: "booking",
    name: { en: "Weather reschedule", he: "דחייה בגלל מזג אוויר" },
    body: {
      en: "Hi {name}, {biz} here. With the weather today the roof work isn't safe, so I'd like to move your visit. What day this week works for you?",
      es: "Hola {name}, le escribe {biz}. Con el clima de hoy no es seguro trabajar en el techo, así que quisiera cambiar su visita. ¿Qué día de esta semana le queda bien?",
      he: "שלום {name}, כאן {biz}. מזג האוויר היום לא מאפשר עבודה בטוחה על הגג, אז אשמח להזיז את הביקור. איזה יום השבוע מתאים לכם?",
    },
  },
  {
    id: "lib-noshow",
    group: "booking",
    name: { en: "Missed you today", he: "לא הייתם בבית" },
    body: {
      en: "Hi {name}, {tech} from {biz}. I came by {address} for your {time} visit but couldn't reach anyone. Reply here and we'll find a new time.",
      es: "Hola {name}, soy {tech} de {biz}. Pasé por {address} para su visita de las {time} pero no encontré a nadie. Respóndame aquí y buscamos otro horario.",
      he: "שלום {name}, כאן {tech} מ-{biz}. הגעתי ל-{address} לביקור של {time} אבל לא היה מענה. השיבו כאן ונקבע מועד חדש.",
    },
  },
  {
    id: "lib-prep",
    group: "booking",
    name: { en: "How to get ready", he: "איך להתכונן לביקור" },
    body: {
      en: "Hi {name}, looking forward to {date}. To save time, please clear about 3 feet around the dryer and make sure we can reach the outside vent. Thanks! {biz}",
      es: "Hola {name}, lo esperamos el {date}. Para ahorrar tiempo, despeje un metro alrededor de la secadora y asegúrese de que podamos llegar a la salida exterior. ¡Gracias! {biz}",
      he: "שלום {name}, מחכים ל-{date}. כדי לחסוך זמן, פנו בבקשה כמטר סביב המייבש וודאו שאפשר להגיע ליציאה החיצונית. תודה! {biz}",
    },
  },
  {
    id: "lib-invoice",
    group: "money",
    name: { en: "Invoice sent", he: "נשלחה חשבונית" },
    body: {
      en: "Hi {name}, here is your invoice {job} from {biz} for {total}. Questions? Just reply. Thank you for your business!",
      es: "Hola {name}, le envío la factura {job} de {biz} por {total}. ¿Preguntas? Solo responda este mensaje. ¡Gracias por su preferencia!",
      he: "שלום {name}, מצורפת חשבונית {job} מ-{biz} על סך {total}. שאלות? פשוט השיבו כאן. תודה!",
    },
  },
  {
    id: "lib-paid",
    group: "money",
    name: { en: "Payment received", he: "התשלום התקבל" },
    body: {
      en: "Hi {name}, payment received for job {job}. Thank you! Your receipt is on its way. {biz}",
      es: "Hola {name}, recibimos el pago del trabajo {job}. ¡Gracias! Le enviamos el recibo enseguida. {biz}",
      he: "שלום {name}, התשלום על עבודה {job} התקבל. תודה! הקבלה בדרך. {biz}",
    },
  },
  {
    id: "lib-overdue",
    group: "money",
    name: { en: "Overdue, friendly", he: "תזכורת חוב ידידותית" },
    body: {
      en: "Hi {name}, a quick note from {biz}: the balance of {balance} for job {job} is past due. If it's already sent, thank you and please ignore this. Otherwise you can pay by Zelle to {phone}.",
      es: "Hola {name}, un recordatorio de {biz}: el saldo de {balance} del trabajo {job} está vencido. Si ya lo envió, gracias y no haga caso a este mensaje. Si no, puede pagar por Zelle al {phone}.",
      he: "שלום {name}, תזכורת קטנה מ-{biz}: היתרה של {balance} עבור עבודה {job} עברה את מועד התשלום. אם כבר שילמתם, תודה ואפשר להתעלם. אחרת אפשר לשלם ב-Zelle ל-{phone}.",
    },
  },
  {
    id: "lib-aftercare",
    group: "after",
    name: { en: "After-service care", he: "טיפים אחרי השירות" },
    body: {
      en: "Thanks again, {name}! Two habits keep the vent clear: empty the lint screen every load, and keep the outside hood free of snow and leaves. Next cleaning due around {next}. {tech}, {biz}",
      es: "¡Gracias de nuevo, {name}! Dos hábitos mantienen el ducto limpio: vacíe el filtro de pelusa en cada carga y mantenga la salida exterior libre de nieve y hojas. Próxima limpieza alrededor de {next}. {tech}, {biz}",
      he: "תודה שוב, {name}! שני הרגלים שומרים על הצינור נקי: לרוקן את מסנן המוך בכל הפעלה, ולשמור על היציאה החיצונית פנויה משלג ועלים. הניקוי הבא בסביבות {next}. {tech}, {biz}",
    },
  },
  {
    id: "lib-review",
    group: "after",
    name: { en: "Review request", he: "בקשת ביקורת" },
    body: {
      en: "Hi {name}, thank you for having us! If you were happy with the service, a quick Google review helps a small local business a lot: {link}",
      es: "Hola {name}, ¡gracias por recibirnos! Si quedó contento con el servicio, una reseña rápida en Google ayuda mucho a un pequeño negocio local: {link}",
      he: "שלום {name}, תודה שאירחתם אותנו! אם נהניתם מהשירות, ביקורת קצרה בגוגל עוזרת מאוד לעסק קטן ומקומי: {link}",
    },
  },
  {
    id: "lib-warranty",
    group: "after",
    name: { en: "Warranty reminder", he: "תזכורת אחריות" },
    body: {
      en: "Hi {name}, just a reminder that the parts and work from job {job} are under our workmanship warranty. If anything seems off, call {phone} and mention {job}.",
      es: "Hola {name}, le recordamos que las piezas y el trabajo del {job} tienen nuestra garantía de mano de obra. Si nota algo raro, llame al {phone} y mencione {job}.",
      he: "שלום {name}, תזכורת שהחלקים והעבודה מעבודה {job} באחריות שלנו. אם משהו נראה לא תקין, התקשרו ל-{phone} וציינו {job}.",
    },
  },
  {
    id: "lib-referral",
    group: "growth",
    name: { en: "Referral thank-you", he: "תודה על המלצה" },
    body: {
      en: "Hi {name}, thank you for sending a neighbor our way! Referrals keep {biz} going. Your next cleaning gets priority booking. {tech}",
      es: "Hola {name}, ¡gracias por recomendarnos a un vecino! Las recomendaciones hacen crecer a {biz}. Su próxima limpieza tendrá prioridad en la agenda. {tech}",
      he: "שלום {name}, תודה שהמלצתם עלינו לשכן! המלצות הן מה שמחזיק את {biz}. בניקוי הבא תקבלו עדיפות בתיאום. {tech}",
    },
  },
  {
    id: "lib-plan",
    group: "growth",
    name: { en: "Service plan offer", he: "הצעה לתוכנית שירות" },
    body: {
      en: "Hi {name}, {biz} here. Want to never think about the dryer vent again? Our yearly plan books your cleaning automatically and members get priority. Want the details?",
      es: "Hola {name}, le escribe {biz}. ¿Quiere olvidarse del ducto de la secadora? Con nuestro plan anual su limpieza se agenda sola y los miembros tienen prioridad. ¿Le paso los detalles?",
      he: "שלום {name}, כאן {biz}. רוצים לא לחשוב יותר על צינור המייבש? בתוכנית השנתית הניקוי נקבע אוטומטית וחברים מקבלים עדיפות. לשלוח פרטים?",
    },
  },
  {
    id: "lib-seasonal",
    group: "growth",
    name: { en: "Seasonal check-in", he: "פנייה עונתית" },
    body: {
      en: "Hi {name}, winter is the busiest season for dryer fires. It's been a while since we cleaned your vent at {address}. Want me to fit you in? {tech}, {biz} {phone}",
      es: "Hola {name}, el invierno es la temporada con más incendios de secadoras. Hace tiempo que limpiamos su ducto en {address}. ¿Le busco un espacio? {tech}, {biz} {phone}",
      he: "שלום {name}, החורף הוא העונה העמוסה ביותר בשריפות מייבשים. עבר זמן מאז שניקינו את הצינור ב-{address}. לקבוע לכם תור? {tech}, {biz} {phone}",
    },
  },
];
