import { DEMO_MESSAGES } from "@/constants/demo.constant";
import type {
  DemoAction,
  DemoOperationResult,
  DemoState,
  DemoStay,
} from "./demo.types";
import { findTariff, calculateStayPrice } from "./tariff";
import { normalizePlateFragment, isValidPlateFragment } from "./plate";
import { getLocalDateKey } from "./date.utils";
import { selectActiveShift, selectCashSummary, selectStayById } from "./selectors";

function succeed(state: DemoState): DemoOperationResult {
  return { success: true, state: { ...state, notice: undefined } };
}

function reject(state: DemoState, message: string): DemoOperationResult {
  return { success: false, state: { ...state, notice: message }, message };
}

function addMovement(
  state: DemoState,
  movement: DemoState["movements"][number],
): DemoState["movements"] {
  return [...state.movements, movement];
}

function registerEntry(state: DemoState, action: Extract<DemoAction, { type: "register-entry" }>): DemoOperationResult {
  const activeShift = selectActiveShift(state);

  if (!activeShift) {
    return reject(state, DEMO_MESSAGES.noOpenShift);
  }

  if (!isValidPlateFragment(action.plateFragment)) {
    return reject(state, DEMO_MESSAGES.invalidPlate);
  }

  const normalizedPlateFragment = normalizePlateFragment(action.plateFragment);
  const hasActiveDuplicate = state.stays.some(
    (stay) => stay.status === "active" && normalizePlateFragment(stay.plateFragment) === normalizedPlateFragment,
  );

  if (hasActiveDuplicate) {
    return reject(state, "Ya existe una estadía activa con ese identificador.");
  }

  const stay: DemoStay = {
    id: action.id,
    ticketNumber: state.nextTicketNumber,
    plateFragment: normalizedPlateFragment,
    category: action.category,
    enteredAt: action.occurredAt,
    enteredByEmployeeId: activeShift.employeeId,
    shiftId: activeShift.id,
    status: "active",
  };

  return succeed({
    ...state,
    stays: [...state.stays, stay],
    movements: addMovement(state, {
      id: `${action.id}-entry`,
      kind: "entry",
      stayId: stay.id,
      shiftId: activeShift.id,
      employeeId: activeShift.employeeId,
      occurredAt: action.occurredAt,
    }),
    nextTicketNumber: state.nextTicketNumber + 1,
  });
}

function closePayment(
  state: DemoState,
  action: Extract<DemoAction, { type: "confirm-payment-and-exit" }>,
): DemoOperationResult {
  const activeShift = selectActiveShift(state);
  const stay = selectStayById(state, action.stayId);

  if (!activeShift) {
    return reject(state, DEMO_MESSAGES.noOpenShift);
  }

  if (!stay || stay.status !== "active" || state.payments.some((payment) => payment.stayId === stay.id)) {
    return reject(state, DEMO_MESSAGES.missingStay);
  }

  const tariff = findTariff(state.tariffs, stay.category);
  let price = null;

  if (tariff) {
    price = calculateStayPrice(stay.enteredAt, action.occurredAt, tariff);
  }

  if (!price || action.totalCents !== price.totalCents || action.totalCents <= 0) {
    return reject(state, DEMO_MESSAGES.invalidPayment);
  }

  if (action.method === "efectivo") {
    if (!Number.isSafeInteger(action.receivedCents) || (action.receivedCents ?? 0) <= 0) {
      return reject(state, DEMO_MESSAGES.invalidPayment);
    }

    if ((action.receivedCents ?? 0) < action.totalCents) {
      return reject(state, DEMO_MESSAGES.insufficientCash);
    }
  }

  if (action.method !== "efectivo" && (action.receivedCents || action.receivedCents === 0)) {
    return reject(state, DEMO_MESSAGES.invalidPayment);
  }

  let changeCents = 0;

  if (action.method === "efectivo") {
    changeCents = (action.receivedCents ?? 0) - action.totalCents;
  }

  const payment = {
    id: action.id,
    stayId: stay.id,
    shiftId: activeShift.id,
    method: action.method,
    totalCents: action.totalCents,
    receivedCents: action.receivedCents,
    changeCents,
    netCents: action.totalCents,
    paidAt: action.occurredAt,
    employeeId: activeShift.employeeId,
    fractionMinutes: price.fractionMinutes,
    tariffPerFractionCents: price.tariffPerFractionCents,
  };
  const closedStay = { ...stay, status: "closed" as const, exitedAt: action.occurredAt };
  let invoiceRequests = state.invoiceRequests;

  if (action.requestInvoice) {
    invoiceRequests = [
      ...state.invoiceRequests,
      { id: `${action.id}-invoice`, stayId: stay.id, status: "pending", requestedAt: action.occurredAt },
    ];
  }

  const stays = state.stays.map((candidate) => {
    if (candidate.id === stay.id) {
      return closedStay;
    }

    return candidate;
  });

  return succeed({
    ...state,
    stays,
    payments: [...state.payments, payment],
    invoiceRequests,
    movements: addMovement(state, {
      id: `${action.id}-payment`,
      kind: "payment",
      stayId: stay.id,
      shiftId: activeShift.id,
      employeeId: activeShift.employeeId,
      occurredAt: action.occurredAt,
      paymentId: payment.id,
      amountCents: payment.netCents,
    }),
  });
}

function recordCashAdjustment(
  state: DemoState,
  action: Extract<DemoAction, { type: "record-cash-adjustment" }>,
): DemoOperationResult {
  const activeShift = selectActiveShift(state);

  if (!activeShift) {
    return reject(state, DEMO_MESSAGES.noOpenShift);
  }

  if (!Number.isSafeInteger(action.amountCents) || action.amountCents <= 0) {
    return reject(state, DEMO_MESSAGES.invalidCash);
  }

  if (!action.reason.trim()) {
    return reject(state, DEMO_MESSAGES.invalidReason);
  }

  const cashSummary = selectCashSummary(state, activeShift.id);

  if (action.direction === "out" && cashSummary && action.amountCents > cashSummary.expectedCashCents) {
    return reject(state, DEMO_MESSAGES.insufficientDrawer);
  }

  const adjustment = {
    id: action.id,
    shiftId: activeShift.id,
    employeeId: activeShift.employeeId,
    direction: action.direction,
    amountCents: action.amountCents,
    reason: action.reason.trim(),
    occurredAt: action.occurredAt,
  };
  let movementAmountCents = action.amountCents;

  if (action.direction === "out") {
    movementAmountCents = -action.amountCents;
  }

  return succeed({
    ...state,
    cashAdjustments: [...state.cashAdjustments, adjustment],
    movements: addMovement(state, {
      id: `${action.id}-movement`,
      kind: "cash-adjustment",
      shiftId: activeShift.id,
      employeeId: activeShift.employeeId,
      occurredAt: action.occurredAt,
      amountCents: movementAmountCents,
    }),
  });
}

function closeShift(
  state: DemoState,
  action: Extract<DemoAction, { type: "close-shift" }>,
): DemoOperationResult {
  const activeShift = selectActiveShift(state);

  if (!activeShift) {
    return reject(state, DEMO_MESSAGES.noOpenShift);
  }

  const cashSummary = selectCashSummary(state, activeShift.id);

  if (!cashSummary) {
    return reject(state, DEMO_MESSAGES.noOpenShift);
  }

  if (!Number.isSafeInteger(action.countedCents) || action.countedCents < 0) {
    return reject(state, DEMO_MESSAGES.invalidCash);
  }

  const cashExpensesCents = state.expenses
    .filter((expense) => expense.shiftId === activeShift.id && expense.method === "efectivo")
    .reduce((total, expense) => total + expense.amountCents, 0);
  const cashCount = {
    id: action.id,
    shiftId: activeShift.id,
    employeeId: activeShift.employeeId,
    countedCents: action.countedCents,
    expectedCents: cashSummary.expectedCashCents,
    differenceCents: action.countedCents - cashSummary.expectedCashCents,
    createdAt: action.occurredAt,
    openingCashCents: cashSummary.openingCashCents,
    netByMethod: cashSummary.netByMethod,
    adjustmentInCents: cashSummary.adjustmentInCents,
    adjustmentOutCents: cashSummary.adjustmentOutCents,
    cashExpensesCents,
  };
  const closedState: DemoState = {
    ...state,
    cashCounts: [...state.cashCounts, cashCount],
    shifts: state.shifts.map((shift) => {
      if (shift.id === activeShift.id) {
        return { ...shift, status: "closed", closedAt: action.occurredAt, closedCashCountId: cashCount.id };
      }

      return shift;
    }),
  };
  const countedState: DemoState = {
    ...closedState,
    movements: addMovement(closedState, {
      id: `${action.id}-count-movement`,
      kind: "cash-count",
      shiftId: activeShift.id,
      employeeId: activeShift.employeeId,
      occurredAt: action.occurredAt,
      amountCents: cashCount.differenceCents,
    }),
  };

  return succeed({
    ...countedState,
    movements: addMovement(countedState, {
      id: `${action.id}-movement`,
      kind: "shift-close",
      shiftId: activeShift.id,
      employeeId: activeShift.employeeId,
      occurredAt: action.occurredAt,
    }),
  });
}
function recordExpense(state: DemoState, action: Extract<DemoAction, { type: "record-expense" }>): DemoOperationResult {
  const shift = selectActiveShift(state);
  if (!shift) return reject(state, DEMO_MESSAGES.noOpenShift);
  if (!Number.isSafeInteger(action.amountCents) || action.amountCents <= 0 || !action.concept.trim() || !Number.isFinite(Date.parse(action.expenseDate))) {
    return reject(state, "Ingresá un concepto y un importe válido.");
  }
  const expenseDay = getLocalDateKey(new Date(action.expenseDate));
  if (expenseDay < getLocalDateKey(new Date(shift.openedAt)) || expenseDay > getLocalDateKey(new Date(action.occurredAt))
    || Date.parse(action.expenseDate) < Date.parse(shift.openedAt) || Date.parse(action.expenseDate) > Date.parse(action.occurredAt)) {
    return reject(state, "La fecha del gasto debe estar dentro del turno activo y no puede ser futura.");
  }
  if (!state.settings.expenseCategories.includes(action.category)) {
    return reject(state, "Seleccioná una categoría de gastos válida.");
  }
  const summary = selectCashSummary(state, shift.id);
  if (action.method === "efectivo" && summary && action.amountCents > summary.expectedCashCents) {
    return reject(state, DEMO_MESSAGES.insufficientDrawer);
  }
  return succeed({
    ...state,
    expenses: [...state.expenses, {
      id: action.id, shiftId: shift.id, employeeId: shift.employeeId, category: action.category,
      concept: action.concept.trim(), method: action.method, amountCents: action.amountCents, occurredAt: action.expenseDate,
    }],
    movements: addMovement(state, {
      id: `${action.id}-movement`, kind: "expense", shiftId: shift.id,
      employeeId: shift.employeeId, occurredAt: action.expenseDate, amountCents: -action.amountCents,
    }),
  });
}

function createAudit(state: DemoState, action: Extract<DemoAction, { type: "create-audit" }>): DemoOperationResult {
  const shift = selectActiveShift(state);
  if (!shift) {
    return reject(state, "Abrí un turno para emitir una auditoría.");
  }
  const employeeName = state.employees.find((employee) => employee.id === shift.employeeId)?.displayName ?? "Sin operador";
  const vehicles = state.stays.filter((stay) => stay.status === "active").toSorted((first, second) => {
    const timeOrder = Date.parse(first.enteredAt) - Date.parse(second.enteredAt);
    if (timeOrder !== 0) return timeOrder;
    const ticketOrder = first.ticketNumber - second.ticketNumber;
    if (ticketOrder !== 0) return ticketOrder;
    return first.id.localeCompare(second.id);
  }).map((stay) => ({
    stayId: stay.id, ticketNumber: stay.ticketNumber, plateFragment: stay.plateFragment,
    category: stay.category, enteredAt: stay.enteredAt,
    employeeName: state.employees.find((employee) => employee.id === stay.enteredByEmployeeId)?.displayName ?? "No disponible",
    shiftId: stay.shiftId,
  }));
  return succeed({ ...state, audits: [...state.audits, {
    id: action.id, number: state.audits.length + 1, createdAt: action.occurredAt,
    shiftId: shift.id, employeeName, vehicles, capacity: state.settings.capacity,
    parkingName: state.settings.parkingName,
    motorcyclePositions: state.settings.motorcyclePositions,
    autoPositions: state.settings.autoPositions,
    vanPositions: state.settings.vanPositions,
  }] });
}

export function applyDemoAction(state: DemoState, action: DemoAction): DemoOperationResult {
  if (action.type === "register-entry") {
    return registerEntry(state, action);
  }

  if (action.type === "confirm-payment-and-exit") {
    return closePayment(state, action);
  }

  if (action.type === "record-cash-adjustment") {
    return recordCashAdjustment(state, action);
  }

  if (action.type === "close-shift") {
    return closeShift(state, action);
  }
  if (action.type === "open-shift") {
    if (selectActiveShift(state)) return reject(state, "Ya hay un turno abierto.");
    const employee = state.employees.find((item) => item.id === action.employeeId && item.active);
    if (!employee || !state.settings.shiftLabels.includes(action.label) || !Number.isSafeInteger(action.openingCashCents) || action.openingCashCents < 0) {
      return reject(state, "Seleccioná un empleado activo y un fondo inicial válido.");
    }
    return succeed({ ...state, shifts: [...state.shifts, {
      id: action.id, employeeId: employee.id, label: action.label, openedAt: action.occurredAt,
      openingCashCents: action.openingCashCents, status: "open",
    }] });
  }

  if (action.type === "record-expense") return recordExpense(state, action);
  if (action.type === "create-audit") return createAudit(state, action);
  if (action.type === "save-employee") {
    const displayName = action.displayName.trim();
    const username = action.username.trim().toLocaleLowerCase("es-AR");
    const employee = action.employeeId
      ? state.employees.find((candidate) => candidate.id === action.employeeId)
      : undefined;
    const isUsernameValid = /^[a-z0-9._-]{3,32}$/u.test(username);
    const isUsernameReserved = username === "admin";
    const hasDuplicateUsername = state.employees.some((candidate) =>
      candidate.id !== action.employeeId && candidate.username.toLocaleLowerCase("es-AR") === username,
    );
    const isPasswordValid = action.password ? action.password.trim().length >= 6 : Boolean(employee);

    if (displayName.length < 2) return reject(state, "Ingresá un nombre de al menos dos caracteres.");
    if (!isUsernameValid) return reject(state, "El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.");
    if (isUsernameReserved) return reject(state, "Ese usuario está reservado para administración.");
    if (hasDuplicateUsername) return reject(state, "Ya existe una cuenta con ese usuario.");
    if (!isPasswordValid) return reject(state, "La contraseña ficticia debe tener al menos seis caracteres.");
    if (action.employeeId && !employee) {
      return reject(state, "El empleado ya no está disponible.");
    }
    return succeed({ ...state, employees: action.employeeId
      ? state.employees.map((candidate) => candidate.id === action.employeeId
        ? { ...candidate, displayName, username, password: action.password?.trim() ?? candidate.password, active: action.active }
        : candidate)
      : [...state.employees, { id: action.id, displayName, username, password: action.password?.trim() ?? "", active: action.active }] });
  }
  if (action.type === "save-settings") {
    const settings = action.settings;
    if ([settings.motorcyclePositions, settings.autoPositions, settings.vanPositions].some((value) => !Number.isSafeInteger(value) || value < 0 || value > 200)
      || settings.capacity !== settings.motorcyclePositions + settings.autoPositions + settings.vanPositions
      || !settings.parkingName.trim() || settings.expenseCategories.length === 0) {
      return reject(state, "Revisá la distribución, el nombre y las categorías.");
    }
    return succeed({ ...state, settings });
  }
  if (action.type === "save-tariffs") {
    if (action.tariffs.length !== 3 || action.tariffs.some((tariff) => !Number.isSafeInteger(tariff.hourlyCents) || tariff.hourlyCents <= 0 || !Number.isSafeInteger(tariff.fractionMinutes) || tariff.fractionMinutes <= 0)) {
      return reject(state, "Revisá los importes y fracciones de las tarifas.");
    }
    return succeed({ ...state, tariffs: action.tariffs });
  }

  return succeed(state);
}

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  if (action.type === "hydrate" || action.type === "reset") {
    return action.state;
  }

  return applyDemoAction(state, action).state;
}
