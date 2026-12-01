"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDemoState } from "../demo/demo-provider";
import { selectEmployeeOperations } from "../domain/reporting";
import { getLocalDateKey } from "../domain/date.utils";
import type { DemoEmployee } from "../domain/demo.types";
import { movementRangeSchema } from "../validation/movement-range.schema";
import { AdminPanel, formatDateTime, formatMoney } from "./admin-visuals";

const employeeFormSchema = z.object({
  displayName: z.string().trim().min(2, "Ingresá un nombre de al menos dos caracteres."),
  username: z.string().trim().regex(/^[a-zA-Z0-9._-]{3,32}$/u, "Usá entre 3 y 32 letras, números, puntos, guiones o guiones bajos."),
  password: z.string(),
});

export function AdminEmployees() {
  const { state, runDemoOperation } = useDemoState();
  const [selected, setSelected] = useState<string>();
  const [selectedShiftId, setSelectedShiftId] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editing, setEditing] = useState<DemoEmployee | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const employee = state.employees.find((item) => item.id === selected);
  const employeeShifts = state.shifts.filter((shift) => shift.employeeId === employee?.id);
  const availableShifts = employeeShifts.filter((shift) => {
    const date = getLocalDateKey(new Date(shift.closedAt ?? shift.openedAt));
    const matchesFrom = !from || date >= from;
    const matchesTo = !to || date <= to;

    return matchesFrom && matchesTo;
  });
  const rangeValidation = movementRangeSchema.safeParse({ from, to });
  let report: ReturnType<typeof selectEmployeeOperations> | undefined;

  if (employee && rangeValidation.success) {
    report = selectEmployeeOperations(state, { employeeId: employee.id, shiftId: selectedShiftId, from, to });
  }

  function showForm(item: DemoEmployee | null) {
    setEditing(item);
    setName(item?.displayName ?? "");
    setUsername(item?.username ?? "");
    setPassword("");
    setError("");
    setOpen(true);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = employeeFormSchema.safeParse({ displayName: name, username, password });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisá los datos de la cuenta.");
      return;
    }

    if (!editing && parsed.data.password.trim().length < 6) {
      setError("La contraseña ficticia debe tener al menos seis caracteres.");
      return;
    }

    if (editing && parsed.data.password && parsed.data.password.trim().length < 6) {
      setError("La nueva contraseña debe tener al menos seis caracteres.");
      return;
    }

    let nextPassword: string | undefined;

    if (parsed.data.password) {
      nextPassword = parsed.data.password;
    }

    const result = runDemoOperation({
      type: "save-employee",
      employeeId: editing?.id,
      displayName: parsed.data.displayName,
      username: parsed.data.username,
      password: nextPassword,
      active: editing?.active ?? true,
    });

    if (!result.success) {
      setError(result.message);
      return;
    }

    setOpen(false);
    if (editing) {
      toast.success("Empleado actualizado");
    } else {
      toast.success("Empleado creado");
    }
  }

  function toggle(item: DemoEmployee) {
    const result = runDemoOperation({
      type: "save-employee",
      employeeId: item.id,
      displayName: item.displayName,
      username: item.username,
      active: !item.active,
    });

    if (result.success) {
      toast.success(item.active ? "Empleado desactivado" : "Empleado activado");
    } else {
      toast.error(result.message);
    }
  }

  function selectEmployee(employeeId: string) {
    setSelected(employeeId);
    setSelectedShiftId("all");
  }

  function updateShift(value: string) {
    setSelectedShiftId(value);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-primary">Personal</h2>
          <p className="mt-1 text-sm text-muted-foreground">Cuentas ficticias, actividad atribuida y conciliaciones por operador.</p>
        </div>
        <Button className="min-h-11 w-full sm:w-auto" onClick={() => showForm(null)} variant="action">+ Nuevo empleado</Button>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.9fr)]">
        <AdminPanel title="Equipo" subtitle={`${state.employees.filter((item) => item.active).length} activos de ${state.employees.length}`}>
          {state.employees.length ? (
            <div className="divide-y divide-border">
              {state.employees.map((item) => (
                <div className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" key={item.id}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-primary">{item.displayName}</p>
                    <p className="mt-1 text-xs text-muted-foreground">@{item.username} · {item.active ? "Activo" : "Inactivo"} · {state.shifts.filter((shift) => shift.employeeId === item.id).length} turnos</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <Button className="min-h-11" onClick={() => selectEmployee(item.id)} size="sm" variant={selected === item.id ? "brand" : "outline"}>Detalle</Button>
                    <Button className="min-h-11" onClick={() => showForm(item)} size="sm" variant="outline">Editar</Button>
                    <Button className="min-h-11 col-span-2 sm:col-span-1" onClick={() => toggle(item)} size="sm" variant="outline">{item.active ? "Desactivar" : "Activar"}</Button>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">Todavía no hay cuentas de empleado.</p>}
        </AdminPanel>

        <AdminPanel title="Actividad del empleado" subtitle={employee?.displayName ?? "Seleccioná una cuenta para ver su historial"}>
          {employee ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2"><Label htmlFor="employee-from">Desde</Label><Input className="min-h-11" id="employee-from" onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></div>
                <div className="grid gap-2"><Label htmlFor="employee-to">Hasta</Label><Input className="min-h-11" id="employee-to" onChange={(event) => setTo(event.target.value)} type="date" value={to} /></div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label htmlFor="employee-shift">Turno</Label>
                  <Select onValueChange={updateShift} value={selectedShiftId}>
                    <SelectTrigger className="min-h-11 w-full" id="employee-shift"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los turnos</SelectItem>
                      {availableShifts.map((shift) => <SelectItem key={shift.id} value={shift.id}>{shift.label ?? "Turno"} · {formatDateTime(shift.openedAt)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {!rangeValidation.success ? <p className="text-sm text-destructive" role="alert">{rangeValidation.error.issues[0]?.message ?? "Revisá el rango de fechas."}</p> : null}

              {report ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <Metric label="Turnos" value={String(report.shiftCount)} />
                    <Metric label="Entradas" value={String(report.entryCount)} />
                    <Metric label="Salidas" value={String(report.exitCount)} />
                    <Metric label="Cobros" value={String(report.paymentCount)} />
                    <Metric label="Recaudación" value={formatMoney(report.paymentCents)} />
                    <Metric label="Rendiciones" value={String(report.cashCountCount)} />
                    <Metric label="Diferencias de caja" value={formatMoney(report.differenceCents)} />
                  </div>

                  <div className="border-t border-border pt-4">
                    <h3 className="font-semibold text-primary">Turnos del período</h3>
                    {report.shifts.length ? (
                      <ul className="mt-2 divide-y divide-border">
                        {report.shifts.map((shift) => (
                          <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={shift.id}>
                            <span>{shift.label ?? "Turno"} · {formatDateTime(shift.openedAt)}</span>
                            <span className="text-muted-foreground">{shift.status === "open" ? "Abierto" : "Cerrado"}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-2 text-sm text-muted-foreground">No hay turnos en este período.</p>}
                  </div>

                  <div className="border-t border-border pt-4">
                    <h3 className="font-semibold text-primary">Cajas cerradas y diferencias</h3>
                    {report.closures.length ? (
                      <ul className="mt-2 divide-y divide-border">
                        {report.closures.map(({ cashCount, shift }) => (
                          <li className="space-y-2 py-3 text-sm" key={cashCount.id}>
                            <div className="flex flex-wrap justify-between gap-2"><strong>{shift?.label ?? "Turno"}</strong><span className="text-muted-foreground">{formatDateTime(cashCount.createdAt)}</span></div>
                            <div className="grid grid-cols-1 gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                              <span>Esperado {formatMoney(cashCount.expectedCents)}</span>
                              <span>Declarado {formatMoney(cashCount.countedCents)}</span>
                              <span>Diferencia {formatMoney(cashCount.differenceCents)}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-2 text-sm text-muted-foreground">No hay cierres en este período.</p>}
                  </div>
                </>
              ) : null}
            </div>
          ) : <p className="text-sm text-muted-foreground">Elegí un empleado para consultar su actividad.</p>}
        </AdminPanel>
      </div>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar empleado" : "Nuevo empleado"}</DialogTitle>
            <DialogDescription>El usuario y la contraseña sirven para iniciar sesión durante esta demo.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={save}>
            <div className="space-y-2"><Label htmlFor="employee-name">Nombre</Label><Input autoComplete="name" className="min-h-11" id="employee-name" onChange={(event) => setName(event.target.value)} value={name} /></div>
            <div className="space-y-2"><Label htmlFor="employee-username">Usuario</Label><Input autoComplete="username" className="min-h-11" id="employee-username" onChange={(event) => setUsername(event.target.value)} value={username} /><p className="text-xs text-muted-foreground">Único; admite letras, números, punto, guion y guion bajo.</p></div>
            <div className="space-y-2"><Label htmlFor="employee-password">{editing ? "Cambiar contraseña" : "Contraseña ficticia"}</Label><Input autoComplete="new-password" className="min-h-11" id="employee-password" onChange={(event) => setPassword(event.target.value)} placeholder={editing ? "Dejar vacía para conservarla" : "Al menos 6 caracteres"} type="password" value={password} />{editing ? <p className="text-xs text-muted-foreground">La contraseña actual no se muestra.</p> : null}</div>
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <Button className="min-h-11 w-full" type="submit" variant="action">Guardar empleado</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ label, value }: Readonly<{ label: string; value: string }>) {
  return <div className="min-w-0 rounded-xl bg-muted p-3"><strong className="block truncate text-base tabular-nums text-primary sm:text-lg">{value}</strong><span className="text-xs text-muted-foreground">{label}</span></div>;
}
