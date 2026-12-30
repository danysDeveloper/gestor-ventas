# Feature: Vales de proveedor por WhatsApp

**Status:** Implementado y verificado con tests y build; falta aplicar la migración en Supabase (Gate G1) y revisión visual en navegador. Sin commit (Gate G2).
**Route:** SDD Critical (columna nueva en `suppliers` vía migración, datos personales del cliente en el texto del vale, enlace externo a WhatsApp).
**Risk:** medio-alto.
- La migración `0006_supplier_vales.sql` añade una columna a `suppliers`. Es aditiva y con default `'[]'`, pero **no se aplica sola**: la app espera la columna y falla al guardar proveedores si no existe. Sin aplicar, el resto de la app sigue igual salvo los vales.
- Los vales generados incluyen datos personales del cliente (nombre, CI, teléfono, dirección) escritos a mano en el diálogo. **No se persisten** en la base de datos: solo viven en memoria en el formulario del pedido y viajan en la URL de `wa.me` que abre el navegador. El texto del vale sí se guarda como plantilla del proveedor (sin datos de clientes).
- `window.open` puede ser bloqueado por el navegador; se abre una pestaña vacía dentro del clic de «Crear pedido» y se cierra si el pedido falla.
- La URL de WhatsApp se construye con el teléfono del proveedor (solo dígitos) y el texto codificado con `encodeURIComponent`; no se usa HTML.
**Rollback:**
- App: revertir el commit o redeploy del build anterior en Cloudflare Pages. Los códigos de proveedor guardados antes siguen válidos.
- BD (solo con autorización explícita; pierde los vales guardados): `alter table public.suppliers drop column if exists vales;`.
- La migración no se aplica a Supabase producción sin autorización explícita del usuario (Gate G1). Sin commit/push/deploy sin autorización (Gate G2).

## Contexto

Cada proveedor usa uno o varios vales de venta (recogida, entrega...) que se envían por WhatsApp para que sepa a quién vende y a quién paga la comisión. Todos los vales son parecidos pero no iguales: cada proveedor guarda sus plantillas con un título y un texto con variables. Al crear un pedido, el gestor abre un diálogo, rellena los datos del cliente y los suyos, elige el vale (o vales) y, al crear el pedido, se abre WhatsApp con el teléfono del proveedor y el texto listo para enviar.

Decisiones confirmadas con el usuario (2026-12-29):
- El envío es por `https://wa.me/<telefono>?text=<texto>`; el usuario pulsa enviar en WhatsApp.
- Los datos del vale se escriben a mano en el diálogo; no se guardan en columnas del pedido ni del cliente. Solo se guardan las plantillas en el proveedor.
- «Precio nuestro» = `supplierCost` (costo del proveedor) guardado en el producto.
- Si el proveedor tiene dos vales se muestran checkboxes; no se envían vales vacíos.

## Specs

S1. **Dominio puro de vales (`web/src/app/core/vale.ts`).**
- `SupplierVale { title: string; template: string }`.
- `VALE_FIELDS`: 17 campos con clave, etiqueta y grupo (`gestor`, `cliente`, `pedido`): `gestor_nombre`, `gestor_telefono`, `cliente_nombre`, `cliente_ci`, `cliente_telefono`, `cliente_direccion`, `cliente_referencia`, `producto`, `garantia`, `precio_proveedor`, `precio_gestor`, `tipo_pago`, `vuelto`, `hora`, `mensajeria`, `comision`, `total`.
- `renderValeTemplate(template, values)` sustituye `{{clave}}` (con espacios opcionales dentro de las llaves) por el valor; deja intactas las claves desconocidas; recorta el resultado.
- `normalizeSupplierVales(raw)` acepta cualquier valor, descarta entradas inválidas o con título o texto vacíos, y recorta ambos.
- `formatValeMoney(350) === '350 USD'`; `formatValeMoney(10.5) === '10.50 USD'`.
- `buildValeTexts(vales, selectedIndexes, values)` devuelve los textos de los índices seleccionados (sin duplicados, en orden), descartando los que queden vacíos.
- `normalizeWhatsappPhone('+53 5555-1111') === '5355551111'`; `buildWhatsappUrl` devuelve `null` sin dígitos o sin texto; si no, `https://wa.me/<dígitos>?text=<encodeURIComponent(texto)>`.
- `buildValesWhatsappUrl(phone, messages)` une los textos no vacíos con `\n\n`.
- Aceptación: `web/src/app/core/vale.spec.ts` en verde.

S2. **Modelo y migración del proveedor.**
- `supabase/migrations/0006_supplier_vales.sql`: `alter table public.suppliers add column if not exists vales jsonb not null default '[]'::jsonb;` + constraint `suppliers_vales_array_check` (`jsonb_typeof(vales) = 'array'`). Re-ejecutable. No se aplica a Supabase desde la tarea.
- `Supplier.vales: SupplierVale[]`; `SupplierInput.vales?: SupplierVale[]`; `SupplierRow.vales?: SupplierVale[] | null`.
- `mapSupplier` mapea `vales` con `normalizeSupplierVales` (columna ausente/null → `[]`).
- `toSupplierRow` envía `vales: normalizeSupplierVales(input.vales ?? [])`.
- Aceptación: `supplier.model.spec.ts` actualizado y en verde.

S3. **Formulario de proveedor con vales (`supplier-form-dialog.component.ts`).**
- `FormArray` `vales` con grupos `{ title, template }`; en edición carga los vales guardados; en alta empieza vacío.
- «Agregar vale» añade una fila (título + textarea + quitar). «Quitar» elimina la fila.
- Validador por fila: título y texto ambos rellenos o ambos vacíos; si falta uno → error «El vale necesita título y texto» y el formulario es inválido.
- `submit()` envía `SupplierInput.vales` con solo las filas completas, recortadas.
- El diálogo de proveedor pasa a `width: '560px'`.
- Aceptación: `supplier-form-dialog.component.spec.ts` nuevo en verde (alta con un vale, edición precargada, fila incompleta inválida, quitar vale).

S4. **Pedido: botón y diálogo del vale (`order-form-dialog.component.ts`).**
- Carga `SupplierService.list()` junto al resto de metadatos.
- `supplierOptions()`: proveedores distintos de los productos de los ítems (vía `product.supplierId`), en orden de `suppliers()`.
- Botón «Cargar vale» (`data-p-icon="whatsapp"`), deshabilitado si no hay proveedores; texto de ayuda «Elige primero un producto con proveedor para cargar su vale.».
- El diálogo es un `<dialog>` nativo dentro del componente (no usa `ModalService`, que reemplaza el diálogo del pedido) con:
  - Selector de proveedor solo si hay más de uno; si hay uno, se muestra su nombre y teléfono.
  - Aviso y sin guardar si el proveedor no tiene teléfono o no tiene vales.
  - Un vale → seleccionado automáticamente y sin checkbox («Se enviará este vale.»). Dos o más → checkboxes con el título; por defecto ninguno marcado.
  - Sin campos de formulario: cada vale marcado se muestra como un textarea grande y editable con la plantilla ya rellenada (revisión 2026-12-30 a petición del usuario: los vales son distintos por proveedor).
  - «Guardar vale» exige al menos un vale marcado y al menos un texto no vacío; si no, muestra error.
- Valores por defecto que sustituyen las variables `{{clave}}` de la plantilla (se recalculan con el pedido actual): cliente (nombre, teléfono, dirección de la ficha o del nombre libre), `producto` (nombres unidos por comas; `xN` si cantidad > 1), `precio_proveedor` (suma de `supplierCost * cantidad` + « USD»; vacío si ningún producto tiene costo), `precio_gestor` (subtotal + « USD»), `comision` (comisión total + « USD»), `total` (total + « USD»), `tipo_pago: 'USD'`; el resto vacío. Las claves desconocidas se dejan tal cual.
- Al guardar se conserva como texto editado (por índice de vale) solo lo que difiere del texto automático; al enviar el pedido los textos no editados se vuelven a generar con los valores actuales del pedido y los editados a mano se envían tal cual. Los índices seleccionados son los del proveedor elegido.
- Resumen en el formulario: «Vale listo para **teléfono**: Título1, Título2» y botón «Quitar».
- Aceptación: `order-form-dialog.component.spec.ts` con proveedor mock y pruebas de: defaults, proveedor sin teléfono, sin vales, selección obligatoria, un vale automático, dos vales con checkbox, exclusión de vales vacíos, resumen, `OrderInput.valePhone`/`valeMessages`, overrides y recálculo al cambiar el pedido.

S5. **Envío por WhatsApp al crear el pedido.**
- `OrderInput` añade `valePhone?: string` y `valeMessages?: string[]` (no se persisten; `OrderService.create` no los envía a la BD).
- En `OrdersComponent.openCreate()`: al recibir el `OrderInput`, si hay vales y teléfono se calcula la URL con `buildValesWhatsappUrl` y se abre `window.open('about:blank', '_blank')` **de forma síncrona** (antes de `await orderService.create`), con `opener = null`.
- Si el pedido se crea: `waWindow.location.href = url`, toast «Pedido creado» y navegación al detalle. Si falla: se cierra la pestaña abierta, toast «No se pudo crear el pedido» y sin navegación.
- Sin vales, el comportamiento actual no cambia (no se abre pestaña).
- Aceptación: `orders.component.spec.ts` nuevo en verde (abre pestaña antes de crear, asigna la URL `wa.me` al terminar, cierra la pestaña y no navega si falla, no abre nada sin vales).

S6. **Documentación y verificación.**
- README: características de Proveedores y Pedidos, migración `0006_supplier_vales.sql`, tabla `suppliers` con `vales`, contador real de tests.
- Checks: `cd web && npx ng test --watch=false` y `cd web && npx ng build`.
- Revisión de seguridad: sin HTML, URL codificada, teléfono solo dígitos, RLS/grants sin cambios (columna sobre tabla existente), sin secretos, sin persistir datos del cliente del vale.

## Tasks

- [x] T1 -> S1/S2: Migración `0006` + dominio puro `core/vale.ts` con tests + modelo `supplier.model.ts`.
- [x] T2 -> S3: Formulario de proveedor con vales + spec.
- [x] T3 -> S4: Carga de proveedores y diálogo del vale en `order-form-dialog` + estilos.
- [x] T4 -> S4: `OrderInput` con `valePhone`/`valeMessages` + pruebas del formulario de pedido.
- [x] T5 -> S5: Apertura de WhatsApp en `orders.component.ts` + spec.
- [x] T6 -> S6: README, suite completa, build y revisión del diff.

## Log

L1. Solicitud (2026-12-29): «En la web necesito hacer un nuevo ajuste a la hora de crear un pedido: ... guardar en la creación del proveedor los vales que este use (campos de textareas con el título del tipo de vale) ... En la creación del pedido poder cargar los vales del proveedor por medio de un botón que levante un pequeño diálogo para que quien crea el pedido lo llene con los datos del cliente y sus datos como gestor, y una vez guardado, cuando se le dé a crear pedido, ese vale se envíe por WhatsApp al número de teléfono del proveedor que se guardó previamente; en el caso de que el proveedor tenga dos vales ponerles checkbox para que sepas cuál enviar y no envíes vales vacíos».
L2. Aclaraciones del usuario: el envío por `wa.me` con el texto cargado le sirve; los datos del vale se guardan a mano en el vale (no en el pedido/cliente); «Precio nuestro» = costo del proveedor guardado en el producto. Autoriza implementar.
L3. Ruta SDD Critical por migración de columna y datos personales en el texto del vale. No se aplica la migración ni se hace commit/push/deploy.
L4. Diseño elegido: el proveedor se deriva de los productos de los ítems (si hay varios proveedores, el diálogo muestra un select); el diálogo del vale es un `<dialog>` nativo dentro de `OrderFormDialogComponent` (no usa `ModalService`, que reemplaza el diálogo del pedido). Plantillas con variables `{{clave}}` (17 campos). Los campos automáticos se recalculan al crear el pedido y los editados a mano se conservan como overrides. Varios vales marcados se envían en un solo mensaje separados por una línea en blanco. `window.open('about:blank')` se ejecuta dentro del clic de «Crear pedido» y se cierra si falla la creación.
L5. Verificación (2026-12-29): `cd web && npx ng test --watch=false` → **58 archivos / 438 tests PASS** (nuevos: `core/vale.spec.ts` 14, `supplier-form-dialog.component.spec.ts` 5, `orders.component.spec.ts` 4; ampliado `order-form-dialog.component.spec.ts` a 23 y `supplier.model.spec.ts` a 6). `cd web && npx ng build` → **exit 0** con `optimization.fonts=false` temporal porque este entorno no tiene acceso a `fonts.googleapis.com` (timeout); resultado: `main` 1.26 MB (279.25 kB transfer), CSS 19.88 kB (4.56 kB), inicial 1.28 MB; único aviso preexistente de presupuesto > 500 kB. `web/angular.json` quedó restaurado sin cambios. Nota de entorno: en jsdom `fixture.detectChanges()` no refleja `@for` al mutar un array/FormArray en sitio (comprobado con un componente mínimo), así que los tests verifican el estado del formulario y las señales; en la app el patrón es el mismo que ya usa el formulario de pedidos.
L7. Cambio pedido por el usuario (2026-12-30): «cuando le doy al vale me estás levantando un dialog con todo un formulario y yo lo que te pedí es que levantaras un dialog con el vale copiado en un textarea grande editable, no poner campos en un formulario porque todos los vales son diferentes según el proveedor». Se sustituyen los 17 campos por un textarea por vale marcado con el texto de la plantilla renderizado; se mantienen checkboxes, avisos, overrides por texto y envío. Tests enfocados: `order-form-dialog.component.spec.ts` (25) y `orders.component.spec.ts` (4) → 29/29 PASS.
L6. Revisión de seguridad: sin `innerHTML`; el texto del vale solo se codifica con `encodeURIComponent` en `https://wa.me/<dígitos>`; el teléfono se reduce a dígitos; los datos personales del cliente del vale no se persisten; la migración solo añade una columna jsonb con default y check de array sobre una tabla con RLS/grants existentes; sin secretos en el diff. No se ejecutó migración en Supabase ni commit/push/deploy.
