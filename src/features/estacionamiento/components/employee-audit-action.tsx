"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useDemoState } from "@/features/estacionamiento/demo/demo-provider";
import type { DemoAudit } from "@/features/estacionamiento/domain/demo.types";
import { selectActiveShift } from "@/features/estacionamiento/domain/selectors";

const argentinaDateTime = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Argentina/Buenos_Aires",
});

export function EmployeeAuditAction() {
  const { state, runDemoOperation } = useDemoState();
  const activeShift = selectActiveShift(state);
  const [auditToPrint, setAuditToPrint] = useState<DemoAudit>();
  const [error, setError] = useState("");
  const printedAuditId = useRef("");

  useEffect(() => {
    if (!auditToPrint || printedAuditId.current === auditToPrint.id) {
      return;
    }

    printedAuditId.current = auditToPrint.id;
    window.print();
  }, [auditToPrint]);

  function printCurrentOccupancy(): void {
    const result = runDemoOperation({ type: "create-audit" });

    if (!result.success) {
      setError(result.message);
      return;
    }

    const audit = result.state.audits.at(-1);

    if (!audit) {
      setError("No se pudo preparar la auditoría.");
      return;
    }

    setError("");
    setAuditToPrint(audit);
  }

  return (
    <>
      <Button className="min-h-11 w-full rounded-xl px-2 text-xs" disabled={!activeShift} onClick={printCurrentOccupancy} type="button" variant="outline">
        Imprimir auditoría
      </Button>
      {error ? <p className="mt-2 text-xs text-destructive" role="alert">{error}</p> : null}
      {auditToPrint ? (
        <article aria-hidden="true" className="employee-audit-print audit-print print-receipt thermal-receipt">
          <header>
            <p>{auditToPrint.parkingName}</p>
            <h1>Auditoría de playa</h1>
            <p>Emitida {argentinaDateTime.format(new Date(auditToPrint.createdAt))} · Argentina</p>
            <p>{auditToPrint.vehicles.length} vehículos activos</p>
          </header>
          {auditToPrint.vehicles.length ? (
            <ol>
              {auditToPrint.vehicles.map((vehicle) => (
                <li key={vehicle.stayId}>
                  <strong>{vehicle.plateFragment}</strong>
                  <span>Ingreso {argentinaDateTime.format(new Date(vehicle.enteredAt))}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p>No hay vehículos activos en la playa.</p>
          )}
        </article>
      ) : null}
    </>
  );
}
