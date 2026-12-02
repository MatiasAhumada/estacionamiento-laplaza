import { z } from "zod";

import { DEMO_ADMIN_PASSWORD, DEMO_ADMIN_USERNAME } from "@/constants/demo.constant";
import type { DemoEmployee } from "../domain/demo.types";
import type {
  DemoLoginCredentials,
  DemoSessionUser,
} from "./demo-session.types";

const demoCredentialsSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export function resolveDemoSessionUser(
  credentials: DemoLoginCredentials,
  employees: DemoEmployee[],
): DemoSessionUser | undefined {
  const parsedCredentials = demoCredentialsSchema.safeParse(credentials);

  if (!parsedCredentials.success) {
    return undefined;
  }

  const username = parsedCredentials.data.username;
  const password = parsedCredentials.data.password;

  if (
    username.toLocaleLowerCase("es-AR") === DEMO_ADMIN_USERNAME &&
    password === DEMO_ADMIN_PASSWORD
  ) {
    return { role: "admin", name: "Administración" };
  }

  const normalizedUsername = normalizeUsername(username);
  const employee = employees.find((candidate) => {
    if (!candidate.active) {
      return false;
    }

    return normalizeUsername(candidate.username) === normalizedUsername && candidate.password === password;
  });

  if (!employee) {
    return undefined;
  }

  return {
    role: "empleado",
    name: employee.displayName,
    employeeId: employee.id,
  };
}

function normalizeUsername(username: string): string {
  return username.trim().toLocaleLowerCase("es-AR");
}
