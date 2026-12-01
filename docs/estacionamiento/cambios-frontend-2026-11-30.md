# Maqueta de acceso, terminal y administración

> La [revisión posterior de la terminal](terminal-empleado-revision.md) actualiza sus acciones rápidas, auditoría, unicidad de estadías activas, ciclo de turno e impresión. Sus reglas prevalecen sobre las de esta etapa cuando difieren.

Decisiones del 30/11/2026 para implementar en chats posteriores. Esta revisión acota la terminal y amplía la administración sobre las pantallas ya implementadas.

## Alcance común

Maqueta interactiva con datos ficticios y un único estado en memoria, compartido entre los roles mientras se navega. Cerrar sesión conserva las operaciones en memoria. Recargar reinicia la demo y vuelve al login. La maqueta funciona sin backend, APIs, base de datos, cookies, `localStorage` ni `sessionStorage`. Las credenciales son ficticias y el acceso por rol se simula en el frontend.

| Trabajo | Especificación y criterio de aceptación | Jira |
| --- | --- | --- |
| Login | Un formulario con **Usuario** y **Contraseña**. Admitir nombres de usuario sin formato de correo, independientes del nombre visible. Validar cuentas ficticias y redirigir según el rol. Una cuenta creada desde Personal debe servir para entrar en la misma ejecución. El login actual ya usa `username`; adaptar sus etiquetas y reemplazar la contraseña compartida de empleados por credenciales individuales. | [COD-1652](https://codev-crew.atlassian.net/browse/COD-1652) |
| Terminal | Solo tres operaciones: **ingresar vehículos, dar salida con el cobro existente y cerrar caja a ciegas**. Mantener F1–F3 para categorías de ingreso y F4 para salida, con patente parcial y selección de estadía si hay coincidencias. Retirar de este rol la emisión de auditoría, la apertura manual y los ajustes. El turno se toma del estado simulado. Tras cerrar, mostrar el estado cerrado y bloquear operaciones sobre ese turno. | [COD-1653](https://codev-crew.atlassian.net/browse/COD-1653) |
| Cierre e imprimible | Pedir un único monto: **efectivo recaudado contado físicamente**, según la decisión anterior. Antes de confirmar, mantener fuera de la vista del empleado el efectivo esperado, los totales acumulados y las diferencias. Después de un cierre exitoso, abrir inmediatamente el comprobante listo para imprimir y ofrecer reimpresión. Reutilizar el cierre ciego y el componente de rendición existentes. | [COD-1650](https://codev-crew.atlassian.net/browse/COD-1650) |
| Administración | Extender las vistas existentes con métricas de operación y desempeño por empleado, filtros por fecha, turno y empleado, y consulta de cajas cerradas con su rendición. Mantener la ocupación textual en Inicio. Permitir editar tarifas y fracciones por categoría y dar de alta empleados con nombre, usuario único y contraseña ficticia enmascarada. | [COD-1651](https://codev-crew.atlassian.net/browse/COD-1651) |

## Rendición de caja

Mostrar turno, empleado, fecha y hora, fondo inicial, detalle de ingresos y egresos monetarios registrados, cobros por medio, efectivo esperado, monto declarado y diferencia. Identificar gastos, ajustes y vuelto para evitar doble conteo. Débito y transferencia figuran en la rendición sin sumar al efectivo físico. La administración puede consultar el mismo comprobante desde el historial. Validar cancelación, importe cero, cierre exacto, faltante, sobrante, doble confirmación y vista previa impresa.

## Métricas y gestión de empleados

Mostrar entradas y salidas de vehículos, cobros, gastos y resultado operativo estimado. Para cada empleado, mostrar turnos, operaciones registradas, cierres y diferencias de caja con acceso al detalle. Usar los gráficos y filtros existentes como base y atribuir cada operación a quien la registró. Las tarifas nuevas aplican a cotizaciones futuras. Los cobros y rendiciones históricos conservan sus importes. Rechazar usuarios duplicados, impedir el acceso con cuentas inactivas y conservar su historial. Las contraseñas quedan fuera de listas y reportes.

## Orden y cierre

Coordinar COD-1652 con COD-1651 para compartir el alta y la validación de cuentas. Implementar COD-1653 y COD-1650 con el mismo flujo de cierre. Las decisiones anteriores sobre auditoría del empleado y almacenamiento de sesión se conservan como referencia histórica. Cada ticket nuevo pasa de `Estacionamiento` a `Finalizado` tras implementación, QA, commit y push a `dev`.
