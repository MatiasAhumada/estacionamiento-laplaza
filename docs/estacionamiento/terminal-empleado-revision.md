# Terminal de empleado y tickets térmicos

Revisión frontend de la terminal mostrada en la captura del usuario. Esta especificación actualiza la maqueta del 30/11. Usa credenciales y operaciones simuladas en memoria.

| Área | Comportamiento esperado | Jira |
| --- | --- | --- |
| Pantalla | Una sola landing operativa. Ingreso por categoría, Cobrar, Auditoría y Cierre de caja son acciones rápidas visibles. Los formularios usan modales en la misma página. Retirar Movimientos recientes y el panel inferior de caja y terminal, incluidas las consultas de movimientos de efectivo, ajustes y apertura manual. | [COD-1653](https://codev-crew.atlassian.net/browse/COD-1653) |
| Ingreso y cobro | Un identificador alfanumérico normalizado puede corresponder a una sola estadía activa en toda la playa. Rechazar duplicados al ingresar y permitir reutilizar el identificador después del egreso. En Cobrar, al escribir una coincidencia exacta, mostrar automáticamente cuánto cobrar. La liquidación desaparece si la entrada deja de coincidir. El empleado confirma el pago y la salida desde ese mismo modal. | [COD-1653](https://codev-crew.atlassian.net/browse/COD-1653) |
| Auditoría | Un toque solicita la impresión de una lista con los vehículos activos en ese instante, el identificador tal como quedó registrado y fecha y hora de ingreso en hora argentina. Si la playa está vacía, indicarlo en el comprobante. La acción funciona directamente desde la landing. | [COD-1653](https://codev-crew.atlassian.net/browse/COD-1653) |
| Conexión | Mantener en el encabezado visible un icono con texto Con conexión o Sin conexión. Leer el estado inicial con `navigator.onLine` y actualizarlo con los eventos `online` y `offline`. Representa lo que detecta el navegador. [Referencia de conectividad](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine). | [COD-1653](https://codev-crew.atlassian.net/browse/COD-1653) |
| Turno | El login exitoso del empleado abre automáticamente su turno. El cierre ciego registra una única rendición, solicita la impresión del arqueo y termina la sesión. El mismo usuario queda bloqueado durante la ejecución de la demo. El bloqueo se limpia al reiniciar o recargar, igual que el resto del estado en memoria. | [COD-1652](https://codev-crew.atlassian.net/browse/COD-1652) |
| Cierre | Pedir solo el efectivo contado. Los montos esperados y la diferencia se calculan para el comprobante posterior. El arqueo registra entradas y salidas de dinero, fecha, turno, operador, efectivo declarado, esperado y diferencia. Cancelar antes de confirmar conserva el turno abierto. Cancelar la impresión después de confirmar conserva el cierre y el bloqueo de la cuenta. | [COD-1650](https://codev-crew.atlassian.net/browse/COD-1650) |

## Impresión

Todos los comprobantes, incluidos ingreso, auditoría y arqueo, comparten una plantilla para rollo de **80 mm de ancho y largo variable**. La operación confirmada solicita una sola impresión en forma automática, sin vista previa propia de la app, botones de imprimir ni cambio de página operativo. El navegador normal puede abrir su diálogo nativo. La impresión silenciosa se debe verificar con el navegador y la impresora configurados en el puesto. El frontend registra el cierre al confirmar la operación, sin depender de una confirmación física del papel. [Referencia de `window.print()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/print).

## Diseño y QA

Mantener el encabezado y todas las acciones visibles en el tamaño de operación. La página base debe entrar sin scroll horizontal o vertical, incluida la prueba en 1366 × 768. Probar también móvil y zoom. Si el teclado, el zoom o el alto disponible recortan un formulario, permitir desplazamiento dentro del modal para llegar a sus controles. Usar degradados suaves de la paleta vigente, diferenciación visual entre acciones, contraste de texto y foco visible. Conservar F1–F4, con prioridad para la escritura al enfocar un campo.

Verificar el rechazo de un identificador duplicado, el cálculo automático del importe, la auditoría de una lista larga, el cambio de conexión al desconectar y reconectar, la impresión de cada comprobante en 80 mm y el cierre de sesión con bloqueo del usuario. Los tickets pasan a `Finalizado` después de implementación, QA, commit y push a `dev`.
