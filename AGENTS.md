<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Estacionamiento La Plaza

**Revisión vigente:** leer [terminal de empleado y tickets térmicos](docs/estacionamiento/terminal-empleado-revision.md) junto con [maqueta frontend](docs/estacionamiento/cambios-frontend-2026-11-30.md). El login usa usuario y contraseña ficticios y abre el turno del empleado. La maqueta conserva datos solo en memoria durante la navegación.

Playa tradicional atendida por empleados. La demo frontend demostrará **ingreso → estadía → cobro → egreso**, caja/arqueo y administración con una fuente única de datos simulados. No existen barreras, cámaras, sensores, OCR ni asignación automática de cocheras en el alcance.

Roles: **empleado** (F1 Auto, F2 Camioneta, F3 Moto, F4 salida con cobro, auditoría rápida y cierre a ciegas) y **administrador** (ocupación textual en Inicio, métricas por empleado, movimientos, cuentas de personal, tarifas, cajas cerradas y reportes). El acceso por rol se simula en frontend. El arqueo imprimible se presenta al empleado después del cierre.

Reglas críticas: patente **parcial alfanumérica** normalizada a mayúsculas, sin máscara argentina y única entre estadías activas. Cada estadía tiene un ID independiente. El importe aparece ante una coincidencia exacta. Efectivo es predeterminado; se registra recibido, vuelto y neto. Débito y transferencia son confirmaciones simuladas. Ticket de ingreso es operativo. La solicitud opcional de factura al egreso no emite comprobante fiscal ni CAE.

La referencia visual está en `recursos/`, pero los HTML de Stitch no son código fuente ni autoridad funcional. Paleta del producto: `#023047`, `#219EBC`, `#8ECAE6`, `#FFB703`, `#FB8500`, blanco, `#F4F7F9` y `#253341`, mediante tokens semánticos y shadcn/ui. La terminal prioriza escritorio y acciones rápidas visibles en una sola pantalla; administración es mobile first.

**Alcance actual:** documentación y tickets. La implementación posterior será solo frontend y datos simulados. No crear APIs, backend de negocio, persistencia Prisma/PostgreSQL, migraciones, ARCA, sincronización offline real ni servicios externos. Migraciones futuras solo mediante `pnpm prisma migrate dev --name nombre_migracion` contra desarrollo, nunca editadas manualmente.

Antes de implementar, leer el ticket completo en Jira, [docs/estacionamiento/README.md](docs/estacionamiento/README.md), [cambios frontend 2026-11-12](docs/estacionamiento/cambios-frontend-2026-11-12.md) y [convenciones-tecnicas-base.md](docs/estacionamiento/convenciones-tecnicas-base.md); buscar → reutilizar → extender → crear. Mantener TypeScript estricto, separación de UI y dominio, shadcn/CVA, accesibilidad, estados UI, Axios para HTTP futuro y Zod. **Cierre de tickets:** cuando un ticket de La Plaza esté implementado y validado según sus criterios de aceptación, moverlo al estado Jira `Finalizado` después de commitear y pushear los cambios correspondientes. Mantener `Estacionamiento` mientras el trabajo siga en curso y no revertir estados de tickets históricos finalizados.
