"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDemoState } from "../demo/demo-provider";
import { getLocalDateKey } from "../domain/date.utils";
import { selectActiveShift, selectCashSummary } from "../domain/selectors";
import { AdminBarChart, AdminComparison, AdminDonut, AdminPanel, AdminStat, formatDateTime, formatMoney } from "./admin-visuals";
import { AdminExpenses } from "./admin-expenses";
import { AdminEmployees } from "./admin-employees";
import { MovementHistory } from "./movement-history";
import { RevenueReports } from "./revenue-reports";
import { CashReceipt } from "./cash-register";
import type { DemoCashCount } from "../domain/demo.types";
import { movementRangeSchema } from "../validation/movement-range.schema";

const tabs = ["Resumen financiero", "Movimientos de caja", "Gastos", "Historial de turnos", "Personal", "Reportes y auditorías"] as const;
type Tab = typeof tabs[number];

function exportCsv(rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "la-plaza-reporte-demo.csv"; link.click(); URL.revokeObjectURL(url);
}

export function ShiftCashHub({ initialTab = "Resumen financiero", initialReportView = "recaudacion" }: Readonly<{ initialTab?: Tab; initialReportView?: "recaudacion" | "movimientos" }>) {
  const { state, isHydrated } = useDemoState();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [selectedShiftId, setSelectedShiftId] = useState<string>();
  const [reportView, setReportView] = useState<"recaudacion" | "movimientos">(initialReportView);
  const [cashFrom, setCashFrom] = useState("");
  const [cashTo, setCashTo] = useState("");
  const [cashEmployeeId, setCashEmployeeId] = useState("all");
  const [cashShiftId, setCashShiftId] = useState("all");
  const activeShift = selectActiveShift(state);
  const shift = state.shifts.find((item) => item.id === selectedShiftId) ?? activeShift ?? state.shifts.at(-1);
  const cash = shift ? selectCashSummary(state, shift.id) : undefined;
  const payments = state.payments.filter((payment) => payment.shiftId === shift?.id);
  const expenses = state.expenses.filter((expense) => expense.shiftId === shift?.id);
  const revenue = payments.reduce((sum, payment) => sum + payment.netCents, 0);
  const expenseTotal = expenses.reduce((sum, expense) => sum + expense.amountCents, 0);
  const entries = state.movements.filter((movement) => movement.shiftId === shift?.id && movement.kind === "entry").length;
  const exits = state.movements.filter((movement) => movement.shiftId === shift?.id && movement.kind === "payment").length;
  const count = shift?.closedCashCountId ? state.cashCounts.find((item) => item.id === shift.closedCashCountId) : undefined;
  let printableCashCount: DemoCashCount | undefined;
  if (count) {
    const cashExpensesCents = expenses.filter((expense) => expense.method === "efectivo").reduce((total, expense) => total + expense.amountCents, 0);
    printableCashCount = { ...count, openingCashCents: count.openingCashCents ?? cash?.openingCashCents, netByMethod: count.netByMethod ?? cash?.netByMethod, adjustmentInCents: count.adjustmentInCents ?? cash?.adjustmentInCents, adjustmentOutCents: count.adjustmentOutCents ?? cash?.adjustmentOutCents, cashExpensesCents: count.cashExpensesCents ?? cashExpensesCents };
  }
  const hourLabels = Array.from({ length: 12 }, (_, index) => String(index * 2).padStart(2, "0"));
  const hourValues = hourLabels.map((hour) => payments.filter((payment) => Number(new Intl.DateTimeFormat("en", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(payment.paidAt))) >= Number(hour) && Number(new Intl.DateTimeFormat("en", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(payment.paidAt))) < Number(hour) + 2).reduce((sum, payment) => sum + payment.netCents, 0));
  const week = Array.from({ length: 7 }, (_, index) => { const day = new Date(); day.setDate(day.getDate() - 6 + index); return day; });
  const weekValues = week.map((day) => state.payments.filter((payment) => getLocalDateKey(new Date(payment.paidAt)) === getLocalDateKey(day)).reduce((sum, payment) => sum + payment.netCents, 0));
  const shiftComparisons = [...state.shifts].slice(-5).map((item) => ({
    label: `${item.label ?? "Turno"} · ${formatDateTime(item.openedAt)}`,
    value: state.payments.filter((payment) => payment.shiftId === item.id).reduce((sum, payment) => sum + payment.netCents, 0),
    color: item.id === shift?.id ? "var(--chart-auto)" : "var(--brand-sky-500)",
  }));
  const cashRangeValidation = movementRangeSchema.safeParse({ from: cashFrom, to: cashTo });
  const closedShifts = [...state.shifts].filter((item) => {
    if (item.status !== "closed") {
      return false;
    }

    const closingDate = getLocalDateKey(new Date(item.closedAt ?? item.openedAt));
    const matchesFrom = !cashFrom || closingDate >= cashFrom;
    const matchesTo = !cashTo || closingDate <= cashTo;
    const matchesEmployee = cashEmployeeId === "all" || item.employeeId === cashEmployeeId;
    const matchesShift = cashShiftId === "all" || item.id === cashShiftId;

    return matchesFrom && matchesTo && matchesEmployee && matchesShift;
  }).toReversed();

  function updateCashEmployee(value: string) {
    setCashEmployeeId(value);
    setCashShiftId("all");
  }

  function updateCashShift(value: string) {
    setCashShiftId(value);

    if (value !== "all") {
      setSelectedShiftId(value);
    }
  }

  if (!isHydrated) return <p className="rounded-2xl bg-white p-6 text-muted-foreground">Cargando turnos y cajas…</p>;
  return <div className="space-y-6"><div><p className="text-xs font-bold tracking-[0.18em] text-secondary uppercase">Gestión financiera</p><h1 className="font-display mt-2 text-3xl font-extrabold text-primary">Turnos y Cajas</h1><p className="mt-2 text-sm text-muted-foreground">Recaudación, caja, gastos, personal y reportes de la demo.</p></div>
    <div className="overflow-x-auto rounded-2xl border border-border bg-white p-1.5 sm:overflow-visible"><div className="flex min-w-max gap-1 sm:min-w-0 sm:flex-wrap" role="tablist" aria-label="Módulos de turnos y cajas">{tabs.map((item) => <Button aria-selected={tab === item} className="whitespace-nowrap rounded-xl" key={item} onClick={() => setTab(item)} role="tab" variant={tab === item ? "brand" : "ghost"}>{item}</Button>)}</div></div>
    {tab === "Resumen financiero" ? <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-secondary/20 bg-secondary/10 p-4 text-sm"><span><strong>Turno {shift?.status === "open" ? "activo" : "cerrado"}</strong> · {shift ? state.employees.find((employee) => employee.id === shift.employeeId)?.displayName : "Sin turno"} · {shift ? formatDateTime(shift.openedAt) : "—"}</span><Button onClick={() => setTab("Historial de turnos")} variant="outline">Ver historial</Button></div><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><AdminStat label="Recaudación del turno" value={formatMoney(revenue)} detail={`${payments.length} cobros`} accent /><AdminStat label="Vehículos" value={`${entries} / ${exits}`} detail="Ingresos / salidas" /><AdminStat label="Gastos" value={formatMoney(expenseTotal)} detail={`${expenses.length} registrados`} /><AdminStat label="Resultado estimado" value={formatMoney(revenue - expenseTotal)} detail="Cobros menos gastos" /></div><div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]"><AdminPanel title="Conciliación de efectivo" subtitle="Solo los cobros y gastos en efectivo afectan la caja"><div className="grid gap-2 text-sm sm:grid-cols-2"><div className="space-y-3"><div className="flex justify-between"><span>Fondo inicial</span><strong>{formatMoney(cash?.openingCashCents ?? 0)}</strong></div><div className="flex justify-between"><span>Cobros en efectivo</span><strong>{formatMoney(cash?.netByMethod.efectivo ?? 0)}</strong></div><div className="flex justify-between"><span>Ajustes de entrada</span><strong>{formatMoney(cash?.adjustmentInCents ?? 0)}</strong></div><div className="flex justify-between"><span>Ajustes de salida</span><strong>{formatMoney(cash?.adjustmentOutCents ?? 0)}</strong></div><div className="flex justify-between"><span>Gastos en efectivo</span><strong>{formatMoney(expenses.filter((item) => item.method === "efectivo").reduce((sum, item) => sum + item.amountCents, 0))}</strong></div></div><div className="rounded-xl bg-primary p-5 text-white"><p className="text-xs text-sky-100">Efectivo esperado</p><strong className="font-display mt-2 block text-3xl">{formatMoney(cash?.expectedCashCents ?? 0)}</strong><p className="mt-4 text-xs text-sky-100">Contado: {count ? formatMoney(count.countedCents) : "Sin arqueo"}</p><p className="mt-1 text-xs text-sky-100">Diferencia: {count ? formatMoney(count.differenceCents) : "—"}</p></div></div></AdminPanel><AdminPanel title="Medios de pago" subtitle="Distribución de cobros del turno"><AdminDonut center={formatMoney(revenue)} label="total" segments={[{ label: "Efectivo", value: cash?.netByMethod.efectivo ?? 0, color: "var(--chart-van)" }, { label: "Débito", value: cash?.netByMethod.debito ?? 0, color: "var(--chart-auto)" }, { label: "Transferencia", value: cash?.netByMethod.transferencia ?? 0, color: "var(--brand-amber-500)" }]} /></AdminPanel></div><div className="grid gap-5 xl:grid-cols-2"><AdminPanel title="Cobros por horario" subtitle="Bloques de dos horas del turno seleccionado"><AdminBarChart labels={hourLabels.map((hour) => `${hour} h`)} values={hourValues} /></AdminPanel><AdminPanel title="Evolución semanal" subtitle="Cobros de los últimos siete días"><AdminBarChart labels={week.map((day) => String(day.getDate()))} values={weekValues} color="bg-primary" /></AdminPanel></div></div> : null}
    {tab === "Resumen financiero" ? <div className="grid gap-5 xl:grid-cols-2">
      <AdminPanel title="Ingresos y salidas de vehículos" subtitle="Cantidad de movimientos del turno"><AdminComparison formatValue={(value) => `${value} vehículos`} items={[{ label: "Ingresos", value: entries, color: "var(--chart-auto)" }, { label: "Salidas", value: exits, color: "var(--brand-amber-500)" }]} /></AdminPanel>
      <AdminPanel title="Ingresos económicos y gastos" subtitle="Importes registrados en el turno"><AdminComparison items={[{ label: "Cobros", value: revenue, color: "var(--chart-auto)" }, { label: "Gastos", value: expenseTotal, color: "var(--brand-orange-500)" }]} /></AdminPanel>
      <AdminPanel title="Efectivo esperado y contado" subtitle={count ? "Comparación del último arqueo" : "Todavía no hay arqueo en este turno"}><AdminComparison items={[{ label: "Esperado", value: cash?.expectedCashCents ?? 0, color: "var(--chart-van)" }, { label: "Contado", value: count?.countedCents ?? 0, color: "var(--brand-amber-500)" }]} /></AdminPanel>
      <AdminPanel title="Recaudación por turno" subtitle="Comparativa de los últimos cinco turnos"><AdminComparison items={shiftComparisons} /></AdminPanel>
    </div> : null}
    {tab === "Movimientos de caja" ? <div className="grid gap-5 xl:grid-cols-[1fr_20rem]"><AdminPanel title="Movimientos de efectivo" subtitle="Ajustes operativos registrados por el empleado">{state.cashAdjustments.length ? <div className="divide-y divide-border">{[...state.cashAdjustments].reverse().map((item) => <div className="flex justify-between gap-3 py-3 text-sm" key={item.id}><div><strong>{item.direction === "in" ? "Ingreso" : "Egreso"} · {item.reason}</strong><p className="text-xs text-muted-foreground">{formatDateTime(item.occurredAt)} · {item.shiftId}</p></div><strong>{formatMoney(item.amountCents)}</strong></div>)}</div> : <p className="text-sm text-muted-foreground">No hay ajustes de efectivo registrados.</p>}</AdminPanel><AdminPanel title="Estado de caja" subtitle={shift?.id}><div className="space-y-3 text-sm"><p className="flex justify-between"><span>Inicial</span><strong>{formatMoney(cash?.openingCashCents ?? 0)}</strong></p><p className="flex justify-between"><span>Esperado</span><strong>{formatMoney(cash?.expectedCashCents ?? 0)}</strong></p><p className="flex justify-between"><span>Contado</span><strong>{count ? formatMoney(count.countedCents) : "—"}</strong></p><p className="flex justify-between"><span>Diferencia</span><strong>{count ? formatMoney(count.differenceCents) : "—"}</strong></p></div></AdminPanel></div> : null}
    {tab === "Gastos" ? <AdminExpenses /> : null}
    {tab === "Historial de turnos" ? <div className="space-y-5">
      <AdminPanel title="Cajas cerradas" subtitle="Filtrá por fecha, turno y empleado para consultar cada rendición">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="grid gap-2"><Label htmlFor="cash-history-from">Desde</Label><Input className="min-h-11" id="cash-history-from" onChange={(event) => setCashFrom(event.target.value)} type="date" value={cashFrom} /></div>
          <div className="grid gap-2"><Label htmlFor="cash-history-to">Hasta</Label><Input className="min-h-11" id="cash-history-to" onChange={(event) => setCashTo(event.target.value)} type="date" value={cashTo} /></div>
          <div className="grid gap-2"><Label htmlFor="cash-history-employee">Empleado</Label><Select onValueChange={updateCashEmployee} value={cashEmployeeId}><SelectTrigger className="min-h-11 w-full" id="cash-history-employee"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos los empleados</SelectItem>{state.employees.map((employee) => <SelectItem key={employee.id} value={employee.id}>{employee.displayName}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-2"><Label htmlFor="cash-history-shift">Turno</Label><Select onValueChange={updateCashShift} value={cashShiftId}><SelectTrigger className="min-h-11 w-full" id="cash-history-shift"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos los turnos</SelectItem>{state.shifts.filter((item) => item.status === "closed" && (cashEmployeeId === "all" || item.employeeId === cashEmployeeId)).map((item) => <SelectItem key={item.id} value={item.id}>{item.label ?? "Turno"} · {state.employees.find((employee) => employee.id === item.employeeId)?.displayName ?? "Empleado"}</SelectItem>)}</SelectContent></Select></div>
        </div>
        {!cashRangeValidation.success ? <p className="mt-3 text-sm text-destructive" role="alert">{cashRangeValidation.error.issues[0]?.message ?? "Revisá el rango de fechas."}</p> : null}
        {cashRangeValidation.success ? <div className="mt-4 divide-y divide-border">{closedShifts.map((item) => <Button className="h-auto min-h-14 w-full justify-between gap-3 rounded-none py-3 text-left" key={item.id} onClick={() => setSelectedShiftId(item.id)} variant={selectedShiftId === item.id ? "secondary" : "ghost"}><span className="min-w-0"><strong className="block truncate text-primary">{state.employees.find((employee) => employee.id === item.employeeId)?.displayName ?? "—"}</strong><small>{item.label ?? "Turno"} · {formatDateTime(item.closedAt ?? item.openedAt)}</small></span><span className="shrink-0 text-xs font-semibold">Consultar caja →</span></Button>)}{closedShifts.length === 0 ? <p className="py-4 text-sm text-muted-foreground">No hay cajas cerradas con estos filtros.</p> : null}</div> : null}
      </AdminPanel>
      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <AdminPanel title="Detalle de turno" subtitle={shift?.id}><div className="space-y-3 text-sm"><p>Turno: <strong>{shift?.label ?? "Sin nombre"}</strong></p><p>Operador: <strong>{state.employees.find((employee) => employee.id === shift?.employeeId)?.displayName ?? "—"}</strong></p><p>Inicio: {shift ? formatDateTime(shift.openedAt) : "—"}</p><p>Cierre: {shift?.closedAt ? formatDateTime(shift.closedAt) : "Abierto"}</p><p>Ingresos / salidas de vehículos: <strong>{entries} / {exits}</strong></p><p>Recaudación: <strong>{formatMoney(revenue)}</strong></p><p>Gastos: <strong>{formatMoney(expenseTotal)}</strong></p><p>Fondo inicial: <strong>{formatMoney(cash?.openingCashCents ?? 0)}</strong></p><p>Efectivo esperado: <strong>{formatMoney(count?.expectedCents ?? cash?.expectedCashCents ?? 0)}</strong></p><p>Efectivo declarado: <strong>{count ? formatMoney(count.countedCents) : "Sin arqueo"}</strong></p><p>Diferencia: <strong>{count ? formatMoney(count.differenceCents) : "—"}</strong></p><p className="border-t border-border pt-3 text-xs text-muted-foreground">Arqueo operativo registrado por el empleado. La administración solo consulta.</p></div></AdminPanel>
        {printableCashCount && shift ? <CashReceipt cashCount={printableCashCount} employeeName={state.employees.find((employee) => employee.id === shift.employeeId)?.displayName ?? "Empleado"} shiftLabel={shift.label ?? "Turno"} onPrint={() => window.print()} /> : null}
      </div>
    </div> : null}
    {tab === "Personal" ? <AdminEmployees /> : null}
    {tab === "Reportes y auditorías" ? <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2"><Button onClick={() => setReportView("recaudacion")} variant={reportView === "recaudacion" ? "brand" : "outline"}>Recaudación</Button><Button onClick={() => setReportView("movimientos")} variant={reportView === "movimientos" ? "brand" : "outline"}>Movimientos</Button></div><Button onClick={() => exportCsv([["tipo", "fecha", "turno", "empleado", "medio", "importe_ars"], ...state.payments.map((payment) => ["cobro", payment.paidAt, payment.shiftId, payment.employeeId, payment.method, String(payment.netCents / 100)]), ...state.expenses.map((expense) => ["gasto", expense.occurredAt, expense.shiftId, expense.employeeId, expense.method, String(expense.amountCents / 100)])])} variant="outline">Exportar movimientos CSV</Button></div>{reportView === "recaudacion" ? <div className="space-y-5"><RevenueReports /></div> : <MovementHistory />}</div> : null}
  </div>;
}
