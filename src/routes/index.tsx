import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ATTENDANCE_URL,
  PROCESSES,
  DEPLOYMENTS,
  parseAttendance,
  buildHeadcount,
  buildDeployment,
  type Employee,
  type ParsedAttendance,
  type ProcessRow,
} from "@/lib/attendance";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  CalendarIcon, Users, CheckCircle2, AlertTriangle, RefreshCw,
  Package, Boxes, Truck, ShoppingCart, ClipboardCheck, Repeat, BarChart3,
  TrendingUp, Target, Sparkles, ArrowRightLeft, Zap, Gauge, Timer,
  UserPlus, Activity, Bell, Factory, Rocket, PhoneCall,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mum FC Shift Planner" },
      { name: "description", content: "Live warehouse attendance, deployment & projection dashboard." },
    ],
  }),
  component: Dashboard,
});

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const dateToKey = (d: Date) => `${String(d.getDate()).padStart(2,"0")}-${MONTHS[d.getMonth()]}`;
const keyToDate = (k: string, year = 2026): Date | null => {
  const [d, m] = k.split("-");
  const mi = MONTHS.indexOf(m);
  if (mi < 0) return null;
  return new Date(year, mi, parseInt(d, 10));
};

// ---------- icons per process ----------
const PROC_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  Packing: Package, Picking: ShoppingCart, Dispatch: Truck,
  Inbound: Boxes, RTO: Repeat, "STO/RTS/DS": ArrowRightLeft,
  Store: Factory, "Easy Ecom": Rocket, ICQA: ClipboardCheck,
};

// ---------- UPH (units / hour / person) & shift hours ----------
const SHIFT_HOURS = 8;
const UPH: Record<"OB" | "EE" | "IB", number> = { OB: 110, IB: 400, EE: 120 };
const DEP_ICON: Record<"OB" | "EE" | "IB", React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  OB: Truck, EE: Rocket, IB: Boxes,
};
// processes that can backfill each dept (for call-in suggestions)
const DEP_PROCESSES: Record<"OB" | "EE" | "IB", string[]> = {
  OB: ["Picking", "Packing", "Dispatch"],
  EE: ["Easy Ecom"],
  IB: ["Inbound", "Store"],
};

function Dashboard() {
  const [csv, setCsv] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState<Date>(new Date(2026, 5, 4));

  const load = () => {
    setLoading(true); setError(null);
    fetch(ATTENDANCE_URL)
      .then(r => r.text())
      .then(t => setCsv(t))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const parsed = useMemo(() => (csv ? parseAttendance(csv) : null), [csv]);
  const dateKey = dateToKey(date);

  // sync initial date with sheet's selected date once we know it
  useEffect(() => {
    if (parsed?.sheetSelectedDate) {
      const d = keyToDate(parsed.sheetSelectedDate);
      if (d) setDate(d);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed?.sheetSelectedDate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-muted-foreground flex items-center gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" /> Loading attendance…
        </div>
      </div>
    );
  }
  if (error || !parsed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md">
          <CardHeader><CardTitle className="text-destructive">Failed to load</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">{error ?? "No data"}</p>
            <Button onClick={load}><RefreshCw className="h-4 w-4 mr-2" />Retry</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasDate = parsed.dates.includes(dateKey);

  return (
    <div className="min-h-screen bg-muted/40">
      <div className="flex">
        <SidebarNav />
        <div className="flex-1 min-w-0">
          <TopBar date={date} setDate={setDate} parsed={parsed} onRefresh={load} />
          <main className="p-4 md:p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto">
            {!hasDate ? (
              <Card className="rounded-2xl">
                <CardContent className="py-10 text-center text-muted-foreground">
                  No roster data for <b>{dateKey}</b>. Loaded: {parsed.dates.join(", ")}
                </CardContent>
              </Card>
            ) : (
              <MainTabs parsed={parsed} dateKey={dateKey} setDate={setDate} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

function SidebarNav() {
  const items = [
    { icon: BarChart3, label: "Dashboard", active: true },
    { icon: Users, label: "Roster" },
    { icon: ClipboardCheck, label: "Attendance" },
    { icon: Target, label: "Projections" },
    { icon: ArrowRightLeft, label: "Swaps" },
    { icon: TrendingUp, label: "Reports" },
  ];
  return (
    <aside className="hidden lg:flex w-[220px] shrink-0 min-h-screen sticky top-0 flex-col border-r bg-card">
      <div className="px-5 py-5 flex items-center gap-2.5">
        <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center text-primary-foreground shadow-md">
          <Factory className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="font-bold text-sm">Mum FC</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Workforce</div>
        </div>
      </div>
      <nav className="px-3 py-2 space-y-1">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <button
              key={it.label}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors",
                it.active
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" /> {it.label}
            </button>
          );
        })}
      </nav>
      <div className="mt-auto p-4">
        <div className="rounded-2xl border bg-gradient-to-br from-primary/10 to-primary/5 p-4 text-xs">
          <div className="flex items-center gap-1.5 font-semibold mb-1"><Sparkles className="h-3.5 w-3.5 text-primary" /> Smart Planner</div>
          <p className="text-muted-foreground leading-snug">Auto-suggests call-ins & swaps when projection exceeds capacity.</p>
        </div>
      </div>
    </aside>
  );
}

function TopBar({
  date, setDate, parsed, onRefresh,
}: { date: Date; setDate: (d: Date) => void; parsed: ParsedAttendance; onRefresh: () => void }) {
  return (
    <header className="sticky top-0 z-30 bg-background/70 backdrop-blur-xl border-b">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 lg:px-8 py-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {parsed.employees.length} employees • {parsed.dates.length} days loaded
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="rounded-full h-10 px-4 font-normal shadow-sm">
                <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                {format(date, "EEE, dd MMM yyyy")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-0">
              <Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} initialFocus className={cn("p-3 pointer-events-auto")} />
            </PopoverContent>
          </Popover>
          <Button onClick={onRefresh} className="rounded-full h-10 px-4 shadow-sm gap-2">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>
    </header>
  );
}

function MainTabs({
  parsed, dateKey, setDate,
}: { parsed: ParsedAttendance; dateKey: string; setDate: (d: Date) => void }) {
  return (
    <Tabs defaultValue="planner" className="space-y-5">
      <TabsList className="rounded-full p-1 h-11 bg-card border shadow-sm">
        <TabsTrigger value="planner" className="rounded-full px-5 data-[state=active]:bg-foreground data-[state=active]:text-background"><Sparkles className="h-3.5 w-3.5 mr-1.5" />Shift Planner</TabsTrigger>
        <TabsTrigger value="attendance" className="rounded-full px-5 data-[state=active]:bg-foreground data-[state=active]:text-background"><ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />Attendance</TabsTrigger>
      </TabsList>

      <TabsContent value="planner" className="space-y-5">
        <ShiftPlannerTab parsed={parsed} dateKey={dateKey} setDate={setDate} />
      </TabsContent>

      <TabsContent value="attendance" className="space-y-5">
        <AttendanceTab parsed={parsed} dateKey={dateKey} />
      </TabsContent>
    </Tabs>
  );
}



/* ============================= SHIFT PLANNER ============================= */

type DepKey = "OB" | "EE" | "IB";
interface DepStatus {
  key: DepKey;
  label: string;
  uph: number;
  projection: number;
  actualUnits: number;
  presentHC: number;
  requiredHC: number;
  capacity: number;
  shortHC: number;
  surplusHC: number;
  canChase: boolean;
  achievementPct: number;
}

// Map an employee's process to which dept (OB/EE/IB) they normally work in
function empDept(process: string): DepKey | null {
  const s = (process || "").toLowerCase();
  if (s.includes("easy")) return "EE";
  if (s.includes("pick") || s.includes("pack") || s.includes("dispatch") || s.includes("handover")) return "OB";
  if (s.includes("inbound") || s.includes("inward") || s.includes("store") || s.includes("rack") || s.includes("receiv")) return "IB";
  return null;
}
// Parse cross-trainee skill string into dept keys (e.g. "OB", "IB", "EE", "Picking" etc.)
function crossDepts(e: Employee): DepKey[] {
  const out = new Set<DepKey>();
  for (const raw of [e.crossTrainee1, e.crossTrainee2]) {
    const s = (raw || "").toLowerCase().trim();
    if (!s) continue;
    if (s.includes("ob") || s.includes("pick") || s.includes("pack") || s.includes("dispatch")) out.add("OB");
    if (s.includes("ib") || s.includes("inbound") || s.includes("inward") || s.includes("store")) out.add("IB");
    if (s.includes("ee") || s.includes("easy")) out.add("EE");
  }
  return [...out];
}

function ShiftPlannerTab({
  parsed, dateKey, setDate,
}: { parsed: ParsedAttendance; dateKey: string; setDate: (d: Date) => void }) {
  const headcount = useMemo(() => buildHeadcount(parsed, dateKey), [parsed, dateKey]);
  const deployment = useMemo(() => buildDeployment(headcount), [headcount]);

  const totals = headcount.reduce(
    (a, r) => ({
      planned: a.planned + r.planned,
      present: a.present + r.present,
      weekOff: a.weekOff + r.weekOff,
      leave: a.leave + r.leave,
      absent: a.absent + r.absent,
      actualLM: a.actualLM + r.actualLM,
    }),
    { planned: 0, present: 0, weekOff: 0, leave: 0, absent: 0, actualLM: 0 },
  );
  const attRate = totals.planned ? (totals.present / totals.planned) * 100 : 0;

  // Build status per dept
  const depStatus: DepStatus[] = deployment.map((dep) => {
    const projRow = parsed.projection.find(p => p.label.toLowerCase().startsWith(dep.key.toLowerCase()))
      ?? parsed.projection.find(p => dep.key === "EE" && p.label.toLowerCase().includes("easy"));
    const pv = projRow?.values[dateKey];
    const projection = pv?.projection ?? 0;
    const actualUnits = pv?.actual ?? 0;
    const uph = UPH[dep.key as DepKey];
    const perPersonShift = uph * SHIFT_HOURS;
    const requiredHC = projection > 0 ? Math.ceil(projection / perPersonShift) : 0;
    const presentHC = dep.actual;
    const capacity = presentHC * perPersonShift;
    const shortHC = Math.max(0, requiredHC - presentHC);
    const surplusHC = Math.max(0, presentHC - requiredHC);
    return {
      key: dep.key as DepKey, label: dep.label, uph,
      projection, actualUnits, presentHC, requiredHC, capacity, shortHC, surplusHC,
      canChase: projection > 0 ? capacity >= projection : true,
      achievementPct: projection > 0 ? Math.min(100, (capacity / projection) * 100) : 0,
    };
  });

  return (
    <>
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Rostered (Plan)" value={totals.planned} icon={<Users className="h-4 w-4" />} tone="primary" />
        <KPI label="Present (Actual)" value={totals.present} icon={<CheckCircle2 className="h-4 w-4" />} tone="success" sub={`${attRate.toFixed(1)}% attendance`} />
        <KPI label="Absent" value={totals.absent} icon={<AlertTriangle className="h-4 w-4" />} tone="destructive" />
        <KPI label="On Week-Off" value={totals.weekOff} icon={<UserPlus className="h-4 w-4" />} tone="warning" sub="Available to swap in" />
      </div>

      {/* Deployment + Capacity (OB / EE / IB) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {depStatus.map((d) => {
          const DepIcon = DEP_ICON[d.key];
          const accent = d.key === "OB" ? "var(--chart-1)" : d.key === "EE" ? "var(--chart-3)" : "var(--chart-2)";
          return (
            <Card key={d.key} className="overflow-hidden rounded-2xl border-0 shadow-sm hover:shadow-md transition-shadow" style={{ borderLeftColor: accent }}>
              <CardHeader className="pb-2 bg-gradient-to-r from-muted/40 to-transparent">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <span className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: `color-mix(in oklab, ${accent} 18%, transparent)` }}>
                      <DepIcon className="h-4 w-4" style={{ color: accent }} />
                    </span>
                    {d.label}
                  </CardTitle>
                  <Badge variant="secondary" className="font-mono">{d.uph} UPH</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <Stat label="Present" value={d.presentHC} accent="success" />
                  <Stat label="Required" value={d.requiredHC} />
                  <Stat label={d.shortHC > 0 ? "Short" : "Surplus"} value={d.shortHC > 0 ? d.shortHC : d.surplusHC} accent={d.shortHC > 0 ? "destructive" : "success"} />
                </div>

                <div className="rounded-md border p-3 text-xs space-y-2 bg-muted/30">
                  <Row label="Projection (units)" value={d.projection ? d.projection.toLocaleString() : "—"} />
                  <Row label={`Capacity (${d.presentHC}×${d.uph}×${SHIFT_HOURS}h)`} value={d.capacity.toLocaleString()} accent={d.canChase ? "success" : "destructive"} />
                  <Row label="Actual shipped" value={d.actualUnits ? d.actualUnits.toLocaleString() : "—"} />
                  <div className="pt-1">
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className={cn("h-full rounded-full transition-all", d.canChase ? "bg-success" : "bg-destructive")} style={{ width: `${d.achievementPct}%` }} />
                    </div>
                    <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                      <span>Capacity vs Projection</span>
                      <span className="font-mono">{d.achievementPct.toFixed(0)}%</span>
                    </div>
                  </div>
                </div>

                {d.projection > 0 && (
                  d.canChase ? (
                    <div className="flex items-center gap-2 text-xs text-success bg-success/10 rounded-md px-2 py-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      On track — {d.presentHC} staff can chase {d.projection.toLocaleString()} units.
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 rounded-md px-2 py-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>Need <b>{d.shortHC}</b> more in {d.key}. See Smart Suggestions below.</span>
                    </div>
                  )
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Smart Suggestions */}
      <SmartSuggestions parsed={parsed} dateKey={dateKey} depStatus={depStatus} />

      {/* Department chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" /> Process-wise Attendance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={headcount.map(h => ({ name: h.process, Planned: h.planned, Present: h.present, Absent: h.absent }))}
                margin={{ top: 10, right: 12, left: 0, bottom: 50 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" angle={-25} textAnchor="end" interval={0} height={60} fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 6 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Planned" fill="var(--chart-1)" radius={[4,4,0,0]} />
                <Bar dataKey="Present" fill="var(--chart-2)" radius={[4,4,0,0]} />
                <Bar dataKey="Absent" fill="var(--chart-4)" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <SwapShiftsPanel parsed={parsed} dateKey={dateKey} setDate={setDate} />
    </>
  );
}

/* ---------- Smart Suggestions: call-in (w/off) & swap (surplus dept) ---------- */
function SmartSuggestions({
  parsed, dateKey, depStatus,
}: { parsed: ParsedAttendance; dateKey: string; depStatus: DepStatus[] }) {
  const shortDeps = depStatus.filter(d => d.shortHC > 0);
  const surplusDeps = depStatus.filter(d => d.surplusHC > 0);

  // employees on w/off today (call-in pool)
  const offToday = parsed.employees.filter(e => {
    const day = e.days[dateKey];
    return day && (day.actual === "w/off" || day.actual === "c/off" || day.plan === "w/off");
  });
  // present employees by their dept today
  const presentByDept: Record<DepKey, Employee[]> = { OB: [], EE: [], IB: [] };
  for (const e of parsed.employees) {
    const day = e.days[dateKey];
    if (!day) continue;
    if (day.actual !== "DP" && day.actual !== "SP" && day.actual !== "NP") continue;
    const dk = empDept(e.process);
    if (dk) presentByDept[dk].push(e);
  }

  if (!shortDeps.length) {
    return (
      <Card className="rounded-2xl border-0 shadow-sm bg-success/5">
        <CardContent className="py-4 flex items-center gap-2 text-sm">
          <CheckCircle2 className="h-4 w-4 text-success" />
          <span><b>All departments are on track</b> — current present headcount can chase today's projections.</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-2xl border-0 shadow-sm">
      <CardHeader className="pb-2 bg-gradient-to-r from-warning/15 to-transparent">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-warning-foreground" /> Smart Suggestions
        </CardTitle>
        <p className="text-xs text-muted-foreground">For each short dept: cross-trained employees on week-off (call in) & cross-trained present employees in surplus depts (swap).</p>
      </CardHeader>
      <CardContent className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {shortDeps.map(d => {
          // Call-in candidates: on w/off today AND (own dept = d.key OR cross-trained in d.key)
          const callIn = offToday.filter(e => {
            const own = empDept(e.process);
            return own === d.key || crossDepts(e).includes(d.key);
          });
          // Swap candidates: present in a surplus dept AND cross-trained in d.key
          const swapFrom = surplusDeps.filter(s => s.key !== d.key);
          const swap = swapFrom.flatMap(s =>
            presentByDept[s.key]
              .filter(e => crossDepts(e).includes(d.key))
              .map(e => ({ emp: e, fromDept: s.key as DepKey })),
          );
          const DepIcon = DEP_ICON[d.key];
          const accent = d.key === "OB" ? "var(--chart-1)" : d.key === "EE" ? "var(--chart-3)" : "var(--chart-2)";
          return (
            <div key={d.key} className="rounded-lg border bg-card overflow-hidden">
              <div className="px-3 py-2 flex items-center justify-between border-b" style={{ background: `color-mix(in oklab, ${accent} 12%, transparent)` }}>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <DepIcon className="h-4 w-4" style={{ color: accent }} /> {d.label}
                </div>
                <Badge variant="destructive" className="font-mono">Short {d.shortHC}</Badge>
              </div>

              <div className="p-3 space-y-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                    <PhoneCall className="h-3.5 w-3.5 text-primary" /> Call in from Week-Off ({callIn.length})
                  </div>
                  {callIn.length ? (
                    <ul className="space-y-1 max-h-40 overflow-auto pr-1">
                      {callIn.slice(0, 8).map(e => (
                        <li key={e.empCode} className="flex items-center justify-between text-xs rounded-md bg-muted/40 px-2 py-1.5">
                          <div>
                            <div className="font-medium">{e.name}</div>
                            <div className="text-[10px] text-muted-foreground">{e.empCode} • {e.process}</div>
                          </div>
                          <Button size="sm" variant="default" className="h-6 text-[10px] gap-1 px-2">
                            <PhoneCall className="h-3 w-3" /> Call
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-muted-foreground italic">No matching week-off staff.</p>}
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                    <ArrowRightLeft className="h-3.5 w-3.5 text-warning-foreground" /> Swap from Surplus ({swap.length})
                  </div>
                  {swap.length ? (
                    <ul className="space-y-1 max-h-40 overflow-auto pr-1">
                      {swap.slice(0, 8).map(({ emp, fromDept }) => (
                        <li key={emp.empCode} className="flex items-center justify-between text-xs rounded-md bg-warning/10 px-2 py-1.5">
                          <div>
                            <div className="font-medium">{emp.name}</div>
                            <div className="text-[10px] text-muted-foreground">{emp.empCode} • from <b>{fromDept}</b> ({emp.process})</div>
                          </div>
                          <Badge variant="outline" className="text-[10px] gap-1"><ArrowRightLeft className="h-3 w-3" />Move</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-muted-foreground italic">No cross-trained surplus staff.</p>}
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function SwapShiftsPanel({
  parsed, dateKey, setDate,
}: { parsed: ParsedAttendance; dateKey: string; setDate: (d: Date) => void }) {
  void setDate;
  const offToday = parsed.employees.filter(e => {
    const d = e.days[dateKey];
    return d && (d.actual === "w/off" || d.actual === "c/off" || d.plan === "w/off");
  });
  const absentees = parsed.employees.filter(e => {
    const d = e.days[dateKey];
    return d && d.actual === "A";
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" /> Full Roster Lookup
        </CardTitle>
        <p className="text-xs text-muted-foreground">Browse everyone on week-off / absent / cross-trained for {dateKey}.</p>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="pool">
          <TabsList>
            <TabsTrigger value="pool"><UserPlus className="h-3 w-3 mr-1" />Week-Off ({offToday.length})</TabsTrigger>
            <TabsTrigger value="absent"><AlertTriangle className="h-3 w-3 mr-1" />Absentees ({absentees.length})</TabsTrigger>
            <TabsTrigger value="movers"><ArrowRightLeft className="h-3 w-3 mr-1" />Cross-trainees</TabsTrigger>
          </TabsList>
          <TabsContent value="pool" className="mt-3">
            <EmployeeList employees={offToday} emptyText="No one on week-off today." />
          </TabsContent>
          <TabsContent value="absent" className="mt-3">
            <EmployeeList employees={absentees} emptyText="No absentees today." tone="destructive" />
          </TabsContent>
          <TabsContent value="movers" className="mt-3">
            <CrossTrainees employees={parsed.employees} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function EmployeeList({ employees, emptyText, tone }: { employees: Employee[]; emptyText: string; tone?: "destructive" }) {
  if (!employees.length) return <p className="text-sm text-muted-foreground py-6 text-center">{emptyText}</p>;
  const by: Record<string, Employee[]> = {};
  for (const e of employees) { (by[e.process] ||= []).push(e); }
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {Object.entries(by).map(([proc, list]) => {
        const Icon = PROC_ICON[proc] ?? Package;
        return (
          <div key={proc} className="rounded-md border p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="font-medium text-sm flex items-center gap-1.5"><Icon className="h-3.5 w-3.5 text-primary" /> {proc}</div>
              <Badge variant="secondary">{list.length}</Badge>
            </div>
            <ul className="space-y-1.5">
              {list.map(e => {
                const skills = [e.crossTrainee1, e.crossTrainee2].filter(Boolean).join(" • ");
                return (
                  <li key={e.empCode} className="flex items-center justify-between text-sm py-1 border-b last:border-0">
                    <div>
                      <div className="font-medium">{e.name}</div>
                      <div className="text-xs text-muted-foreground">{e.empCode}{skills && ` • cross: ${skills}`}</div>
                    </div>
                    <Button size="sm" variant="outline" className={cn("h-7 text-xs gap-1.5", tone === "destructive" && "border-destructive/40 text-destructive hover:bg-destructive/10")}>
                      <PhoneCall className="h-3 w-3" /> Call in
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function CrossTrainees({ employees }: { employees: Employee[] }) {
  const grouped: Record<string, Employee[]> = {};
  for (const e of employees) {
    const skills = [e.crossTrainee1, e.crossTrainee2].filter(Boolean);
    for (const s of skills) (grouped[s] ||= []).push(e);
  }
  const entries = Object.entries(grouped).sort();
  if (!entries.length) return <p className="text-sm text-muted-foreground py-6 text-center">No cross-trainee info on sheet.</p>;
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {entries.map(([skill, list]) => (
        <div key={skill} className="rounded-md border p-3">
          <div className="flex items-center justify-between mb-2">
            <Badge>{skill}</Badge>
            <span className="text-xs text-muted-foreground">{list.length} trained</span>
          </div>
          <ul className="space-y-1 text-sm max-h-44 overflow-auto">
            {list.map(e => (
              <li key={e.empCode} className="flex justify-between">
                <span>{e.name}</span>
                <span className="text-xs text-muted-foreground">{e.process}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ============================= ATTENDANCE TAB ============================= */

function AttendanceTab({ parsed, dateKey }: { parsed: ParsedAttendance; dateKey: string }) {
  const headcount = useMemo(() => buildHeadcount(parsed, dateKey), [parsed, dateKey]);
  const deployment = useMemo(() => buildDeployment(headcount), [headcount]);

  const totals = headcount.reduce(
    (a, r) => ({
      approvedLM: (a.approvedLM ?? 0) + (r.approvedLM ?? 0),
      actualLM: a.actualLM + r.actualLM,
      present: a.present + r.present,
      weekOff: a.weekOff + r.weekOff,
      leave: a.leave + r.leave,
      absent: a.absent + r.absent,
    }),
    { approvedLM: 0, actualLM: 0, present: 0, weekOff: 0, leave: 0, absent: 0 },
  );
  const grandTotal = totals.present + totals.weekOff + totals.leave + totals.absent;

  // Delta block
  const dpTotal = headcount.reduce((s, r) => s + r.dp, 0);
  const spTotal = headcount.reduce((s, r) => s + r.sp, 0);
  const npTotal = headcount.reduce((s, r) => s + r.np, 0);
  const approvedLM = parsed.approvedLM ?? 0;
  const deltaTotal = dpTotal + spTotal + npTotal + totals.weekOff + totals.leave + totals.absent;
  const delta = approvedLM - deltaTotal;

  return (
    <>
      {/* Headcount Report */}
      <Card>
        <CardHeader className="pb-3 bg-gradient-to-r from-primary/10 to-transparent">
          <CardTitle className="text-base text-center text-primary">Mum FC Headcount Report — {dateKey}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Process</TableHead>
                <TableHead className="text-right">Approved LM</TableHead>
                <TableHead className="text-right bg-success/10">Actual LM</TableHead>
                <TableHead className="text-right bg-primary/10">Total Present</TableHead>
                <TableHead className="text-right bg-warning/15">Week off / C/off</TableHead>
                <TableHead className="text-right bg-destructive/10">Leave</TableHead>
                <TableHead className="text-right bg-destructive/10">Absent</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {headcount.map((r) => {
                const Icon = PROC_ICON[r.process] ?? Package;
                return (
                  <TableRow key={r.process}>
                    <TableCell className="font-medium flex items-center gap-2"><Icon className="h-3.5 w-3.5 text-primary" /> {r.process}</TableCell>
                    <TableCell className="text-right">{r.approvedLM ?? "—"}</TableCell>
                    <TableCell className="text-right bg-success/5 font-medium">{r.actualLM}</TableCell>
                    <TableCell className="text-right bg-primary/5">{r.present}</TableCell>
                    <TableCell className="text-right bg-warning/10">{r.weekOff}</TableCell>
                    <TableCell className="text-right bg-destructive/5">{r.leave}</TableCell>
                    <TableCell className="text-right bg-destructive/5">{r.absent}</TableCell>
                    <TableCell className="text-right">{r.total}</TableCell>
                  </TableRow>
                );
              })}
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Grand total</TableCell>
                <TableCell className="text-right">{totals.approvedLM || "—"}</TableCell>
                <TableCell className="text-right">{totals.actualLM}</TableCell>
                <TableCell className="text-right">{totals.present}</TableCell>
                <TableCell className="text-right">{totals.weekOff}</TableCell>
                <TableCell className="text-right">{totals.leave}</TableCell>
                <TableCell className="text-right">{totals.absent}</TableCell>
                <TableCell className="text-right">{grandTotal}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Deployment */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Target className="h-4 w-4 text-primary" /> Department Deployment</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Department</TableHead>
                  <TableHead className="text-right">Planned</TableHead>
                  <TableHead className="text-right">Actual</TableHead>
                  <TableHead className="text-right">Gap</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deployment.map(d => {
                  const gap = d.planned - d.actual;
                  return (
                    <TableRow key={d.key}>
                      <TableCell className="font-medium">{d.label}</TableCell>
                      <TableCell className="text-right">{d.planned}</TableCell>
                      <TableCell className="text-right text-success font-medium">{d.actual}</TableCell>
                      <TableCell className={cn("text-right font-medium", gap > 0 ? "text-destructive" : "text-success")}>
                        {gap > 0 ? `-${gap}` : `+${-gap}`}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Delta block (backfill) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Delta (Backfill)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableBody>
                <DeltaRow label="Approved LM" value={approvedLM || "—"} bold />
                <DeltaRow label="Day Present (DP)" value={dpTotal} />
                <DeltaRow label="Second Present (SP)" value={spTotal} />
                <DeltaRow label="Night Present (NP)" value={npTotal} />
                <DeltaRow label="Week Off / C/off" value={totals.weekOff} />
                <DeltaRow label="Leave" value={totals.leave} />
                <DeltaRow label="Absent" value={totals.absent} />
                <DeltaRow label="Total" value={deltaTotal} bold />
                <TableRow className={cn("font-bold", delta > 0 ? "bg-warning/15" : "bg-success/10")}>
                  <TableCell>Delta (Backfill needed)</TableCell>
                  <TableCell className="text-right">{delta}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Projection table */}
      <ProjectionTable parsed={parsed} dateKey={dateKey} />
    </>
  );
}

function DeltaRow({ label, value, bold }: { label: string; value: number | string; bold?: boolean }) {
  return (
    <TableRow className={cn(bold && "bg-muted/40 font-semibold")}>
      <TableCell>{label}</TableCell>
      <TableCell className="text-right">{value}</TableCell>
    </TableRow>
  );
}

function ProjectionTable({ parsed, dateKey }: { parsed: ParsedAttendance; dateKey: string }) {
  const [filter, setFilter] = useState<"all" | "OB" | "Easy Ecom" | "IB">("all");
  const rows = parsed.projection.filter(p => filter === "all" || p.label.toLowerCase().startsWith(filter.toLowerCase()));
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Department Projection (date-wise)</CardTitle>
          <Select value={filter} onValueChange={(v) => setFilter(v as "all" | "OB" | "Easy Ecom" | "IB")}>
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              <SelectItem value="OB">OB</SelectItem>
              <SelectItem value="Easy Ecom">Easy Ecom</SelectItem>
              <SelectItem value="IB">IB</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">Projection &amp; actual units are manually entered in the Google Sheet.</p>
      </CardHeader>
      <CardContent className="p-0 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 bg-card z-10">Department</TableHead>
              {parsed.projectionDates.map(d => (
                <TableHead key={d} className={cn("text-center whitespace-nowrap", d === dateKey && "bg-primary/15 text-primary font-semibold")}>{d}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(row => (
              <>
                <TableRow key={row.label + "-p"}>
                  <TableCell className="sticky left-0 bg-card font-medium whitespace-nowrap">{row.label} — Projection</TableCell>
                  {parsed.projectionDates.map(d => (
                    <TableCell key={d} className={cn("text-right tabular-nums", d === dateKey && "bg-primary/10")}>
                      {row.values[d]?.projection?.toLocaleString() ?? "—"}
                    </TableCell>
                  ))}
                </TableRow>
                <TableRow key={row.label + "-a"} className="bg-muted/30">
                  <TableCell className="sticky left-0 bg-muted/40 text-muted-foreground whitespace-nowrap">↳ Actual</TableCell>
                  {parsed.projectionDates.map(d => {
                    const v = row.values[d];
                    const ok = v?.projection != null && v?.actual != null && v.actual >= v.projection;
                    return (
                      <TableCell key={d} className={cn("text-right tabular-nums", d === dateKey && "bg-primary/10", ok && "text-success font-medium")}>
                        {v?.actual?.toLocaleString() ?? "—"}
                      </TableCell>
                    );
                  })}
                </TableRow>
              </>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/* ============================= small atoms ============================= */

function KPI({ label, value, icon, tone, sub }: {
  label: string; value: number | string; icon: React.ReactNode;
  tone: "primary" | "success" | "warning" | "destructive"; sub?: string;
}) {
  const toneCls = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/15 text-success",
    warning: "bg-warning/25 text-warning-foreground",
    destructive: "bg-destructive/10 text-destructive",
  }[tone];
  return (
    <Card className="overflow-hidden rounded-2xl border-0 shadow-sm hover:shadow-md transition-shadow">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center", toneCls)}>{icon}</div>
          {sub && <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">{sub}</span>}
        </div>
        <div className="mt-4">
          <div className="text-3xl font-bold tracking-tight">{value}</div>
          <div className="text-xs text-muted-foreground mt-1">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: "success" | "destructive" }) {
  const cls = accent === "success" ? "text-success" : accent === "destructive" ? "text-destructive" : "";
  return (
    <div className="rounded-md bg-muted/40 p-2">
      <div className={cn("text-lg font-semibold", cls)}>{value}</div>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: "success" | "destructive" }) {
  const cls = accent === "success" ? "text-success font-semibold" : accent === "destructive" ? "text-destructive font-semibold" : "font-medium";
  return (
    <div className="flex justify-between gap-2">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={cn("text-xs", cls)}>{value}</span>
    </div>
  );
}

// Silence unused warnings for re-exported types used only via JSX paths
void PROCESSES; void DEPLOYMENTS; void Gauge; void Timer; void Bell; void DEP_PROCESSES; void Activity; void Zap;
