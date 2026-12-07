import { catalogItem } from "./content";
import type { CatalogItem } from "./content";
import type { Inspection, InspectionAnswer, Job, Localized, ReportLang, UiLang } from "./types";

/**
 * Code and safety inspection of a dryer exhaust run.
 *
 * The checklist follows the common residential requirements for clothes dryer
 * exhaust (IRC M1502, IMC 504, and NFPA 211-style practice). It is a field
 * guide, not legal advice: the code the local authority adopted, and the
 * dryer's own installation manual, always win.
 */

export type Severity = "hazard" | "major" | "minor";

export type InspectionGroupId =
  | "material"
  | "joints"
  | "transition"
  | "length"
  | "termination"
  | "support"
  | "booster"
  | "lint"
  | "gas"
  | "makeup";

export type InspectionItem = {
  id: string;
  group: InspectionGroupId;
  severity: Severity;
  text: Localized;
  why: Localized;
  fix: Localized;
  /** Price-book lines that usually fix this (looked up by id in the catalog). */
  addons?: string[];
};

export type InspectionGroup = {
  id: InspectionGroupId;
  name: Localized;
  /** Only applies to gas dryers. */
  gasOnly?: boolean;
};

export const CODE_DISCLAIMER: Localized = {
  en: "Based on common code requirements (IRC M1502 / IMC 504). The local code and the dryer's install manual win. This is a field inspection, not a legal opinion.",
  es: "Basado en requisitos comunes del código (IRC M1502 / IMC 504). Prevalecen el código local y el manual de instalación de la secadora. Es una inspección de campo, no una opinión legal.",
  he: "מבוסס על דרישות תקן נפוצות (IRC M1502 / IMC 504). התקן המקומי והוראות ההתקנה של המייבש קובעים. זו בדיקת שטח ולא חוות דעת משפטית.",
};

export const INSPECTION_GROUPS: InspectionGroup[] = [
  { id: "material", name: { en: "Duct material & size", es: "Material y tamaño del ducto", he: "חומר וקוטר התעלה" } },
  { id: "joints", name: { en: "Joints", es: "Uniones", he: "חיבורים" } },
  { id: "transition", name: { en: "Transition duct", es: "Manguera de conexión", he: "צינור המעבר" } },
  { id: "length", name: { en: "Length", es: "Longitud", he: "אורך" } },
  { id: "termination", name: { en: "Termination", es: "Salida exterior", he: "יציאה חיצונית" } },
  { id: "support", name: { en: "Support & clearances", es: "Soporte y separaciones", he: "תמיכה ומרווחים" } },
  { id: "booster", name: { en: "Booster fan (if used)", es: "Ventilador auxiliar (si hay)", he: "מאוורר מגבר (אם יש)" } },
  { id: "lint", name: { en: "Lint trap", es: "Filtro de pelusa", he: "מסנן מוך" } },
  { id: "gas", name: { en: "Gas dryer", es: "Secadora a gas", he: "מייבש גז" }, gasOnly: true },
  { id: "makeup", name: { en: "Laundry closet air", es: "Aire del cuarto de lavado", he: "אוויר בארון הכביסה" } },
];

/** Virtual item for the measured length check (answered by the numbers, not a button). */
export const LENGTH_ITEM_ID = "len-run";

export const INSPECTION_ITEMS: InspectionItem[] = [
  /* Duct material & size */
  {
    id: "mat-rigid",
    group: "material",
    severity: "hazard",
    text: {
      en: "Concealed duct is smooth-wall rigid metal (no plastic, vinyl or foil)",
      es: "El ducto oculto es de metal rígido liso (sin plástico, vinilo ni foil)",
      he: "התעלה הסמויה ממתכת קשיחה וחלקה (בלי פלסטיק, ויניל או נייר כסף)",
    },
    why: {
      en: "Plastic and foil sag, trap lint and burn. Inside a wall a fire spreads before anyone sees it.",
      es: "El plástico y el foil se hunden, atrapan pelusa y se queman. Dentro de una pared el fuego se propaga sin que nadie lo vea.",
      he: "פלסטיק ונייר כסף שוקעים, אוספים מוך ונשרפים. בתוך קיר אש מתפשטת לפני שמישהו רואה.",
    },
    fix: {
      en: "Replace the hidden section with 4 in. rigid metal duct (28 gauge or heavier).",
      es: "Reemplazar el tramo oculto con ducto rígido de metal de 4 in (calibre 28 o más grueso).",
      he: "להחליף את הקטע הסמוי בתעלת מתכת קשיחה 4 אינץ' (עובי 28 gauge ומעלה).",
    },
  },
  {
    id: "mat-size",
    group: "material",
    severity: "major",
    text: {
      en: "4 in. nominal diameter the whole way, never reduced",
      es: "Diámetro nominal de 4 in en todo el recorrido, sin reducciones",
      he: "קוטר 4 אינץ' לכל האורך, בלי הצרות",
    },
    why: {
      en: "A smaller duct slows the air, so lint settles and the dryer runs hot.",
      es: "Un ducto más chico frena el aire, la pelusa se acumula y la secadora se calienta.",
      he: "תעלה צרה מאטה את האוויר, המוך שוקע והמייבש מתחמם.",
    },
    fix: {
      en: "Re-run the reduced section at full 4 in.",
      es: "Rehacer el tramo reducido a 4 in completas.",
      he: "להחליף את הקטע המוצר בקוטר 4 אינץ' מלא.",
    },
  },
  {
    id: "mat-intact",
    group: "material",
    severity: "major",
    text: {
      en: "Duct intact: no holes, open seams, separations or crushed sections",
      es: "Ducto intacto: sin agujeros, costuras abiertas, separaciones ni tramos aplastados",
      he: "התעלה שלמה: בלי חורים, תפרים פתוחים, ניתוקים או קטעים מעוכים",
    },
    why: {
      en: "Leaks blow hot, damp lint into walls and ceilings; a crushed spot is where clogs start.",
      es: "Las fugas soplan pelusa caliente y húmeda dentro de paredes y techos; un tramo aplastado es donde empiezan los tapones.",
      he: "דליפה מפזרת מוך חם ולח בתוך קירות ותקרות; נקודה מעוכה היא המקום שבו מתחילה סתימה.",
    },
    fix: {
      en: "Reconnect and seal the joint, or replace the damaged length.",
      es: "Reconectar y sellar la unión, o reemplazar el tramo dañado.",
      he: "לחבר מחדש ולאטום, או להחליף את הקטע הפגוע.",
    },
  },

  /* Joints */
  {
    id: "jt-screws",
    group: "joints",
    severity: "major",
    text: {
      en: "No screws or fasteners sticking into the airflow",
      es: "Sin tornillos ni sujetadores que entren en el flujo de aire",
      he: "אין ברגים או מחברים שבולטים לתוך זרם האוויר",
    },
    why: {
      en: "Screw tips catch lint and build a plug from the inside.",
      es: "Las puntas de los tornillos atrapan pelusa y forman un tapón por dentro.",
      he: "קצות ברגים תופסים מוך ובונים סתימה מבפנים.",
    },
    fix: {
      en: "Remove the screws; hold joints with foil tape or clamps.",
      es: "Quitar los tornillos; sujetar las uniones con cinta de aluminio o abrazaderas.",
      he: "להוציא את הברגים ולחבר עם סרט אלומיניום או חבקים.",
    },
  },
  {
    id: "jt-tape",
    group: "joints",
    severity: "minor",
    text: {
      en: "Joints sealed with foil tape or clamps, not cloth duct tape",
      es: "Uniones selladas con cinta de aluminio o abrazaderas, no cinta de tela (duct tape)",
      he: "החיבורים אטומים בסרט אלומיניום או חבקים, לא בדאקט טייפ מבד",
    },
    why: {
      en: "Cloth duct tape dries out in the heat and lets go.",
      es: "La cinta de tela se reseca con el calor y se despega.",
      he: "דאקט טייפ מתייבש מהחום ומשתחרר.",
    },
    fix: {
      en: "Re-seal the joints with UL 181 foil tape.",
      es: "Volver a sellar las uniones con cinta de aluminio UL 181.",
      he: "לאטום מחדש בסרט אלומיניום UL 181.",
    },
  },
  {
    id: "jt-direction",
    group: "joints",
    severity: "minor",
    text: {
      en: "Male ends point in the direction of airflow",
      es: "Los extremos macho apuntan en la dirección del flujo",
      he: "הקצוות הזכריים פונים בכיוון זרימת האוויר",
    },
    why: {
      en: "Backwards joints leave a lip that catches lint at every seam.",
      es: "Las uniones al revés dejan un borde que atrapa pelusa en cada empalme.",
      he: "חיבור הפוך משאיר שפה שתופסת מוך בכל תפר.",
    },
    fix: {
      en: "Flip the reversed sections so each one slides into the next going outward.",
      es: "Invertir los tramos al revés para que cada uno entre en el siguiente hacia afuera.",
      he: "להפוך את הקטעים ההפוכים כך שכל קטע נכנס לבא אחריו בכיוון החוצה.",
    },
  },

  /* Transition duct */
  {
    id: "tr-listed",
    group: "transition",
    severity: "major",
    text: {
      en: "Transition duct is listed and labeled (UL 2158A), metal, not vinyl or thin foil",
      es: "La manguera de conexión está listada (UL 2158A), es metálica, no vinilo ni foil delgado",
      he: "צינור המעבר מאושר ומסומן (UL 2158A), ממתכת, לא ויניל או נייר כסף דק",
    },
    why: {
      en: "Unlisted hoses melt or tear and are the most common start of a dryer fire.",
      es: "Las mangueras no listadas se derriten o rompen y son el inicio más común de un incendio de secadora.",
      he: "צינורות לא מאושרים נמסים או נקרעים, והם נקודת המוצא הנפוצה ביותר לשריפת מייבש.",
    },
    fix: {
      en: "Swap in a UL 2158A semi-rigid aluminum transition.",
      es: "Instalar una conexión de aluminio semirrígido UL 2158A.",
      he: "להחליף לצינור אלומיניום חצי קשיח UL 2158A.",
    },
    addons: ["c4"],
  },
  {
    id: "tr-length",
    group: "transition",
    severity: "major",
    text: {
      en: "Transition is 8 ft or shorter",
      es: "La conexión mide 8 ft o menos",
      he: "צינור המעבר באורך 8 רגל או פחות",
    },
    why: {
      en: "Long flex runs sag and ripple, which is where lint piles up.",
      es: "Los tramos flexibles largos se hunden y se arrugan, y ahí se junta la pelusa.",
      he: "צינור גמיש ארוך שוקע ומתקמט, ושם המוך מצטבר.",
    },
    fix: {
      en: "Shorten the transition; move the dryer or add rigid duct for the rest.",
      es: "Acortar la conexión; acercar la secadora o completar con ducto rígido.",
      he: "לקצר את צינור המעבר; לקרב את המייבש או להשלים בתעלה קשיחה.",
    },
    addons: ["c4"],
  },
  {
    id: "tr-concealed",
    group: "transition",
    severity: "hazard",
    text: {
      en: "Transition is not hidden inside a wall, floor or ceiling",
      es: "La conexión no está oculta dentro de pared, piso o techo",
      he: "צינור המעבר לא מוסתר בתוך קיר, רצפה או תקרה",
    },
    why: {
      en: "Flex duct in a cavity can't be inspected or cleaned and burns through fast.",
      es: "El flexible dentro de una cavidad no se puede revisar ni limpiar y se quema rápido.",
      he: "צינור גמיש בתוך חלל אי אפשר לבדוק או לנקות, והוא נשרף מהר.",
    },
    fix: {
      en: "Replace the concealed flex with rigid metal; keep flex only in the open behind the dryer.",
      es: "Reemplazar el flexible oculto con metal rígido; dejar flexible solo a la vista detrás de la secadora.",
      he: "להחליף את הגמיש הסמוי במתכת קשיחה; גמיש רק בגלוי מאחורי המייבש.",
    },
  },
  {
    id: "tr-crushed",
    group: "transition",
    severity: "major",
    text: {
      en: "Transition is not crushed, kinked or sagging behind the dryer",
      es: "La conexión no está aplastada, doblada ni colgando detrás de la secadora",
      he: "צינור המעבר לא מעוך, מקופל או שוקע מאחורי המייבש",
    },
    why: {
      en: "One kink can cut airflow in half and doubles drying time.",
      es: "Un solo doblez puede cortar el flujo a la mitad y duplica el tiempo de secado.",
      he: "קיפול אחד יכול לחתוך את זרימת האוויר בחצי ולהכפיל את זמן הייבוש.",
    },
    fix: {
      en: "Reset the dryer with a short, straight semi-rigid transition or a periscope.",
      es: "Reubicar la secadora con una conexión semirrígida corta y recta o un periscopio.",
      he: "להחזיר את המייבש עם צינור מעבר חצי קשיח קצר וישר או פריסקופ.",
    },
    addons: ["c4"],
  },

  /* Length */
  {
    id: "len-label",
    group: "length",
    severity: "minor",
    text: {
      en: "If the run relies on the manufacturer's longer limit, a permanent label within 6 ft of the connection says so",
      es: "Si el recorrido usa el límite mayor del fabricante, hay una etiqueta permanente a 6 ft de la conexión",
      he: "אם המסלול נשען על אורך מרבי של היצרן, יש מדבקה קבועה עד 6 רגל מהחיבור",
    },
    why: {
      en: "The next person who swaps the dryer needs to know the run only works with certain models.",
      es: "Quien cambie la secadora después debe saber que el recorrido solo sirve con ciertos modelos.",
      he: "מי שיחליף את המייבש בעתיד צריך לדעת שהמסלול מתאים רק לדגמים מסוימים.",
    },
    fix: {
      en: "Add a permanent label with the developed length near the dryer connection.",
      es: "Colocar una etiqueta permanente con la longitud equivalente cerca de la conexión.",
      he: "להדביק ליד החיבור מדבקה קבועה עם האורך המחושב.",
    },
  },

  /* Termination */
  {
    id: "term-outside",
    group: "termination",
    severity: "hazard",
    text: {
      en: "Exhausts outside the building, not into an attic, crawlspace, garage or chimney",
      es: "Descarga afuera del edificio, no en ático, sótano bajo, garaje ni chimenea",
      he: "הפליטה יוצאת אל מחוץ לבניין, לא לעליית גג, חלל זחילה, מוסך או ארובה",
    },
    why: {
      en: "Venting indoors fills the cavity with lint and moisture; for gas dryers it also brings CO inside.",
      es: "Ventilar adentro llena la cavidad de pelusa y humedad; con gas también mete CO a la casa.",
      he: "פליטה פנימה ממלאת את החלל במוך ולחות; במייבש גז היא גם מכניסה CO הביתה.",
    },
    fix: {
      en: "Extend the duct to a proper exterior wall or roof termination.",
      es: "Extender el ducto hasta una salida exterior adecuada en pared o techo.",
      he: "להאריך את התעלה עד יציאה תקנית בקיר חיצוני או בגג.",
    },
    addons: ["c6"],
  },
  {
    id: "term-damper",
    group: "termination",
    severity: "major",
    text: {
      en: "Backdraft damper is present and swings freely",
      es: "Hay compuerta antirretorno y se mueve libremente",
      he: "יש מדף נגד זרימה חוזרת והוא נפתח בחופשיות",
    },
    why: {
      en: "Without it cold air, rain and animals come in; a stuck one holds the exhaust back.",
      es: "Sin ella entran aire frío, lluvia y animales; si está trabada frena la salida.",
      he: "בלעדיו נכנסים קור, גשם ובעלי חיים; מדף תקוע עוצר את הפליטה.",
    },
    fix: {
      en: "Free the damper or replace the exterior hood.",
      es: "Liberar la compuerta o reemplazar la capota exterior.",
      he: "לשחרר את המדף או להחליף את המכסה החיצוני.",
    },
    addons: ["c6"],
  },
  {
    id: "term-screen",
    group: "termination",
    severity: "major",
    text: {
      en: "No screen or mesh over the termination",
      es: "Sin malla ni rejilla en la salida",
      he: "אין רשת על פתח היציאה",
    },
    why: {
      en: "Screens catch lint and choke the vent within months.",
      es: "Las mallas atrapan pelusa y tapan la salida en pocos meses.",
      he: "רשת תופסת מוך וחונקת את הפתח תוך חודשים.",
    },
    fix: {
      en: "Remove the screen; fit a louvered hood or a code-approved pest guard instead.",
      es: "Quitar la malla; instalar una capota con persianas o un protector aprobado.",
      he: "להסיר את הרשת ולהתקין מכסה עם תריסים או מגן מזיקים מאושר.",
    },
    addons: ["c6"],
  },
  {
    id: "term-clearance",
    group: "termination",
    severity: "minor",
    text: {
      en: "At least 3 ft from doors, windows and other openings into the building",
      es: "Al menos 3 ft de puertas, ventanas y otras aberturas",
      he: "לפחות 3 רגל מדלתות, חלונות ופתחים אחרים לבניין",
    },
    why: {
      en: "Exhaust next to a window or door blows lint, moisture and, with gas, CO back inside.",
      es: "La descarga junto a una ventana o puerta devuelve pelusa, humedad y, con gas, CO.",
      he: "פליטה ליד חלון או דלת מחזירה פנימה מוך, לחות ובגז גם CO.",
    },
    fix: {
      en: "Relocate the termination to keep 3 ft of clearance.",
      es: "Mover la salida para dejar 3 ft de separación.",
      he: "להעביר את היציאה כך שיישמר מרווח של 3 רגל.",
    },
  },
  {
    id: "term-clear",
    group: "termination",
    severity: "major",
    text: {
      en: "Cap opening clear of lint, nests, snow and plants",
      es: "Salida libre de pelusa, nidos, nieve y plantas",
      he: "פתח היציאה פנוי ממוך, קינים, שלג וצמחייה",
    },
    why: {
      en: "A blocked cap is a blocked dryer, no matter how clean the duct is.",
      es: "Una salida tapada es una secadora tapada, por limpio que esté el ducto.",
      he: "פתח סתום הוא מייבש סתום, לא משנה כמה התעלה נקייה.",
    },
    fix: {
      en: "Clear the cap; remove and sanitize any nest.",
      es: "Despejar la salida; retirar y sanitizar cualquier nido.",
      he: "לפנות את הפתח; להוציא קן ולחטא.",
    },
    addons: ["c7"],
  },
  {
    id: "term-seal",
    group: "termination",
    severity: "minor",
    text: {
      en: "Wall or roof penetration sealed around the duct",
      es: "Paso por pared o techo sellado alrededor del ducto",
      he: "מעבר הקיר או הגג אטום סביב התעלה",
    },
    why: {
      en: "An open gap lets in drafts, water and mice.",
      es: "Un hueco abierto deja entrar corrientes, agua y ratones.",
      he: "פתח לא אטום מכניס רוח, מים ועכברים.",
    },
    fix: {
      en: "Seal with fireblock foam and copper mesh.",
      es: "Sellar con espuma cortafuego y malla de cobre.",
      he: "לאטום בקצף חסין אש ורשת נחושת.",
    },
    addons: ["c5"],
  },

  /* Support & clearances */
  {
    id: "sup-12ft",
    group: "support",
    severity: "minor",
    text: {
      en: "Duct supported and secured at least every 12 ft",
      es: "Ducto soportado y fijado al menos cada 12 ft",
      he: "התעלה נתמכת ומקובעת לפחות כל 12 רגל",
    },
    why: {
      en: "Sagging sections hold water and lint and pull joints apart.",
      es: "Los tramos colgados juntan agua y pelusa y separan las uniones.",
      he: "קטעים שוקעים אוספים מים ומוך ומפרקים חיבורים.",
    },
    fix: {
      en: "Add hangers or straps; no sheet metal screws through the duct.",
      es: "Agregar colgadores o flejes; sin tornillos que atraviesen el ducto.",
      he: "להוסיף תליות או רצועות, בלי ברגי פח דרך התעלה.",
    },
  },
  {
    id: "sup-shield",
    group: "support",
    severity: "minor",
    text: {
      en: "Shield plates where the duct runs close to the face of studs or joists",
      es: "Placas protectoras donde el ducto pasa cerca del borde de montantes o vigas",
      he: "פלטות הגנה במקום שהתעלה עוברת קרוב לפני הקורות",
    },
    why: {
      en: "Without them a nail or screw from the next renovation goes straight into the duct.",
      es: "Sin ellas, un clavo o tornillo de la próxima remodelación perfora el ducto.",
      he: "בלעדיהן מסמר או בורג בשיפוץ הבא חודר ישר לתעלה.",
    },
    fix: {
      en: "Install steel shield plates over the framing where the duct passes.",
      es: "Colocar placas de acero sobre la estructura donde pasa el ducto.",
      he: "להתקין פלטות פלדה על הקורות במקום מעבר התעלה.",
    },
  },
  {
    id: "sup-combustibles",
    group: "support",
    severity: "minor",
    text: {
      en: "Clearance to combustibles kept as the dryer manual requires; nothing stored on the duct",
      es: "Separación a materiales combustibles según el manual; nada apoyado sobre el ducto",
      he: "נשמר מרווח מחומרים דליקים לפי הוראות היצרן; שום דבר לא מונח על התעלה",
    },
    why: {
      en: "Boxes and clothes against a hot duct are fuel right where the heat is.",
      es: "Cajas y ropa contra un ducto caliente son combustible justo donde está el calor.",
      he: "קרטונים ובגדים צמודים לתעלה חמה הם דלק בדיוק במקום החם.",
    },
    fix: {
      en: "Clear storage away from the duct and dryer.",
      es: "Retirar lo almacenado lejos del ducto y la secadora.",
      he: "לפנות חפצים מהתעלה ומהמייבש.",
    },
  },

  /* Booster fan */
  {
    id: "bst-listed",
    group: "booster",
    severity: "major",
    text: {
      en: "Booster fan is listed for dryer exhaust (UL 705) and installed per its instructions",
      es: "El ventilador auxiliar está listado para secadoras (UL 705) e instalado según sus instrucciones",
      he: "מאוורר המגבר מאושר לפליטת מייבש (UL 705) ומותקן לפי ההוראות",
    },
    why: {
      en: "A generic inline fan has a motor in the lint stream and can ignite it.",
      es: "Un ventilador genérico tiene el motor en el paso de la pelusa y puede encenderla.",
      he: "למאוורר כללי יש מנוע בתוך זרם המוך, והוא עלול להצית אותו.",
    },
    fix: {
      en: "Replace it with a listed dryer exhaust booster.",
      es: "Reemplazarlo por un ventilador auxiliar listado para secadoras.",
      he: "להחליף במגבר מאושר לפליטת מייבש.",
    },
  },
  {
    id: "bst-indicator",
    group: "booster",
    severity: "minor",
    text: {
      en: "Booster has a working indicator or alarm the user can see",
      es: "El ventilador tiene un indicador o alarma visible que funciona",
      he: "למגבר יש נורית או התראה תקינה שהמשתמש רואה",
    },
    why: {
      en: "If the fan dies silently, the dryer pushes into a dead duct.",
      es: "Si el ventilador se apaga sin aviso, la secadora empuja contra un ducto muerto.",
      he: "אם המאוורר מת בשקט, המייבש דוחף לתעלה חסומה.",
    },
    fix: {
      en: "Wire in or repair the booster's monitor.",
      es: "Conectar o reparar el monitor del ventilador.",
      he: "לחבר או לתקן את מחוון המגבר.",
    },
  },

  /* Lint trap */
  {
    id: "lint-screen",
    group: "lint",
    severity: "major",
    text: {
      en: "Lint screen present, intact and clean",
      es: "Filtro de pelusa presente, entero y limpio",
      he: "מסנן המוך במקום, שלם ונקי",
    },
    why: {
      en: "A torn or missing screen sends lint straight into the duct.",
      es: "Un filtro roto o ausente manda la pelusa directo al ducto.",
      he: "מסנן קרוע או חסר שולח מוך ישר לתעלה.",
    },
    fix: {
      en: "Replace the lint screen with the manufacturer's part; clean it every load.",
      es: "Reemplazar el filtro con la pieza del fabricante; limpiarlo en cada carga.",
      he: "להחליף את המסנן בחלק מקורי ולנקות אותו בכל הפעלה.",
    },
  },
  {
    id: "lint-housing",
    group: "lint",
    severity: "minor",
    text: {
      en: "Lint trap housing and blower area clear",
      es: "Carcasa del filtro y zona del ventilador despejadas",
      he: "בית המסנן ואזור המפוח נקיים",
    },
    why: {
      en: "Lint packed below the screen sits right next to the heat source.",
      es: "La pelusa acumulada bajo el filtro queda junto a la fuente de calor.",
      he: "מוך שנדחס מתחת למסנן יושב ממש ליד גוף החימום.",
    },
    fix: {
      en: "Deep-clean the housing and cavity.",
      es: "Limpieza profunda de la carcasa y la cavidad.",
      he: "ניקוי יסודי של בית המסנן והחלל.",
    },
  },

  /* Gas dryer */
  {
    id: "gas-co",
    group: "gas",
    severity: "hazard",
    text: {
      en: "No carbon monoxide in the laundry area while the dryer runs",
      es: "Sin monóxido de carbono en el área de lavado con la secadora en marcha",
      he: "אין פחמן חד-חמצני באזור הכביסה כשהמייבש פועל",
    },
    why: {
      en: "A blocked gas dryer vent can push CO into the home. It has no smell.",
      es: "Un ducto tapado en una secadora a gas puede meter CO en la casa. No tiene olor.",
      he: "פליטה חסומה במייבש גז יכולה לדחוף CO הביתה. אין לו ריח.",
    },
    fix: {
      en: "Stop using the dryer, ventilate, and have the appliance serviced before use.",
      es: "Dejar de usar la secadora, ventilar y hacer revisar el equipo antes de usarlo.",
      he: "להפסיק להשתמש, לאוורר ולהזמין טכנאי למכשיר לפני שימוש נוסף.",
    },
  },
  {
    id: "gas-line",
    group: "gas",
    severity: "hazard",
    text: {
      en: "Gas connector is listed and not kinked; shutoff valve accessible; no leaks",
      es: "Conector de gas listado y sin dobleces; llave de paso accesible; sin fugas",
      he: "מחבר הגז מאושר ולא מקופל; ברז הניתוק נגיש; אין דליפות",
    },
    why: {
      en: "Moving the dryer for cleaning stresses the connector; a leak here is a fire and explosion risk.",
      es: "Mover la secadora para limpiar fuerza el conector; una fuga aquí es riesgo de incendio y explosión.",
      he: "הזזת המייבש לניקוי מעמיסה על המחבר; דליפה כאן היא סכנת שריפה ופיצוץ.",
    },
    fix: {
      en: "Shut the gas off and have a licensed plumber replace the connector.",
      es: "Cerrar el gas y que un plomero con licencia cambie el conector.",
      he: "לסגור את הגז ולהזמין אינסטלטור מוסמך להחלפת המחבר.",
    },
  },
  {
    id: "gas-air",
    group: "gas",
    severity: "major",
    text: {
      en: "Enough combustion air for the burner",
      es: "Suficiente aire de combustión para el quemador",
      he: "יש מספיק אוויר בעירה למבער",
    },
    why: {
      en: "A starved burner makes carbon monoxide.",
      es: "Un quemador sin aire produce monóxido de carbono.",
      he: "מבער שחסר לו אוויר מייצר פחמן חד-חמצני.",
    },
    fix: {
      en: "Add a louvered door or a combustion air opening.",
      es: "Agregar puerta con persianas o una abertura de aire de combustión.",
      he: "להוסיף דלת עם תריסים או פתח לאוויר בעירה.",
    },
  },

  /* Laundry closet */
  {
    id: "mk-air",
    group: "makeup",
    severity: "major",
    text: {
      en: "Closet or small laundry room has makeup air (louvered door, undercut or opening)",
      es: "El clóset o cuarto pequeño tiene aire de reposición (puerta con rejilla, ranura o abertura)",
      he: "לארון או לחדר כביסה קטן יש אוויר חלופי (דלת עם תריסים, מרווח או פתח)",
    },
    why: {
      en: "A dryer in a sealed closet can't move air out because none comes in.",
      es: "Una secadora en un clóset cerrado no puede sacar aire porque no entra.",
      he: "מייבש בארון סגור לא יכול להוציא אוויר כי לא נכנס אוויר.",
    },
    fix: {
      en: "Fit a louvered door or add a makeup air opening.",
      es: "Instalar puerta con rejilla o agregar una abertura de aire.",
      he: "להתקין דלת עם תריסים או להוסיף פתח לאוויר חלופי.",
    },
  },
];

/** The virtual length item: same shape as the others so lists and reports treat it alike. */
export const LENGTH_ITEM: InspectionItem = {
  id: LENGTH_ITEM_ID,
  group: "length",
  severity: "major",
  text: {
    en: "Developed length within the allowed maximum",
    es: "Longitud equivalente dentro del máximo permitido",
    he: "האורך המחושב בתוך המקסימום המותר",
  },
  why: {
    en: "Every foot and bend costs airflow. Past the limit lint settles faster than the dryer can push it out.",
    es: "Cada pie y cada codo restan flujo. Pasado el límite la pelusa se asienta más rápido de lo que la secadora la saca.",
    he: "כל רגל וכל כיפוף מורידים זרימה. מעבר לגבול המוך שוקע מהר יותר ממה שהמייבש מוציא.",
  },
  fix: {
    en: "Shorten the run or remove bends (reroute, or swap 90s for two 45s); a listed booster fan is the last resort.",
    es: "Acortar el recorrido o quitar codos (cambiar ruta o usar dos de 45° en vez de 90°); un ventilador listado es el último recurso.",
    he: "לקצר את המסלול או להוריד כיפופים (שינוי מסלול, או שני 45° במקום 90°); מגבר מאושר הוא פתרון אחרון.",
  },
};

export const SEVERITY_LABEL: Record<Severity, Localized> = {
  hazard: { en: "Hazard", es: "Peligro", he: "סכנה" },
  major: { en: "Major", es: "Importante", he: "חמור" },
  minor: { en: "Minor", es: "Menor", he: "קל" },
};

const SEVERITY_WEIGHT: Record<Severity, number> = { hazard: 5, major: 3, minor: 1 };

/* ------------------------------------------------------------------ */
/* Length                                                              */
/* ------------------------------------------------------------------ */

export const CODE_MAX_FT = 35;
export const FT_PER_90 = 5;
export const FT_PER_45 = 2.5;
export const TRANSITION_MAX_FT = 8;

type Run = Inspection["run"];

function num(value: unknown, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Developed (equivalent) length: straight feet plus 5 ft per 90° and 2.5 ft per 45° bend. */
export function developedLength(run: Pick<Run, "straightFt" | "elbows90" | "elbows45">) {
  const ft = num(run.straightFt) + num(run.elbows90) * FT_PER_90 + num(run.elbows45) * FT_PER_45;
  return Math.round(ft * 10) / 10;
}

/** The limit that applies: the manufacturer's when known, else the 35 ft code default. */
export function allowedLength(run: Pick<Run, "manufacturerMaxFt">) {
  const m = run.manufacturerMaxFt;
  return m !== null && Number.isFinite(m) && m > 0 ? m : CODE_MAX_FT;
}

export type LengthCheck = {
  developed: number;
  allowed: number;
  source: "code" | "manufacturer";
  /** Null until a run has been measured. */
  pass: boolean | null;
  /** developed / allowed, 0 when nothing measured. */
  ratio: number;
  /** True when within 10% of the limit. */
  tight: boolean;
  /** Feet left (negative when over). */
  margin: number;
};

export function lengthCheck(run: Run): LengthCheck {
  const developed = developedLength(run);
  const allowed = allowedLength(run);
  const measured = num(run.straightFt) > 0 || num(run.elbows90) + num(run.elbows45) > 0;
  const ratio = allowed > 0 ? developed / allowed : 0;
  return {
    developed,
    allowed,
    source: run.manufacturerMaxFt !== null && run.manufacturerMaxFt > 0 ? "manufacturer" : "code",
    pass: measured ? developed <= allowed : null,
    ratio,
    tight: measured && developed <= allowed && ratio >= 0.9,
    margin: Math.round((allowed - developed) * 10) / 10,
  };
}

/* ------------------------------------------------------------------ */
/* Create / read                                                       */
/* ------------------------------------------------------------------ */

const MATERIALS: Run["material"][] = ["rigid", "semi-rigid", "foil", "vinyl", "unknown"];

/** A fresh inspection, prefilled from what the visit already knows. */
export function newInspection(job?: Pick<Job, "ductFeet" | "elbows90" | "elbows45" | "hazards" | "dryer">): Inspection {
  const answers: Record<string, InspectionAnswer> = {};
  if (job && job.dryer !== "gas") for (const item of itemsIn("gas")) answers[item.id] = "na";
  return {
    at: new Date().toISOString(),
    answers,
    notes: {},
    run: {
      straightFt: num(job?.ductFeet),
      elbows90: num(job?.elbows90),
      elbows45: num(job?.elbows45),
      diameterIn: 4,
      material: job?.hazards.includes("h3") ? "foil" : "unknown",
      manufacturerMaxFt: null,
    },
  };
}

/**
 * Tolerant reader: whatever shape an older save or a half-written import has,
 * return a valid Inspection or null. Unknown answers and ids are dropped.
 */
export function readInspection(raw: unknown): Inspection | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const answers: Record<string, InspectionAnswer> = {};
  if (src.answers && typeof src.answers === "object") {
    for (const [id, value] of Object.entries(src.answers as Record<string, unknown>)) {
      if (value === "pass" || value === "fail" || value === "na") answers[id] = value;
    }
  }
  const notes: Record<string, string> = {};
  if (src.notes && typeof src.notes === "object") {
    for (const [id, value] of Object.entries(src.notes as Record<string, unknown>)) {
      if (typeof value === "string" && value.trim()) notes[id] = value;
    }
  }
  const run = (src.run && typeof src.run === "object" ? src.run : {}) as Record<string, unknown>;
  const material = MATERIALS.includes(run.material as Run["material"]) ? (run.material as Run["material"]) : "unknown";
  const maxFt = Number(run.manufacturerMaxFt);
  return {
    at: typeof src.at === "string" ? src.at : new Date().toISOString(),
    answers,
    notes,
    run: {
      straightFt: num(run.straightFt),
      elbows90: num(run.elbows90),
      elbows45: num(run.elbows45),
      diameterIn: num(run.diameterIn, 4) || 4,
      material,
      manufacturerMaxFt: run.manufacturerMaxFt !== null && Number.isFinite(maxFt) && maxFt > 0 ? maxFt : null,
    },
  };
}

export function itemsIn(group: InspectionGroupId) {
  return INSPECTION_ITEMS.filter((item) => item.group === group);
}

export function inspectionItem(id: string) {
  return id === LENGTH_ITEM_ID ? LENGTH_ITEM : INSPECTION_ITEMS.find((item) => item.id === id);
}

/** Every answer including the computed length check. */
export function effectiveAnswers(insp: Inspection): Record<string, InspectionAnswer> {
  const out = { ...insp.answers };
  const len = lengthCheck(insp.run);
  if (len.pass !== null) out[LENGTH_ITEM_ID] = len.pass ? "pass" : "fail";
  return out;
}

/* ------------------------------------------------------------------ */
/* Score                                                               */
/* ------------------------------------------------------------------ */

export type Grade = "A" | "B" | "C" | "D" | "F";

export type InspectionFailure = {
  item: InspectionItem;
  note: string;
  addons: CatalogItem[];
};

export type InspectionScore = {
  score: number;
  grade: Grade;
  verdict: "pass" | "needs-work" | "unsafe";
  answered: number;
  total: number;
  passed: number;
  failed: number;
  na: number;
  hazards: number;
  majors: number;
  minors: number;
  length: LengthCheck;
  failures: InspectionFailure[];
};

export function scoreInspection(insp: Inspection): InspectionScore {
  const answers = effectiveAnswers(insp);
  const all = [...INSPECTION_ITEMS, LENGTH_ITEM];
  let possible = 0;
  let earned = 0;
  let passed = 0;
  let na = 0;
  const failures: InspectionFailure[] = [];
  for (const item of all) {
    const answer = answers[item.id];
    if (!answer) continue;
    if (answer === "na") {
      na += 1;
      continue;
    }
    const weight = SEVERITY_WEIGHT[item.severity];
    possible += weight;
    if (answer === "pass") {
      earned += weight;
      passed += 1;
    } else {
      failures.push({ item, note: insp.notes[item.id]?.trim() ?? "", addons: addonsFor(item) });
    }
  }
  const order: Record<Severity, number> = { hazard: 0, major: 1, minor: 2 };
  failures.sort((a, b) => order[a.item.severity] - order[b.item.severity]);
  const hazards = failures.filter((f) => f.item.severity === "hazard").length;
  const majors = failures.filter((f) => f.item.severity === "major").length;
  const minors = failures.length - hazards - majors;
  const score = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  let grade: Grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 65 ? "C" : score >= 50 ? "D" : "F";
  // A single hazard caps the grade at D: a pretty score must not hide a fire risk.
  if (hazards > 0 && (grade === "A" || grade === "B" || grade === "C")) grade = "D";
  const verdict = hazards > 0 ? "unsafe" : failures.length > 0 ? "needs-work" : "pass";
  return {
    score,
    grade,
    verdict,
    answered: passed + failures.length + na,
    total: all.length,
    passed,
    failed: failures.length,
    na,
    hazards,
    majors,
    minors,
    length: lengthCheck(insp.run),
    failures,
  };
}

function addonsFor(item: InspectionItem) {
  return (item.addons ?? []).flatMap((id) => catalogItem(id) ?? []);
}

/** Price-book ids that would fix the current failures, minus what the quote already has. */
export function suggestedAddonIds(insp: Inspection, already: string[] = []) {
  const ids = new Set<string>();
  for (const failure of scoreInspection(insp).failures) for (const addon of failure.addons) ids.add(addon.id);
  return [...ids].filter((id) => !already.includes(id));
}

export const VERDICT_LABEL: Record<InspectionScore["verdict"], Localized> = {
  pass: { en: "Meets the checks", es: "Cumple las verificaciones", he: "עומד בבדיקות" },
  "needs-work": { en: "Needs corrections", es: "Requiere correcciones", he: "דורש תיקונים" },
  unsafe: { en: "Unsafe: fix before use", es: "Inseguro: corregir antes de usar", he: "לא בטוח: לתקן לפני שימוש" },
};

/* ------------------------------------------------------------------ */
/* Plain-text summary (WhatsApp / SMS)                                 */
/* ------------------------------------------------------------------ */

export function inspectionSummary(
  insp: Inspection,
  lang: UiLang | ReportLang,
  ctx: { clientName?: string; address?: string; business?: string } = {},
) {
  const l: ReportLang = lang;
  const s = scoreInspection(insp);
  const len = s.length;
  const T = (en: string, he: string, es?: string) => (l === "he" ? he : l === "es" ? (es ?? en) : en);
  const out: string[] = [];
  out.push(T("Dryer vent code inspection", "בדיקת תקן לתעלת המייבש", "Inspección de código del ducto de secadora"));
  const who = [ctx.clientName?.trim(), ctx.address?.trim()].filter(Boolean).join(", ");
  if (who) out.push(who);
  out.push("");
  out.push(`${T("Grade", "ציון", "Calificación")}: ${s.grade} (${s.score}/100) · ${VERDICT_LABEL[s.verdict][l]}`);
  if (len.pass !== null) {
    out.push(
      `${T("Length", "אורך", "Longitud")}: ${len.developed} ft / ${len.allowed} ft ${
        len.source === "manufacturer" ? T("(manufacturer)", "(יצרן)", "(fabricante)") : T("(code)", "(תקן)", "(código)")
      } · ${len.pass ? T("OK", "תקין", "OK") : T("too long", "ארוך מדי", "demasiado largo")}`,
    );
  }
  out.push(
    `${T("Checked", "נבדקו", "Revisados")}: ${s.passed + s.failed} · ${T("Passed", "עברו", "Aprobados")}: ${s.passed} · ${T(
      "Failed",
      "נכשלו",
      "Fallados",
    )}: ${s.failed}`,
  );
  if (s.failures.length) {
    out.push("");
    out.push(T("Needs attention:", "דורש טיפול:", "Requiere atención:"));
    for (const f of s.failures) {
      out.push(`- [${SEVERITY_LABEL[f.item.severity][l]}] ${f.item.text[l]}${f.note ? ` (${f.note})` : ""}`);
      out.push(`  ${T("Fix", "תיקון", "Solución")}: ${f.item.fix[l]}`);
    }
  } else if (s.answered > 0) {
    out.push("");
    out.push(T("No problems found on the items checked.", "לא נמצאו בעיות בפריטים שנבדקו.", "No se encontraron problemas en lo revisado."));
  }
  out.push("");
  out.push(CODE_DISCLAIMER[l]);
  if (ctx.business?.trim()) out.push(`— ${ctx.business.trim()}`);
  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* Demo                                                                */
/* ------------------------------------------------------------------ */

/** A realistic finished inspection for demo jobs: long run, foil transition, screened cap. */
export function demoInspection(at = new Date().toISOString()): Inspection {
  const answers: Record<string, InspectionAnswer> = {};
  for (const item of INSPECTION_ITEMS) answers[item.id] = "pass";
  for (const item of itemsIn("gas")) answers[item.id] = "na";
  for (const item of itemsIn("booster")) answers[item.id] = "na";
  answers["len-label"] = "na";
  answers["tr-listed"] = "fail";
  answers["tr-crushed"] = "fail";
  answers["term-screen"] = "fail";
  answers["jt-screws"] = "fail";
  return {
    at,
    answers,
    notes: {
      "tr-listed": "White vinyl hose behind the dryer",
      "tr-crushed": "Pinched against the wall",
      "term-screen": "Mesh screen on the side-wall cap, half blocked",
      "jt-screws": "Three screws at the basement joints",
    },
    run: { straightFt: 22, elbows90: 3, elbows45: 1, diameterIn: 4, material: "rigid", manufacturerMaxFt: null },
  };
}
