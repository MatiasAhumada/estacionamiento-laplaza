"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Wifi01Icon, WifiOff01Icon } from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EntryTicket } from "@/features/estacionamiento/components/entry-ticket";
import { EmployeeAuditAction } from "@/features/estacionamiento/components/employee-audit-action";
import { CashRegister } from "@/features/estacionamiento/components/cash-register";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEMO_CURRENCY, DEMO_LOCALE } from "@/constants/demo.constant";
import { DEMO_STAY_CATEGORIES } from "@/features/estacionamiento/domain/demo.types";
import type {
  DemoEmployee,
  DemoPaymentMethod,
  DemoStayCategory,
  DemoTariff,
} from "@/features/estacionamiento/domain/demo.types";
import {
  calculateStayPrice,
  findTariff,
} from "@/features/estacionamiento/domain/tariff";
import type { DemoStayPrice } from "@/features/estacionamiento/domain/tariff";
import {
  selectActiveShift,
  selectEmployee,
  selectExactActiveStay,
  selectOccupancy,
} from "@/features/estacionamiento/domain/selectors";
import { useDemoState } from "@/features/estacionamiento/demo/demo-provider";
import { entrySchema } from "@/features/estacionamiento/validation/entry.schema";
import { receivedCashSchema } from "@/features/estacionamiento/validation/payment.schema";
import { staySearchSchema } from "@/features/estacionamiento/validation/stay-search.schema";

const CATEGORY_DETAILS: Record<DemoStayCategory, { label: string; shortcut: string }> = {
  auto: { label: "Auto", shortcut: "F1" },
  camioneta: { label: "Camioneta", shortcut: "F2" },
  moto: { label: "Moto", shortcut: "F3" },
};

const PAYMENT_METHODS: { label: string; value: DemoPaymentMethod }[] = [
  { label: "Efectivo", value: "efectivo" },
  { label: "Débito", value: "debito" },
  { label: "Transferencia", value: "transferencia" },
];

type TerminalDialog = "entry" | "payment" | "ticket" | undefined;

function getSelectionVariant(selected: boolean): "brand" | "outline" {
  if (selected) {
    return "brand";
  }

  return "outline";
}
function formatCurrency(amountCents: number): string {
  const parts = new Intl.NumberFormat(DEMO_LOCALE, {
    style: "currency",
    currency: DEMO_CURRENCY,
    maximumFractionDigits: 0,
  }).formatToParts(amountCents / 100);

  return parts
    .map((part) => part.value.replace(/[\u00a0\u202f]/g, " "))
    .join("");
}

function formatClock(date: Date): string {
  const parts = new Intl.DateTimeFormat(DEMO_LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Buenos_Aires",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";

  return `${hour}:${minute}`;
}

function formatTime(date: string): string {
  return formatClock(new Date(date));
}

function formatStayDateTime(date: string): string {
  return new Intl.DateTimeFormat(DEMO_LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(date));
}

function formatLiveClock(timestamp: number): string {
  if (timestamp < 1) {
    return "—";
  }

  return formatClock(new Date(timestamp));
}

function formatElapsed(enteredAt: string, now: number): string {
  const elapsedMinutes = Math.max(0, Math.floor((now - Date.parse(enteredAt)) / 60_000));
  const hours = Math.floor(elapsedMinutes / 60);
  const minutes = elapsedMinutes % 60;

  if (hours < 1) {
    return `${minutes} min`;
  }

  return `${hours} h ${String(minutes).padStart(2, "0")} min`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return target.isContentEditable || target.matches("input, textarea, select, [contenteditable='true']");
}

export function EmployeeTerminal() {
  const { state, registerStayEntry, confirmStayPayment } = useDemoState();
  const terminalActionsRef = useRef<HTMLElement>(null);
  const entrySubmittingRef = useRef(false);
  const paymentSubmittingRef = useRef(false);
  const [dialog, setDialog] = useState<TerminalDialog>();
  const [ticketStayId, setTicketStayId] = useState("");
  const [entryCategory, setEntryCategory] = useState<DemoStayCategory>("auto");
  const [plateFragment, setPlateFragment] = useState("");
  const [entryError, setEntryError] = useState("");
  const [isEntrySubmitting, setIsEntrySubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<DemoPaymentMethod>("efectivo");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [requestInvoice, setRequestInvoice] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [isPaymentSubmitting, setIsPaymentSubmitting] = useState(false);
  const [now, setNow] = useState(0);
  const [isConnected, setIsConnected] = useState(true);

  const activeShift = selectActiveShift(state);
  let employee: DemoEmployee | undefined;

  if (activeShift) {
    employee = selectEmployee(state, activeShift.employeeId);
  }

  const occupancy = selectOccupancy(state);
  const parsedSearchQuery = staySearchSchema.safeParse(searchQuery);
  const parsedReceivedCash = receivedCashSchema.safeParse(receivedAmount);
  const ticketStay = state.stays.find((stay) => stay.id === ticketStayId);
  const selectedStay = parsedSearchQuery.success
    ? selectExactActiveStay(state, parsedSearchQuery.data)
    : undefined;
  let selectedTariff: DemoTariff | undefined;
  let selectedPrice: DemoStayPrice | null | undefined;

  if (selectedStay) {
    selectedTariff = findTariff(state.tariffs, selectedStay.category);
  }

  if (selectedStay && selectedTariff) {
    selectedPrice = calculateStayPrice(selectedStay.enteredAt, new Date(now).toISOString(), selectedTariff);
  }

  const receivedCashIsSufficient = parsedReceivedCash.success && Boolean(selectedPrice) && parsedReceivedCash.data >= (selectedPrice?.totalCents ?? 0);

  const isShiftOpen = Boolean(activeShift);

  const openEntry = useCallback((category: DemoStayCategory): void => {
    if (!isShiftOpen) {
      return;
    }

    setEntryCategory(category);
    setDialog("entry");
  }, [isShiftOpen]);

  const openPayment = useCallback((): void => {
    if (!isShiftOpen) {
      return;
    }

    setDialog("payment");
  }, [isShiftOpen]);

  useEffect(() => {
    const initialTime = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => {
      window.clearTimeout(initialTime);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent): void {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) {
        return;
      }

      if (isEditableTarget(event.target) || document.querySelector("[role='dialog']")) {
        return;
      }

      const categoriesByShortcut: Record<string, DemoStayCategory> = {
        F1: "auto",
        F2: "camioneta",
        F3: "moto",
      };
      const category = categoriesByShortcut[event.key];

      if (category) {
        event.preventDefault();
        openEntry(category);
      }

      if (event.key === "F4") {
        event.preventDefault();
        openPayment();
      }
    }

    window.addEventListener("keydown", handleShortcut);

    return () => window.removeEventListener("keydown", handleShortcut);
  }, [isShiftOpen, openEntry, openPayment]);

  function resetDialog(): void {
    setDialog(undefined);
    setPlateFragment("");
    setEntryError("");
    setIsEntrySubmitting(false);
    entrySubmittingRef.current = false;
    setSearchQuery("");
    setPaymentMethod("efectivo");
    setReceivedAmount("");
    setRequestInvoice(false);
    setPaymentError("");
    setIsPaymentSubmitting(false);
    paymentSubmittingRef.current = false;
  }

  function updateInvoiceRequest(checked: boolean | "indeterminate"): void {
    setRequestInvoice(checked !== "indeterminate" && checked);
  }

  function openTicket(stayId: string): void {
    setTicketStayId(stayId);
    setDialog("ticket");
  }

  function registerEntry(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (entrySubmittingRef.current) {
      return;
    }

    const parsedEntry = entrySchema.safeParse({ category: entryCategory, plateFragment });

    if (!parsedEntry.success) {
      setEntryError("Ingresá solo letras y números para identificar la patente.");
      return;
    }

    if (!selectActiveShift(state)) {
      setEntryError("No hay un turno abierto para registrar el ingreso.");
      return;
    }

    entrySubmittingRef.current = true;
    setIsEntrySubmitting(true);
    const operationResult = registerStayEntry(parsedEntry.data.category, parsedEntry.data.plateFragment);

    if (!operationResult.success) {
      setEntryError(operationResult.message);
      entrySubmittingRef.current = false;
      setIsEntrySubmitting(false);
      return;
    }

    const registeredStay = operationResult.state.stays.find((stay) =>
      !state.stays.some((existingStay) => existingStay.id === stay.id),
    );
    resetDialog();

    if (registeredStay) {
      openTicket(registeredStay.id);
    }
  }

  function confirmPayment(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (paymentSubmittingRef.current || !selectedStay || !selectedPrice) {
      return;
    }

    let receivedCents: number | undefined;

    if (paymentMethod === "efectivo") {
      if (!parsedReceivedCash.success) {
        setPaymentError(parsedReceivedCash.error.issues[0]?.message ?? "Ingresá el efectivo recibido.");
        return;
      }

      if (parsedReceivedCash.data < selectedPrice.totalCents) {
        setPaymentError("El efectivo recibido no alcanza para cubrir el total.");
        return;
      }

      receivedCents = parsedReceivedCash.data;
    }

    paymentSubmittingRef.current = true;
    setIsPaymentSubmitting(true);
    setPaymentError("");
    const operationResult = confirmStayPayment({
      stayId: selectedStay.id,
      method: paymentMethod,
      totalCents: selectedPrice.totalCents,
      receivedCents,
      requestInvoice,
    });

    if (!operationResult.success) {
      setPaymentError(operationResult.message);
      paymentSubmittingRef.current = false;
      setIsPaymentSubmitting(false);
      return;
    }

    resetDialog();
  }

  useEffect(() => {
    function updateConnectionStatus(): void {
      setIsConnected(navigator.onLine);
    }

    updateConnectionStatus();
    window.addEventListener("online", updateConnectionStatus);
    window.addEventListener("offline", updateConnectionStatus);

    return () => {
      window.removeEventListener("online", updateConnectionStatus);
      window.removeEventListener("offline", updateConnectionStatus);
    };
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
      <header className="grid gap-4 rounded-3xl bg-gradient-to-br from-primary via-primary to-secondary p-5 text-primary-foreground shadow-sm sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.14em] text-sky-100 uppercase">Estacionamiento La Plaza · Terminal</p>
          <h1 className="font-display mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {employee && `Buen día, ${employee.displayName.split(" ")[0]}.`}
            {!employee && "Turno sin actividad."}
          </h1>
          <p className="mt-1 text-sm text-sky-100">Ingreso, cobro y egreso en un solo lugar.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-start lg:justify-end">
          <div className="flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3" aria-label={isConnected ? "Con conexión según el navegador" : "Sin conexión según el navegador"}>
            <HugeiconsIcon aria-hidden="true" icon={isConnected ? Wifi01Icon : WifiOff01Icon} size={19} strokeWidth={2} />
            <span className="text-sm font-semibold">{isConnected ? "Con conexión" : "Sin conexión"}</span>
          </div>
          <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/10 px-3">
            <span className="grid gap-0.5">
              <span className="text-sm font-semibold">{activeShift ? `${activeShift.label ?? "Turno"} abierto` : "Turno cerrado"}</span>
              <span className="text-xs text-sky-100">{activeShift ? `Desde ${formatTime(activeShift.openedAt)}` : "Ingresá para abrir tu turno"}</span>
            </span>
            <span className="font-mono text-sm tabular-nums text-sky-100">{formatLiveClock(now)}</span>
          </div>
          <div className="col-span-2 flex min-h-11 items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3 sm:min-w-44">
            <span className="text-sm text-sky-100">Vehículos en playa</span>
            <strong className="font-display text-xl tabular-nums">{occupancy.active}</strong>
          </div>
        </div>
      </header>

      {state.notice ? <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{state.notice}</p> : null}

      <section aria-labelledby="actions-title" className="grid gap-3" ref={terminalActionsRef} tabIndex={-1}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold tracking-[0.16em] text-secondary uppercase">Acciones rápidas</p>
            <h2 className="font-display mt-1 text-xl font-bold tracking-tight text-primary sm:text-2xl" id="actions-title">¿Qué necesitás hacer?</h2>
          </div>
          <p className="hidden text-xs text-muted-foreground lg:block">Atajos de teclado F1–F4</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          {DEMO_STAY_CATEGORIES.map((category) => {
            const details = CATEGORY_DETAILS[category];

            return (
              <Card className="min-w-0 gap-3 rounded-2xl border-border/80 bg-gradient-to-br from-white to-accent/35 py-4 shadow-sm sm:py-5" key={category}>
                <CardHeader className="grid-cols-[auto_1fr] items-center gap-3 px-4">
                  <span className="font-display grid size-10 place-items-center rounded-xl bg-muted text-xs font-bold text-primary">{details.shortcut}</span>
                  <div className="min-w-0 grid gap-1">
                    <CardTitle className="truncate text-sm">{details.label}</CardTitle>
                    <CardDescription className="text-xs">Nuevo vehículo</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="px-4">
                  <Button className="min-h-11 w-full rounded-xl px-2 text-xs" disabled={!isShiftOpen} onClick={() => openEntry(category)} variant="outline">Ingresar</Button>
                </CardContent>
              </Card>
            );
          })}
          <Card className="min-w-0 gap-3 rounded-2xl border-primary/15 bg-gradient-to-br from-primary to-secondary py-4 text-primary-foreground shadow-sm sm:py-5">
            <CardHeader className="grid-cols-[auto_1fr] items-center gap-3 px-4">
              <span className="font-display grid size-10 place-items-center rounded-xl bg-action text-xs font-bold text-action-foreground">F4</span>
              <div className="min-w-0 grid gap-1"><CardTitle className="text-sm text-primary-foreground">Cobrar</CardTitle><CardDescription className="text-xs text-sky-100">Salida del vehículo</CardDescription></div>
            </CardHeader>
            <CardContent className="px-4"><Button className="min-h-11 w-full rounded-xl px-2 text-xs" disabled={!isShiftOpen} onClick={openPayment} variant="action">Cobrar y dar salida</Button></CardContent>
          </Card>
          <Card className="min-w-0 gap-3 rounded-2xl border-border/80 bg-white py-4 shadow-sm sm:py-5">
            <CardHeader className="grid-cols-[auto_1fr] items-center gap-3 px-4">
              <span aria-hidden="true" className="font-display grid size-10 place-items-center rounded-xl bg-warning/30 text-xs font-bold text-primary">80</span>
              <div className="min-w-0 grid gap-1"><CardTitle className="truncate text-sm">Auditoría</CardTitle><CardDescription className="text-xs">Imprimir activos</CardDescription></div>
            </CardHeader>
            <CardContent className="px-4"><EmployeeAuditAction /></CardContent>
          </Card>
          <Card className="min-w-0 gap-3 rounded-2xl border-border/80 bg-gradient-to-br from-white to-warning/25 py-4 shadow-sm sm:py-5">
            <CardHeader className="grid-cols-[auto_1fr] items-center gap-3 px-4">
              <span aria-hidden="true" className="font-display grid size-10 place-items-center rounded-xl bg-warning/40 text-xs font-bold text-primary">$</span>
              <div className="min-w-0 grid gap-1"><CardTitle className="truncate text-sm">Cierre de caja</CardTitle><CardDescription className="text-xs">Arqueo a ciegas</CardDescription></div>
            </CardHeader>
            <CardContent className="px-4"><CashRegister compact /></CardContent>
          </Card>
        </div>
      </section>
      <p className="mt-auto border-t border-border pt-3 text-xs leading-5 text-muted-foreground">La conexión indica el estado reportado por el navegador. Esta demostración no controla cocheras ni dispositivos físicos.</p>
      <Dialog onOpenChange={(open) => { if (!open) { resetDialog(); } }} open={Boolean(dialog)}>
        <DialogContent className="max-h-[min(90dvh,48rem)] overflow-y-auto rounded-3xl p-5 sm:p-6" onCloseAutoFocus={(event) => {
          event.preventDefault();
          terminalActionsRef.current?.focus();
        }}>
          {dialog === "entry" && (
            <form className="grid gap-5" onSubmit={registerEntry}>
              <DialogHeader>
                <DialogTitle className="font-display text-xl font-bold text-primary">Nuevo ingreso · {CATEGORY_DETAILS[entryCategory].label}</DialogTitle>
                <DialogDescription>Ingresá un fragmento de patente para crear la estadía del turno.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="plate-fragment">Números o letras de patente</Label>
                <Input
                  autoComplete="off"
                  autoFocus
                  aria-describedby="plate-fragment-help"
                  aria-invalid={Boolean(entryError)}
                  className="min-h-12 rounded-xl font-mono text-lg uppercase"
                  id="plate-fragment"
                  maxLength={20}
                  onChange={(event) => {
                    setPlateFragment(event.currentTarget.value.toUpperCase());
                    setEntryError("");
                  }}
                  placeholder="Ej.: 782Z"
                  value={plateFragment}
                />
                <p className="text-xs leading-5 text-muted-foreground" id="plate-fragment-help">Podés ingresar una parte de la patente. No hace falta escribirla completa.</p>
                {entryError && <p className="text-sm text-destructive" role="alert">{entryError}</p>}
              </div>
              <DialogFooter>
                <Button className="min-h-11 rounded-xl" disabled={isEntrySubmitting} type="submit" variant="action">Registrar ingreso</Button>
              </DialogFooter>
            </form>
          )}
          {dialog === "payment" && (
            <form className="grid gap-5" onSubmit={confirmPayment}>
              <DialogHeader>
                <DialogTitle className="font-display text-xl font-bold text-primary">Buscar estadía para cobrar</DialogTitle>
                <DialogDescription>Ingresá el identificador alfanumérico completo para ver el importe. El cobro requiere confirmación.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="stay-search">Identificador exacto</Label>
                <Input
                  aria-describedby="stay-search-help"
                  aria-invalid={!parsedSearchQuery.success}
                  autoComplete="off"
                  autoFocus
                  className="min-h-12 rounded-xl font-mono text-lg uppercase"
                  id="stay-search"
                  onChange={(event) => {
                    setSearchQuery(event.currentTarget.value.toUpperCase());
                    setPaymentError("");
                  }}
                  placeholder="Ej.: 782Z"
                  value={searchQuery}
                />
                <p className="text-xs leading-5 text-muted-foreground" id="stay-search-help">
                  Escribí letras o números tal como se registraron. No se aceptan coincidencias parciales.
                </p>
                {!parsedSearchQuery.success && (
                  <p className="text-sm text-destructive" role="alert">Usá solo letras y números para buscar.</p>
                )}
              </div>
              {parsedSearchQuery.success && searchQuery.trim() && !selectedStay ? (
                <p aria-live="polite" className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">No hay una estadía activa con ese identificador exacto.</p>
              ) : null}
              {selectedStay && selectedPrice && (
                <div aria-live="polite" className="grid gap-4 rounded-2xl bg-muted p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-primary">Ticket #{selectedStay.ticketNumber} · {CATEGORY_DETAILS[selectedStay.category].label}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Ingreso {formatStayDateTime(selectedStay.enteredAt)} · {formatElapsed(selectedStay.enteredAt, now)}</p>
                      <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">ID {selectedStay.id}</p>
                    </div>
                    <p className="shrink-0 font-display text-2xl font-extrabold tabular-nums text-primary">{formatCurrency(selectedPrice.totalCents)}</p>
                  </div>
                  <div className="grid gap-1 border-t border-border pt-3 text-xs text-muted-foreground">
                    <p>Tarifa ilustrativa: {formatCurrency(selectedPrice.tariffPerFractionCents)} cada {selectedPrice.fractionMinutes} min</p>
                    <p>{selectedPrice.blocks} {selectedPrice.blocks === 1 ? "bloque" : "bloques"} · {selectedPrice.billableMinutes} min facturables</p>
                  </div>
                  <div className="grid gap-2">
                    <Label>Medio de pago</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {PAYMENT_METHODS.map(({ label, value }) => (
                        <Button
                          aria-pressed={paymentMethod === value}
                          className="min-h-11 rounded-xl px-2 text-xs sm:text-sm"
                          key={value}
                          onClick={() => setPaymentMethod(value)}
                          type="button"
                          variant={getSelectionVariant(paymentMethod === value)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  </div>
                  {paymentMethod === "efectivo" && (
                    <div className="grid gap-2">
                      <Label htmlFor="received-amount">Efectivo recibido</Label>
                      <Input
                        aria-describedby="received-amount-help"
                        aria-invalid={Boolean(paymentError) || (Boolean(receivedAmount) && !parsedReceivedCash.success) || (Boolean(receivedAmount) && parsedReceivedCash.success && !receivedCashIsSufficient)}
                        className="min-h-11 rounded-xl"
                        id="received-amount"
                        inputMode="decimal"
                        onChange={(event) => {
                          setReceivedAmount(event.currentTarget.value);
                          setPaymentError("");
                        }}
                        placeholder="0"
                        required
                        type="text"
                        value={receivedAmount}
                      />
                      <p className="text-xs text-muted-foreground" id="received-amount-help">
                        Vuelto: {formatCurrency(parsedReceivedCash.success ? Math.max(0, parsedReceivedCash.data - selectedPrice.totalCents) : 0)}
                      </p>
                      {Boolean(receivedAmount) && !parsedReceivedCash.success && (
                        <p className="text-sm text-destructive" role="alert">{parsedReceivedCash.error.issues[0]?.message}</p>
                      )}
                      {Boolean(receivedAmount) && parsedReceivedCash.success && !receivedCashIsSufficient && (
                        <p className="text-sm text-destructive" role="alert">El efectivo recibido no alcanza para cubrir el total.</p>
                      )}
                    </div>
                  )}
                  <div className="flex min-h-14 items-start gap-3 rounded-xl border border-border bg-background p-3">
                    <Checkbox
                      checked={requestInvoice}
                      disabled={isPaymentSubmitting}
                      id="request-invoice"
                      onCheckedChange={updateInvoiceRequest}
                    />
                    <div className="grid gap-1">
                      <Label className="cursor-pointer text-sm font-semibold leading-5" htmlFor="request-invoice">
                        Requiere factura
                      </Label>
                      <p className="text-xs leading-5 text-muted-foreground">
                        Registra una solicitud visual pendiente. Es una simulación; no emite factura ni comprobante fiscal.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {paymentError && <p className="text-sm text-destructive" role="alert">{paymentError}</p>}
              <DialogFooter>
                <Button className="min-h-11 rounded-xl" disabled={!selectedStay || !selectedPrice || isPaymentSubmitting || (paymentMethod === "efectivo" && !receivedCashIsSufficient)} type="submit" variant="action">
                  {isPaymentSubmitting ? "Confirmando…" : "Confirmar cobro y egreso"}
                </Button>
                <Button className="min-h-11 rounded-xl" disabled={isPaymentSubmitting} onClick={resetDialog} type="button" variant="outline">Cancelar</Button>
              </DialogFooter>
            </form>
          )}
          {dialog === "ticket" && ticketStay && (
            <div className="grid gap-5">
              <DialogHeader>
                <DialogTitle className="font-display text-xl font-bold text-primary">
                  Ingreso registrado
                </DialogTitle>
                <DialogDescription>
                  Revisá los datos del comprobante operativo antes de imprimirlo.
                </DialogDescription>
              </DialogHeader>
              <EntryTicket onPrint={() => window.print()} stay={ticketStay} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
