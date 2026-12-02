import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_SEED_STATE } from "@/constants/demo-fixture.constant";
import { applyDemoAction } from "./demo.operations";
import { normalizePlateFragment } from "./plate";
import { selectActiveStaySummaries, selectActiveStays, selectCashSummary, selectDailyRevenue, selectExactActiveStay, selectMatchingActiveStays, selectOccupancy } from "./selectors";
import { selectMovementRecords } from "./reporting";
import { calculateStayPrice } from "./tariff";
import { entrySchema } from "../validation/entry.schema";
import { staySearchSchema } from "../validation/stay-search.schema";
import { receivedCashSchema } from "../validation/payment.schema";

describe("estado demo del estacionamiento", () => {
  it("convierte efectivo a centavos y rechaza importes insuficientes, negativos o mal formados", () => {
    assert.equal(receivedCashSchema.parse("8000"), 800_000);
    assert.equal(receivedCashSchema.parse("8000,50"), 800_050);
    assert.equal(receivedCashSchema.safeParse("7559").success, true);
    assert.equal(receivedCashSchema.safeParse("-1").success, false);
    assert.equal(receivedCashSchema.safeParse("12,345").success, false);
    assert.equal(receivedCashSchema.safeParse("0").success, false);
  });

  it("valida el ingreso con fragmentos alfanuméricos y normaliza antes de registrar", () => {
    const validEntry = entrySchema.safeParse({ category: "auto", plateFragment: " 782z " });

    assert.equal(validEntry.success, true);

    if (validEntry.success) {
      assert.equal(validEntry.data.plateFragment, "782Z");
    }

    assert.equal(entrySchema.safeParse({ category: "auto", plateFragment: "" }).success, false);
    assert.equal(entrySchema.safeParse({ category: "auto", plateFragment: "78-2" }).success, false);
  });

  it("normaliza la patente y rechaza identificadores duplicados entre estadías activas", () => {
    assert.equal(normalizePlateFragment(" 782z "), "782Z");

    const duplicate = applyDemoAction(DEMO_SEED_STATE, {
      type: "register-entry",
      id: "stay-new-duplicate-plate",
      occurredAt: "2026-11-09T11:00:00.000-03:00",
      plateFragment: "782z",
      category: "moto",
    });

    assert.equal(duplicate.success, false);
    assert.equal(duplicate.state.stays.length, DEMO_SEED_STATE.stays.length);

    const newEntry = applyDemoAction(DEMO_SEED_STATE, {
      type: "register-entry",
      id: "stay-new-unique-plate",
      occurredAt: "2026-11-09T11:00:00.000-03:00",
      plateFragment: " new2 ",
      category: "moto",
    });

    assert.equal(newEntry.success, true);
    assert.equal(newEntry.state.stays.at(-1)?.plateFragment, "NEW2");
    assert.equal(newEntry.state.stays.at(-1)?.ticketNumber, 6);
    assert.equal(newEntry.state.stays.at(-1)?.id, "stay-new-unique-plate");

    const historicalReentry = applyDemoAction(DEMO_SEED_STATE, {
      type: "register-entry",
      id: "stay-historical-reentry",
      occurredAt: "2026-11-09T11:00:00.000-03:00",
      plateFragment: "ab123cd",
      category: "auto",
    });

    assert.equal(historicalReentry.success, true);
    assert.equal(historicalReentry.state.stays.at(-1)?.plateFragment, "AB123CD");
  });

  it("resuelve identificadores exactos y valida la búsqueda parcial", () => {
    const matches = selectMatchingActiveStays(DEMO_SEED_STATE, " 782 ");

    const activeIdentifiers = selectActiveStays(DEMO_SEED_STATE).map((stay) => stay.plateFragment);
    assert.equal(new Set(activeIdentifiers).size, activeIdentifiers.length);
    assert.equal(matches.length, 1);
    assert.equal(selectExactActiveStay(DEMO_SEED_STATE, " 782z ")?.id, "stay-active-001");
    assert.equal(selectExactActiveStay(DEMO_SEED_STATE, "782")?.id, undefined);
    assert.deepEqual(selectMatchingActiveStays(DEMO_SEED_STATE, "78-2"), []);
    assert.deepEqual(selectMatchingActiveStays(DEMO_SEED_STATE, "ABC"), []);
    assert.equal(staySearchSchema.safeParse(" 782z ").data, "782Z");
    assert.equal(staySearchSchema.safeParse("78-2").success, false);
    assert.equal(staySearchSchema.safeParse("").success, true);
  });

  it("calcula bloques de tarifa ilustrativa y rechaza fechas o tarifas inválidas", () => {
    const autoTariff = DEMO_SEED_STATE.tariffs.find((tariff) => tariff.category === "auto");
    assert.ok(autoTariff);

    const expectedPrice = calculateStayPrice(
      "2026-11-09T08:35:00.000-03:00",
      "2026-11-09T12:05:00.000-03:00",
      autoTariff,
    );
    assert.deepEqual(expectedPrice, {
      billableMinutes: 210,
      blocks: 7,
      fractionMinutes: 30,
      tariffPerFractionCents: 108_000,
      totalCents: 756_000,
    });

    assert.equal(calculateStayPrice("fecha inválida", "2026-11-09T12:05:00.000-03:00", autoTariff), null);
    assert.equal(calculateStayPrice("2026-11-09T12:05:00.000-03:00", "2026-11-09T12:04:00.000-03:00", autoTariff), null);
    assert.equal(calculateStayPrice("2026-11-09T08:35:00.000-03:00", "2026-11-09T09:05:00.000-03:00", { ...autoTariff, fractionMinutes: 0 }), null);
  });

  it("deriva ocupación y conserva pagos atómicos en el historial", () => {
    const tariff = DEMO_SEED_STATE.tariffs[0];
    assert.ok(tariff);
    const price = calculateStayPrice(
      "2026-11-09T08:35:00.000-03:00",
      "2026-11-09T12:05:00.000-03:00",
      tariff,
    );
    assert.equal(price?.totalCents, 756_000);

    const result = applyDemoAction(DEMO_SEED_STATE, {
      type: "confirm-payment-and-exit",
      id: "payment-demo-test",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      stayId: "stay-active-001",
      method: "efectivo",
      totalCents: 756_000,
      receivedCents: 800_000,
      requestInvoice: true,
    });

    assert.equal(result.success, true);
    assert.equal(selectActiveStays(result.state).length, 2);
    assert.equal(selectOccupancy(result.state).byCategory.auto, 0);
    assert.equal(result.state.payments.at(-1)?.changeCents, 44_000);
    assert.equal(result.state.payments.at(-1)?.netCents, 756_000);
    assert.equal(result.state.invoiceRequests.at(-1)?.status, "pending");
    const paymentMovement = selectMovementRecords(result.state, {
      from: "",
      to: "",
      employeeId: "all",
      shiftId: "all",
      method: "all",
    }).find((record) => record.payment?.id === "payment-demo-test");
    assert.equal(paymentMovement?.invoiceRequest?.stayId, "stay-active-001");
    assert.equal(result.state.movements.at(-1)?.paymentId, "payment-demo-test");
    assert.equal(selectCashSummary(result.state, "shift-current")?.expectedCashCents, 781_000);

    const repeatedPayment = applyDemoAction(result.state, {
      type: "confirm-payment-and-exit",
      id: "payment-demo-test-repeat",
      occurredAt: "2026-11-09T12:06:00.000-03:00",
      stayId: "stay-active-001",
      method: "efectivo",
      totalCents: 756_000,
      receivedCents: 800_000,
      requestInvoice: false,
    });

    assert.equal(repeatedPayment.success, false);
    assert.equal(repeatedPayment.state.payments.length, result.state.payments.length);
  });

  it("resume ocupación por categoría, duración y recaudación diaria local", () => {
    const currentTime = new Date("2026-11-09T12:00:00.000-03:00");
    const activeStaySummaries = selectActiveStaySummaries(DEMO_SEED_STATE, currentTime);
    const dailyRevenue = selectDailyRevenue(DEMO_SEED_STATE, currentTime);

    assert.equal(activeStaySummaries.length, 3);
    assert.equal(activeStaySummaries[0]?.stay.id, "stay-active-001");
    assert.equal(activeStaySummaries[0]?.elapsedMinutes, 205);
    assert.equal(activeStaySummaries[0]?.employeeName, "Ana Gómez");
    assert.deepEqual(selectOccupancy(DEMO_SEED_STATE).byCategory, { auto: 1, camioneta: 1, moto: 1 });
    assert.deepEqual(dailyRevenue, {
      paymentCount: 0,
      totalCents: 0,
      netByMethod: { efectivo: 0, debito: 0, transferencia: 0 },
    });

    const paymentTodayState = {
      ...DEMO_SEED_STATE,
      payments: [
        ...DEMO_SEED_STATE.payments,
        {
          id: "payment-today",
          stayId: "stay-active-001",
          shiftId: "shift-current",
          method: "transferencia" as const,
          totalCents: 50_000,
          changeCents: 0,
          netCents: 50_000,
          paidAt: "2026-11-10T01:30:00.000+00:00",
          employeeId: "employee-ana",
          fractionMinutes: 30,
          tariffPerFractionCents: 50_000,
        },
      ],
    };

    assert.deepEqual(selectDailyRevenue(paymentTodayState, currentTime), {
      paymentCount: 1,
      totalCents: 50_000,
      netByMethod: { efectivo: 0, debito: 0, transferencia: 50_000 },
    });

    const zeroCapacityState = { ...DEMO_SEED_STATE, settings: { ...DEMO_SEED_STATE.settings, capacity: 0 } };
    const exceededCapacityState = { ...DEMO_SEED_STATE, settings: { ...DEMO_SEED_STATE.settings, capacity: 2 } };
    assert.deepEqual(selectOccupancy(zeroCapacityState), {
      active: 3,
      byCategory: { auto: 1, camioneta: 1, moto: 1 },
      capacity: 0,
      available: 0,
      percentage: 0,
    });
    assert.equal(selectOccupancy(exceededCapacityState).available, 0);
    assert.equal(selectOccupancy(exceededCapacityState).percentage, 150);
  });

  it("no crea una solicitud de factura cuando el cobro se confirma sin marcarla", () => {
    const tariff = DEMO_SEED_STATE.tariffs[0];
    assert.ok(tariff);
    const price = calculateStayPrice(
      "2026-11-09T08:35:00.000-03:00",
      "2026-11-09T12:05:00.000-03:00",
      tariff,
    );
    assert.ok(price);
    const initialInvoiceRequests = DEMO_SEED_STATE.invoiceRequests.length;

    const result = applyDemoAction(DEMO_SEED_STATE, {
      type: "confirm-payment-and-exit",
      id: "payment-without-invoice-test",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      stayId: "stay-active-001",
      method: "debito",
      totalCents: price.totalCents,
      requestInvoice: false,
    });

    assert.equal(result.success, true);
    assert.equal(result.state.invoiceRequests.length, initialInvoiceRequests);
    assert.equal(result.state.invoiceRequests.some((request) => request.stayId === "stay-active-001"), false);
  });

  it("bloquea efectivo insuficiente y operaciones sobre una caja cerrada", () => {
    const invalidPayment = applyDemoAction(DEMO_SEED_STATE, {
      type: "confirm-payment-and-exit",
      id: "payment-insufficient",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      stayId: "stay-active-001",
      method: "efectivo",
      totalCents: 756_000,
      receivedCents: 1,
      requestInvoice: false,
    });
    assert.equal(invalidPayment.success, false);

    const closedShiftState = {
      ...DEMO_SEED_STATE,
      shifts: DEMO_SEED_STATE.shifts.map((shift) => {
        if (shift.id === "shift-current") {
          return { ...shift, status: "closed" as const };
        }

        return shift;
      }),
    };
    const rejectedEntry = applyDemoAction(closedShiftState, {
      type: "register-entry",
      id: "entry-closed-shift",
      occurredAt: "2026-11-09T11:00:00.000-03:00",
      plateFragment: "ABC123",
      category: "auto",
    });
    assert.equal(rejectedEntry.success, false);

    const rejectedClosedShiftPayment = applyDemoAction(closedShiftState, {
      type: "confirm-payment-and-exit",
      id: "payment-after-shift-close",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      stayId: "stay-active-001",
      method: "debito",
      totalCents: 756_000,
      requestInvoice: false,
    });
    assert.equal(rejectedClosedShiftPayment.success, false);
    assert.equal(rejectedClosedShiftPayment.state.payments.length, DEMO_SEED_STATE.payments.length);

  });

  it("registra arqueo, ajustes y cierre sin mezclar métodos electrónicos con efectivo", () => {
    const electronicPayment = applyDemoAction(DEMO_SEED_STATE, {
      type: "confirm-payment-and-exit",
      id: "payment-debit-current",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      stayId: "stay-active-001",
      method: "debito",
      totalCents: 756_000,
      requestInvoice: false,
    });
    assert.equal(electronicPayment.success, true);
    assert.equal(selectCashSummary(electronicPayment.state, "shift-current")?.expectedCashCents, 25_000);
    assert.equal(selectCashSummary(electronicPayment.state, "shift-current")?.netByMethod.debito, 756_000);

    const adjustmentIn = applyDemoAction(electronicPayment.state, {
      type: "record-cash-adjustment",
      id: "cash-adjustment-in",
      occurredAt: "2026-11-09T11:00:00.000-03:00",
      direction: "in",
      amountCents: 50_000,
      reason: "Fondo adicional",
    });
    assert.equal(adjustmentIn.success, true);

    const adjustmentOut = applyDemoAction(adjustmentIn.state, {
      type: "record-cash-adjustment",
      id: "cash-adjustment-out",
      occurredAt: "2026-11-09T11:10:00.000-03:00",
      direction: "out",
      amountCents: 10_000,
      reason: "Compra de cambio",
    });
    assert.equal(adjustmentOut.success, true);
    assert.equal(selectCashSummary(adjustmentOut.state, "shift-current")?.expectedCashCents, 65_000);

    const adjustmentWithoutReason = applyDemoAction(DEMO_SEED_STATE, {
      type: "record-cash-adjustment",
      id: "cash-adjustment-without-reason",
      occurredAt: "2026-11-09T11:10:00.000-03:00",
      direction: "in",
      amountCents: 1_000,
      reason: "   ",
    });
    assert.equal(adjustmentWithoutReason.success, false);

    const exactCashCount = applyDemoAction(adjustmentOut.state, {
      type: "close-shift",
      id: "cash-count-exact",
      occurredAt: "2026-11-09T11:20:00.000-03:00",
      countedCents: 65_000,
    });
    assert.equal(exactCashCount.success, true);
    assert.equal(exactCashCount.state.cashCounts.at(-1)?.differenceCents, 0);

    const surplusCashCount = applyDemoAction(adjustmentOut.state, {
      type: "close-shift",
      id: "cash-count-surplus",
      occurredAt: "2026-11-09T11:20:00.000-03:00",
      countedCents: 66_000,
    });
    assert.equal(surplusCashCount.success, true);
    assert.equal(surplusCashCount.state.cashCounts.at(-1)?.differenceCents, 1_000);

    const negativeCashCount = applyDemoAction(adjustmentOut.state, {
      type: "close-shift",
      id: "cash-count-negative",
      occurredAt: "2026-11-09T11:20:00.000-03:00",
      countedCents: -1,
    });
    assert.equal(negativeCashCount.success, false);

    const closedShift = applyDemoAction(adjustmentOut.state, {
      type: "close-shift",
      id: "cash-count-current",
      occurredAt: "2026-11-09T11:30:00.000-03:00",
      countedCents: 64_800,
    });
    assert.equal(closedShift.success, true);
    assert.equal(closedShift.state.shifts.find((shift) => shift.id === "shift-current")?.closedCashCountId, "cash-count-current");
    assert.equal(closedShift.state.cashCounts.length, adjustmentOut.state.cashCounts.length + 1);
    assert.equal(closedShift.state.cashCounts.at(-1)?.differenceCents, -200);
    assert.equal(closedShift.state.cashCounts.at(-1)?.openingCashCents, 25_000);
    assert.equal(closedShift.state.movements.at(-1)?.kind, "shift-close");

    const repeatedShiftClose = applyDemoAction(closedShift.state, {
      type: "close-shift",
      id: "shift-close-repeat",
      occurredAt: "2026-11-09T11:31:00.000-03:00",
      countedCents: 64_800,
    });
    assert.equal(repeatedShiftClose.success, false);

    const nextShift = applyDemoAction(closedShift.state, {
      type: "open-shift",
      id: "shift-after-close",
      occurredAt: "2026-11-09T11:32:00.000-03:00",
      employeeId: "employee-lucia",
      label: "Tarde",
      openingCashCents: 0,
    });
    assert.equal(nextShift.success, true);
    assert.equal(nextShift.state.cashCounts.find((item) => item.id === "cash-count-current")?.countedCents, 64_800);
    assert.equal(nextShift.state.cashCounts.find((item) => item.id === "cash-count-current")?.expectedCents, 65_000);

    const cashReconciliationState = {
      ...DEMO_SEED_STATE,
      shifts: DEMO_SEED_STATE.shifts.map((shift) => {
        if (shift.id === "shift-current") {
          return { ...shift, openingCashCents: 23_500_000 };
        }

        return shift;
      }),
    };
    const expectedCash = selectCashSummary(cashReconciliationState, "shift-current");
    assert.equal(expectedCash?.expectedCashCents, 23_500_000);

    const reconciliation = applyDemoAction(cashReconciliationState, {
      type: "close-shift",
      id: "cash-count-reconciliation",
      occurredAt: "2026-11-09T12:00:00.000-03:00",
      countedCents: 23_480_000,
    });
    assert.equal(reconciliation.state.cashCounts.at(-1)?.differenceCents, -20_000);

    const rejectedEntry = applyDemoAction(closedShift.state, {
      type: "register-entry",
      id: "entry-after-close",
      occurredAt: "2026-11-09T11:31:00.000-03:00",
      plateFragment: "ABC123",
      category: "auto",
    });
    assert.equal(rejectedEntry.success, false);

  });

  it("registra ingresos sin asignar posiciones y conserva la auditoría tras un egreso", () => {
    const entry = applyDemoAction(DEMO_SEED_STATE, {
      type: "register-entry", id: "stay-no-position-test", occurredAt: "2026-11-09T11:00:00.000-03:00",
      plateFragment: "P45", category: "moto",
    });
    assert.equal(entry.state.stays.at(-1)?.positionId, undefined);
    const audit = applyDemoAction(entry.state, { type: "create-audit", id: "audit-text-test", occurredAt: "2026-11-09T11:10:00.000-03:00" });
    assert.equal(audit.state.audits.at(-1)?.vehicles.find((vehicle) => vehicle.stayId === "stay-no-position-test")?.positionId, undefined);
    const tariff = audit.state.tariffs.find((item) => item.category === "moto");
    assert.ok(tariff);
    const price = calculateStayPrice("2026-11-09T11:00:00.000-03:00", "2026-11-09T12:00:00.000-03:00", tariff);
    assert.ok(price);
    const exit = applyDemoAction(audit.state, { type: "confirm-payment-and-exit", id: "payment-no-position-test", occurredAt: "2026-11-09T12:00:00.000-03:00", stayId: "stay-no-position-test", method: "debito", totalCents: price.totalCents, requestInvoice: false });
    assert.equal(exit.success, true);
    assert.equal(selectActiveStays(exit.state).some((stay) => stay.id === "stay-no-position-test"), false);
    assert.equal(exit.state.audits.at(-1)?.vehicles.some((vehicle) => vehicle.stayId === "stay-no-position-test"), true);
  });

  it("requiere un turno abierto y conserva una lista vacía como auditoría válida", () => {
    const closedState = { ...DEMO_SEED_STATE, shifts: DEMO_SEED_STATE.shifts.map((shift) => shift.status === "open" ? { ...shift, status: "closed" as const, closedAt: "2026-11-09T16:00:00.000-03:00" } : shift) };
    const rejected = applyDemoAction(closedState, { type: "create-audit", id: "audit-closed", occurredAt: "2026-11-09T16:01:00.000-03:00" });
    assert.equal(rejected.success, false);
    assert.equal(rejected.state.audits.some((audit) => audit.id === "audit-closed"), false);

    const emptyState = { ...DEMO_SEED_STATE, stays: DEMO_SEED_STATE.stays.map((stay) => ({ ...stay, status: "closed" as const })) };
    const emptyAudit = applyDemoAction(emptyState, { type: "create-audit", id: "audit-empty", occurredAt: "2026-11-09T16:01:00.000-03:00" });
    assert.equal(emptyAudit.success, true);
    assert.deepEqual(emptyAudit.state.audits.at(-1)?.vehicles, []);
    assert.equal(emptyAudit.state.audits.at(-1)?.shiftId, "shift-current");
  });

  it("ordena la captura por ingreso y distingue fragmentos repetidos por ticket e ID", () => {
    const audit = applyDemoAction(DEMO_SEED_STATE, { type: "create-audit", id: "audit-order", occurredAt: "2026-11-09T16:01:00.000-03:00" });
    assert.equal(audit.success, true);
    const vehicles = audit.state.audits.at(-1)?.vehicles ?? [];
    assert.deepEqual(vehicles.map((vehicle) => vehicle.enteredAt), vehicles.map((vehicle) => vehicle.enteredAt).toSorted((first, second) => Date.parse(first) - Date.parse(second)));
    const duplicates = vehicles.filter((vehicle) => vehicle.plateFragment === "782Z");
    assert.equal(new Set(duplicates.map((vehicle) => vehicle.stayId)).size, duplicates.length);
    assert.equal(new Set(duplicates.map((vehicle) => vehicle.ticketNumber)).size, duplicates.length);
    assert.equal(vehicles.every((vehicle) => !vehicle.positionId), true);
  });

  it("descuenta una vez el gasto en efectivo y conserva empleados desactivados", () => {
    const expense = applyDemoAction(DEMO_SEED_STATE, { type: "record-expense", id: "expense-test", occurredAt: "2026-11-09T12:00:00.000-03:00", expenseDate: "2026-11-09T12:00:00.000-03:00", category: "Insumos", concept: "Papel", method: "efectivo", amountCents: 5_000 });
    assert.equal(expense.success, true);
    assert.equal(expense.state.expenses.length, 1);
    assert.equal(expense.state.cashAdjustments.length, 0);
    assert.equal(selectCashSummary(expense.state, "shift-current")?.expectedCashCents, 20_000);
    const employee = applyDemoAction(expense.state, { type: "save-employee", id: "edit-employee-test", occurredAt: "2026-11-09T12:05:00.000-03:00", employeeId: "employee-ana", displayName: "Ana Gómez", username: "ana", active: false });
    assert.equal(employee.state.employees.find((item) => item.id === "employee-ana")?.active, false);
    assert.equal(employee.state.shifts.find((item) => item.employeeId === "employee-ana")?.id, "shift-current");
  });

  it("permite abrir otro turno desde la terminal con un empleado activo", () => {
    const state = { ...DEMO_SEED_STATE, shifts: DEMO_SEED_STATE.shifts.map((shift) => shift.id === "shift-current" ? { ...shift, status: "closed" as const, closedAt: "2026-11-09T16:00:00.000-03:00", closedCashCountId: "cash-count-yesterday" } : shift) };
    const invalid = applyDemoAction(state, { type: "open-shift", id: "shift-invalid", occurredAt: "2026-11-09T16:10:00.000-03:00", employeeId: "missing", label: "Tarde", openingCashCents: 0 });
    assert.equal(invalid.success, false);
    const opened = applyDemoAction(state, { type: "open-shift", id: "shift-next", occurredAt: "2026-11-09T16:10:00.000-03:00", employeeId: "employee-lucia", label: "Tarde", openingCashCents: 50_000 });
    assert.equal(opened.success, true);
    assert.equal(opened.state.shifts.at(-1)?.employeeId, "employee-lucia");
    assert.equal(opened.state.shifts.at(-1)?.label, "Tarde");
    assert.equal(selectCashSummary(opened.state, "shift-next")?.expectedCashCents, 50_000);
  });

  it("crea cuentas con usuario único, nombre normalizado y contraseña ficticia", () => {
    const created = applyDemoAction(DEMO_SEED_STATE, {
      type: "save-employee",
      id: "employee-new-account",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      displayName: "Empleado de prueba",
      username: " Nuevo.Operador ",
      password: "clave-123",
      active: true,
    });

    assert.equal(created.success, true);
    assert.deepEqual(created.state.employees.at(-1), {
      id: "employee-new-account",
      displayName: "Empleado de prueba",
      username: "nuevo.operador",
      password: "clave-123",
      active: true,
    });

    const duplicate = applyDemoAction(DEMO_SEED_STATE, {
      type: "save-employee",
      id: "employee-duplicate-account",
      occurredAt: "2026-11-09T12:05:00.000-03:00",
      displayName: "Otro operador",
      username: "ANA",
      password: "clave-123",
      active: true,
    });

    assert.equal(duplicate.success, false);
    assert.equal(duplicate.state.employees.length, DEMO_SEED_STATE.employees.length);
  });

});
