import Papa from "papaparse";

export const ATTENDANCE_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vQLYgcfP6_asCAY35lfPTxdk0RUPNJptBFRcKTx9eT3IiunFzclwfBrTKSb8OcpdCWJ6p5V4o9_TlkK/pub?gid=1047882323&single=true&output=csv";

export type Shift = "DP" | "NP" | "SP" | "w/off" | "c/off" | "Leave" | "A" | "";

const SHIFT_PRESENT: Shift[] = ["DP", "NP", "SP"];

export interface Employee {
  srNo: string;
  empCode: string;
  name: string;
  gender: string;
  doj: string;
  ageing: string;
  designation: string;
  crossTrainee1: string;
  crossTrainee2: string;
  process: string;
  vendor: string;
  // dateKey "DD-Mon" -> { plan, actual }
  days: Record<string, { plan: Shift; actual: Shift }>;
}

export interface ProjectionRow {
  label: string; // "OB Projection" etc
  values: Record<string, { projection: number | null; actual: number | null }>;
}

export interface ParsedAttendance {
  employees: Employee[];
  dates: string[]; // "01-Jun" ... 30 dates from roster
  projectionDates: string[]; // dates that have projection columns
  projection: ProjectionRow[]; // OB / EE / IB
  approvedLM: number | null;
  sheetSelectedDate: string | null; // "01-Jun" parsed from r3c3
}

const MONTH = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtDate = (d: Date) => `${String(d.getDate()).padStart(2,"0")}-${MONTH[d.getMonth()]}`;

const normShift = (v: string | undefined): Shift => {
  const s = (v ?? "").trim();
  if (!s) return "";
  if (/^w\/?off$/i.test(s)) return "w/off";
  if (/^c\/?off$/i.test(s)) return "c/off";
  if (/^off$/i.test(s)) return "w/off";
  if (/^leave$/i.test(s)) return "Leave";
  if (/^a$/i.test(s) || /^absent$/i.test(s)) return "A";
  const up = s.toUpperCase();
  if (up === "DP" || up === "NP" || up === "SP") return up as Shift;
  return "" as Shift;
};

const num = (v: string | undefined): number | null => {
  if (!v) return null;
  const s = v.replace(/[," ]/g, "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// Try to parse a date-ish header like "1-Jun-2026" or "01-Jun"
const parseDateCell = (v: string | undefined): Date | null => {
  if (!v) return null;
  const s = v.trim();
  // dd-Mon-yyyy or dd-Mon
  const m = s.match(/^(\d{1,2})-([A-Za-z]{3})(?:-(\d{2,4}))?$/);
  if (m) {
    const d = parseInt(m[1], 10);
    const mo = MONTH.findIndex(x => x.toLowerCase() === m[2].toLowerCase());
    const y = m[3] ? (m[3].length === 2 ? 2000 + parseInt(m[3],10) : parseInt(m[3],10)) : 2026;
    if (mo >= 0) return new Date(y, mo, d);
  }
  return null;
};

export function parseAttendance(csv: string): ParsedAttendance {
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: false });
  const rows = parsed.data;
  if (!rows.length) {
    return { employees: [], dates: [], projectionDates: [], projection: [], approvedLM: null, sheetSelectedDate: null };
  }

  // --- Roster header row: find row whose first 11 cols include "Emp code" and "Name"
  let hdrIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    if ((r[1] || "").toLowerCase() === "emp code" && (r[2] || "").toLowerCase() === "name") {
      hdrIdx = i; break;
    }
  }

  const dates: string[] = [];
  const dateColPairs: { date: string; planIdx: number; actualIdx: number }[] = [];
  let baseYear = 2026, baseMonth = 5; // June default
  if (hdrIdx >= 0) {
    const hdr = rows[hdrIdx];
    // pairs of [Roster, <dateCell>] starting at col 11 (index 11)
    for (let c = 11; c < hdr.length - 1; c += 2) {
      const planLabel = (hdr[c] || "").trim();
      const dateCell = (hdr[c + 1] || "").trim();
      if (planLabel.toLowerCase() !== "roster") continue;
      const dt = parseDateCell(dateCell);
      if (!dt) continue;
      baseYear = dt.getFullYear();
      baseMonth = dt.getMonth();
      const key = fmtDate(dt);
      dates.push(key);
      dateColPairs.push({ date: key, planIdx: c, actualIdx: c + 1 });
    }
  }

  // --- Employees
  const employees: Employee[] = [];
  if (hdrIdx >= 0) {
    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const empCode = (row[1] || "").trim();
      const name = (row[2] || "").trim();
      if (!empCode || !name) continue;
      const days: Employee["days"] = {};
      for (const p of dateColPairs) {
        days[p.date] = { plan: normShift(row[p.planIdx]), actual: normShift(row[p.actualIdx]) };
      }
      employees.push({
        srNo: (row[0] || "").trim(),
        empCode, name,
        gender: (row[3] || "").trim(),
        doj: (row[4] || "").trim(),
        ageing: (row[5] || "").trim(),
        designation: (row[6] || "").trim(),
        crossTrainee1: (row[7] || "").trim(),
        crossTrainee2: (row[8] || "").trim(),
        process: (row[9] || "").trim(),
        vendor: (row[10] || "").trim(),
        days,
      });
    }
  }

  // --- Projection block (rows 1..4 in sheet; row indices 0..3 here)
  // Row 0: headers "Department Projection, Projection, Actual, ..." starting col 10
  // Rows 1,2,3: OB / EE / IB with label at col 10
  const projection: ProjectionRow[] = [];
  const projectionDates: string[] = [];
  const projHeader = rows[0] || [];
  const projDateCols: { date: string; pIdx: number; aIdx: number }[] = [];
  // The header has alternating Projection/Actual but no dates — assume sequential from 1st of baseMonth
  let dateIdx = 0;
  for (let c = 11; c < projHeader.length - 1; c += 2) {
    const p = (projHeader[c] || "").trim().toLowerCase();
    const a = (projHeader[c + 1] || "").trim().toLowerCase();
    if (p !== "projection" || a !== "actual") continue;
    const dt = new Date(baseYear, baseMonth, 1 + dateIdx);
    const key = fmtDate(dt);
    projectionDates.push(key);
    projDateCols.push({ date: key, pIdx: c, aIdx: c + 1 });
    dateIdx++;
  }
  for (const ri of [1, 2, 3]) {
    const row = rows[ri] || [];
    const label = (row[10] || "").trim();
    if (!label) continue;
    const values: ProjectionRow["values"] = {};
    for (const dc of projDateCols) {
      values[dc.date] = { projection: num(row[dc.pIdx]), actual: num(row[dc.aIdx]) };
    }
    projection.push({ label, values });
  }

  // --- Approved LM (sheet row 12 col 12 → index 11/11) — currently blank
  let approvedLM: number | null = null;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r] || [];
    if ((row[10] || "").trim().toLowerCase() === "approved lm") {
      approvedLM = num(row[11]);
      break;
    }
  }

  // --- selected date in sheet (r3c3)
  let sheetSelectedDate: string | null = null;
  const row3 = rows[2] || [];
  const sd = parseDateCell(row3[2]);
  if (sd) sheetSelectedDate = fmtDate(sd);

  return { employees, dates, projectionDates, projection, approvedLM, sheetSelectedDate };
}

// --- Process grouping (matches Excel summary table order)
export const PROCESSES = [
  "Packing", "Picking", "Dispatch", "Inbound",
  "RTO", "STO/RTS/DS", "Store", "Easy Ecom", "ICQA",
] as const;
export type ProcessName = typeof PROCESSES[number];

const matchProcess = (p: string): ProcessName | null => {
  const s = (p || "").toLowerCase().trim();
  if (!s) return null;
  if (s.includes("pack")) return "Packing";
  if (s.includes("pick")) return "Picking";
  if (s.includes("dispatch") || s.includes("handover")) return "Dispatch";
  if (s.includes("rto")) return "RTO";
  if (s.includes("sto") || s.includes("rts")) return "STO/RTS/DS";
  if (s.includes("store")) return "Store";
  if (s.includes("easy")) return "Easy Ecom";
  if (s.includes("icqa") || s.includes("audit")) return "ICQA";
  if (s.includes("inward") || s.includes("inbound") || s.includes("rack") || s.includes("migo") || s.includes("miro") || s.includes("receiv")) return "Inbound";
  return null;
};

export interface ProcessRow {
  process: ProcessName;
  approvedLM: number | null; // from sheet (manual)
  actualLM: number; // total active headcount for process
  present: number; // DP+SP+NP on actual
  weekOff: number; // w/off + c/off on actual
  leave: number;
  absent: number;
  total: number;
  dp: number; sp: number; np: number;
  planned: number; // count where plan is DP/SP/NP
}

export function buildHeadcount(data: ParsedAttendance, date: string): ProcessRow[] {
  const out: Record<string, ProcessRow> = {};
  for (const p of PROCESSES) {
    out[p] = { process: p, approvedLM: null, actualLM: 0, present: 0, weekOff: 0, leave: 0, absent: 0, total: 0, dp: 0, sp: 0, np: 0, planned: 0 };
  }
  for (const e of data.employees) {
    const p = matchProcess(e.process);
    if (!p) continue;
    const row = out[p];
    row.actualLM += 1;
    const day = e.days[date];
    if (!day) continue;
    if (day.plan === "DP" || day.plan === "SP" || day.plan === "NP") row.planned += 1;
    const a = day.actual;
    if (a === "DP") { row.dp += 1; row.present += 1; }
    else if (a === "SP") { row.sp += 1; row.present += 1; }
    else if (a === "NP") { row.np += 1; row.present += 1; }
    else if (a === "w/off" || a === "c/off") row.weekOff += 1;
    else if (a === "Leave") row.leave += 1;
    else if (a === "A") row.absent += 1;
    row.total = row.present + row.weekOff + row.leave + row.absent;
  }
  return PROCESSES.map(p => out[p]);
}

// Department deployment (OB / EE / IB) — Planned vs Actual on a given date
export const DEPLOYMENTS: { key: "OB" | "EE" | "IB"; label: string; processes: ProcessName[] }[] = [
  { key: "OB", label: "OB Deployment", processes: ["Picking", "Packing", "Dispatch"] },
  { key: "EE", label: "Easy Ecom Deployment", processes: ["Easy Ecom"] },
  { key: "IB", label: "IB Deployment", processes: ["Inbound"] },
];

export function buildDeployment(headcount: ProcessRow[]) {
  return DEPLOYMENTS.map(d => {
    let planned = 0, actual = 0;
    for (const proc of d.processes) {
      const r = headcount.find(h => h.process === proc);
      if (!r) continue;
      planned += r.planned;
      actual += r.dp + r.sp + r.np;
    }
    return { ...d, planned, actual };
  });
}
