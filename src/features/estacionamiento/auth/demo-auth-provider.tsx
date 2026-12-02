"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
} from "react";

import { DEMO_DEFAULT_OPENING_CASH_CENTS } from "@/constants/demo.constant";
import { resolveDemoSessionUser } from "./demo-auth";
import type { DemoEmployee } from "../domain/demo.types";
import { selectActiveShift } from "../domain/selectors";
import { useDemoState } from "../demo/demo-provider";
import type {
  DemoLoginCredentials,
  DemoSessionUser,
} from "./demo-session.types";

type DemoAuthenticationResult =
  | { status: "authenticated"; user: DemoSessionUser }
  | { status: "account-locked" }
  | { status: "shift-active" }
  | { status: "invalid-credentials" };

interface DemoAuthState {
  sessionUser: DemoSessionUser | undefined;
  blockedEmployeeIds: string[];
}

type DemoAuthAction =
  | { type: "authenticate"; sessionUser: DemoSessionUser }
  | { type: "logout" }
  | { type: "finish-shift"; employeeId: string }
  | { type: "reset" };

interface DemoAuthContextValue {
  isSessionReady: true;
  sessionUser: DemoSessionUser | undefined;
  authenticate: (
    credentials: DemoLoginCredentials,
    employees: DemoEmployee[],
  ) => DemoAuthenticationResult;
  logout: () => void;
  finishShiftAndLogout: (employeeId: string) => void;
  resetDemoSession: () => void;
}

const DemoAuthContext = createContext<DemoAuthContextValue | undefined>(
  undefined,
);

function demoAuthReducer(
  state: DemoAuthState,
  action: DemoAuthAction,
): DemoAuthState {
  if (action.type === "authenticate") {
    return { ...state, sessionUser: action.sessionUser };
  }

  if (action.type === "finish-shift") {
    const blockedEmployeeIds = state.blockedEmployeeIds.includes(
      action.employeeId,
    )
      ? state.blockedEmployeeIds
      : [...state.blockedEmployeeIds, action.employeeId];

    return { ...state, blockedEmployeeIds, sessionUser: undefined };
  }

  if (action.type === "reset") {
    return { sessionUser: undefined, blockedEmployeeIds: [] };
  }

  return { ...state, sessionUser: undefined };
}

export function DemoAuthProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { state: demoState, runDemoOperation } = useDemoState();
  const [authState, dispatch] = useReducer(demoAuthReducer, {
    sessionUser: undefined,
    blockedEmployeeIds: [],
  });

  const authenticate = useCallback(
    (
      credentials: DemoLoginCredentials,
      employees: DemoEmployee[],
    ): DemoAuthenticationResult => {
      const resolvedUser = resolveDemoSessionUser(credentials, employees);

      if (!resolvedUser) {
        return { status: "invalid-credentials" };
      }

      if (resolvedUser.role === "empleado") {
        if (!resolvedUser.employeeId) {
          return { status: "invalid-credentials" };
        }

        if (authState.blockedEmployeeIds.includes(resolvedUser.employeeId)) {
          return { status: "account-locked" };
        }

        const activeShift = selectActiveShift(demoState);

        if (activeShift && activeShift.employeeId !== resolvedUser.employeeId) {
          return { status: "shift-active" };
        }

        if (!activeShift) {
          const shiftLabel = demoState.settings.shiftLabels[0];

          if (!shiftLabel) {
            return { status: "invalid-credentials" };
          }

          const shiftResult = runDemoOperation({
            type: "open-shift",
            employeeId: resolvedUser.employeeId,
            label: shiftLabel,
            openingCashCents: DEMO_DEFAULT_OPENING_CASH_CENTS,
          });

          if (!shiftResult.success) {
            return { status: "shift-active" };
          }
        }
      }

      dispatch({ type: "authenticate", sessionUser: resolvedUser });
      return { status: "authenticated", user: resolvedUser };
    },
    [authState.blockedEmployeeIds, demoState, runDemoOperation],
  );

  const logout = useCallback(() => {
    dispatch({ type: "logout" });
  }, []);

  const finishShiftAndLogout = useCallback((employeeId: string) => {
    dispatch({ type: "finish-shift", employeeId });
  }, []);

  const resetDemoSession = useCallback(() => {
    dispatch({ type: "reset" });
  }, []);

  const contextValue = useMemo<DemoAuthContextValue>(
    () => ({
      ...authState,
      isSessionReady: true,
      authenticate,
      logout,
      finishShiftAndLogout,
      resetDemoSession,
    }),
    [authState, authenticate, finishShiftAndLogout, logout, resetDemoSession],
  );

  return (
    <DemoAuthContext.Provider value={contextValue}>
      {children}
    </DemoAuthContext.Provider>
  );
}

export function useDemoAuth(): DemoAuthContextValue {
  const context = useContext(DemoAuthContext);

  if (!context) {
    throw new Error("useDemoAuth debe utilizarse dentro de DemoAuthProvider.");
  }

  return context;
}
