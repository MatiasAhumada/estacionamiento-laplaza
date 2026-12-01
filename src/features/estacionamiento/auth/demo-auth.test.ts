import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_SEED_STATE } from "@/constants/demo-fixture.constant";
import {
  DEMO_ADMIN_PASSWORD,
} from "@/constants/demo.constant";
import { parseDemoSession, resolveDemoSessionUser } from "./demo-auth";

describe("acceso a la demo por rol", () => {
  it("valida el usuario administrador y su destino", () => {
    assert.deepEqual(
      resolveDemoSessionUser(
        { username: "admin", password: DEMO_ADMIN_PASSWORD },
        DEMO_SEED_STATE.employees,
      ),
      { role: "admin", name: "Administración" },
    );
  });

  it("valida empleados activos por usuario y contraseña y conserva su identidad", () => {
    assert.deepEqual(
      resolveDemoSessionUser(
        { username: " ANA ", password: "ana12345" },
        DEMO_SEED_STATE.employees,
      ),
      { role: "empleado", name: "Ana Gómez", employeeId: "employee-ana" },
    );
  });

  it("rechaza contraseñas incorrectas, usuarios ausentes y empleados inactivos", () => {
    assert.equal(
      resolveDemoSessionUser(
        { username: "admin", password: "incorrecta" },
        DEMO_SEED_STATE.employees,
      ),
      undefined,
    );
    assert.equal(
      resolveDemoSessionUser(
        { username: "cuenta-inexistente", password: "ana12345" },
        DEMO_SEED_STATE.employees,
      ),
      undefined,
    );
    assert.equal(
      resolveDemoSessionUser(
        { username: "inactiva", password: "clave123" },
        [
          {
            id: "employee-disabled",
            displayName: "Empleada inactiva",
            username: "inactiva",
            password: "clave123",
            active: false,
          },
        ],
      ),
      undefined,
    );
    assert.equal(
      resolveDemoSessionUser(
        { username: "ana", password: "incorrecta" },
        DEMO_SEED_STATE.employees,
      ),
      undefined,
    );
  });

  it("valida sesiones restauradas y descarta datos mal formados", () => {
    assert.deepEqual(
      parseDemoSession('{"role":"admin","name":"Administración"}'),
      {
        role: "admin",
        name: "Administración",
      },
    );
    assert.equal(
      parseDemoSession('{"role":"empleado","name":"Empleado"}'),
      undefined,
    );
    assert.equal(parseDemoSession("no es json"), undefined);
  });
});
