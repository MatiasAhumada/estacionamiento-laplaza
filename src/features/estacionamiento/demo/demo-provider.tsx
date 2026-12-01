"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
} from "react";

import { DEMO_SEED_STATE } from "@/constants/demo-fixture.constant";
import type {
  DemoContextValue,
  DemoOperationAction,
  DemoOperationInput,
  DemoOperationResult,
  DemoPaymentConfirmationInput,
  DemoStayCategory,
} from "../domain/demo.types";
import { applyDemoAction, demoReducer } from "../domain/demo.operations";

const DemoContext = createContext<DemoContextValue | undefined>(undefined);

export function DemoProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [state, dispatch] = useReducer(demoReducer, DEMO_SEED_STATE);

  const resetDemo = useCallback((): void => {
    dispatch({ type: "reset", state: { ...DEMO_SEED_STATE } });
  }, []);

  const runDemoOperation = useCallback(
    (input: DemoOperationInput): DemoOperationResult => {
      const action = createDemoAction(input);
      const operationResult = applyDemoAction(state, action);

      if (!operationResult.success) {
        return operationResult;
      }

      dispatch(action);
      return operationResult;
    },
    [state],
  );

  const registerStayEntry = useCallback(
    (
      category: DemoStayCategory,
      plateFragment: string,
    ): DemoOperationResult => {
      const action = createDemoAction({
        type: "register-entry",
        category,
        plateFragment,
      });
      const operationResult = applyDemoAction(state, action);

      if (!operationResult.success) {
        return operationResult;
      }

      dispatch(action);
      return operationResult;
    },
    [state],
  );

  const confirmStayPayment = useCallback(
    (payment: DemoPaymentConfirmationInput): DemoOperationResult => {
      const action = createDemoAction({
        ...payment,
        type: "confirm-payment-and-exit",
      });
      const operationResult = applyDemoAction(state, action);

      if (!operationResult.success) {
        dispatch(action);
        return operationResult;
      }

      dispatch(action);
      return operationResult;
    },
    [state],
  );

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      isHydrated: true,
      storageStatus: "empty",
      runDemoOperation,
      registerStayEntry,
      confirmStayPayment,
      resetDemo,
    }),
    [state, runDemoOperation, registerStayEntry, confirmStayPayment, resetDemo],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoState(): DemoContextValue {
  const context = useContext(DemoContext);

  if (!context) {
    throw new Error("useDemoState debe utilizarse dentro de DemoProvider.");
  }

  return context;
}

export function createDemoAction(
  action: DemoOperationInput,
): DemoOperationAction {
  const generatedDetails = {
    id: globalThis.crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
  };

  if (action.type === "register-entry") {
    return { ...action, ...generatedDetails };
  }

  if (action.type === "confirm-payment-and-exit") {
    return { ...action, ...generatedDetails };
  }

  if (action.type === "record-cash-adjustment") {
    return { ...action, ...generatedDetails };
  }

  return { ...action, ...generatedDetails };
}
