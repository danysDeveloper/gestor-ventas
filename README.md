# Gestor de Ventas

![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_·_Auth_·_Storage-3FCF8E?logo=supabase&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-Vitest_5-6E9F18?logo=vitest&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare_Pages-F38020?logo=cloudflare&logoColor=white)

Aplicación web (SPA) para gestionar un negocio de **ventas por comisión** (intermediación / dropshipping):
catálogo de productos y proveedores, canales de venta, clientes, pedidos con flujo de estados,
comisiones con liquidación manual, gastos y dashboard financiero, **productos mayoristas** (catálogo
de ofertas, ventas e importaciones) y una lista privada de **estafadores** con alerta al registrar ventas.

La interfaz sigue la estructura del dashboard [Avalon](https://avalon.primeng.dev/dashboard/e-commerce)
adaptada a la paleta **Coral**, y está construida con **Angular 22 + Tailwind CSS v4**; usa primitivas
propias de UI, `<dialog>` nativo para modales, y [SweetAlert2](https://sweetalert2.github.io/)
( + su integración Angular `@sweetalert2/ngx-sweetalert2`) para confirmaciones y toasts. Sin
librerías de componentes (sin PrimeNG, Angular Material ni CDK).

![Productos](docs/screenshots/productos.png)

## Tabla de contenido

- [Características](#características)
- [Stack tecnológico](#stack-tecnológico)
- [Arquitectura](#arquitectura)
- [Capturas](#capturas)
- [Puesta en marcha](#puesta-en-marcha)
- [Base de datos](#base-de-datos)
- [Scripts disponibles](#scripts-disponibles)
- [Tests y calidad](#tests-y-calidad)
- [Despliegue](#despliegue)
- [Seguridad](#seguridad)
- [Documentación](#documentación)
- [Estado y limitaciones](#estado-y-limitaciones)
- [Licencia](#licencia)

## Características

- **Autenticación** — inicio de sesión con email y contraseña (Supabase Auth), guard de rutas para el
  área privada, sesión persistida y cierre de sesión.
- **Productos** — CRUD con SKU único automático (`PRO-0002`, generado en Postgres y de solo lectura),
  nombre, descripción, precio público, proveedor, costo, stock,
  comisión (porcentaje o monto fijo), estado (Borrador / Publicado / Pausado), canales de venta y hasta
  6 imágenes en un bucket privado con signed URLs. Búsqueda por SKU, nombre, descripción o proveedor y
  vista de detalle con galería. La tabla se ordena por fecha de creación, con el producto más reciente
  primero. En la columna **Estado**, el chip es un selector nativo que permite cambiar entre Borrador
  (rojo), Publicado (verde) y Pausado (azul) directamente desde la tabla, con toast de confirmación y
  reversión automática si falla el guardado. En la columna de acciones de la tabla, cada producto ofrece dos botones:
  **copiar publicación** (abre el diálogo «Anuncio para Revolico» con título, precio en USD y
  descripción de solo lectura, y un botón para copiar cada campo al portapapeles) y **descargar
  imágenes** (baja cada imagen como archivo individual `SKU-1.jpg`, `SKU-2.jpg`…; avisa con un toast si
  no hay imágenes). El diálogo no genera texto adicional: los campos salen tal cual del producto.
- **Proveedores** — CRUD con datos de contacto, notas y búsqueda. Cada proveedor guarda sus
  **vales de WhatsApp**: uno o varios vales, cada uno con un título (p. ej. Recogida, Entrega) y
  una plantilla de texto con variables (`{{cliente_nombre}}`, `{{producto}}`, `{{total}}`…).
- **Canales de venta** — CRUD con notas y estado activo/inactivo; búsqueda.
- **Clientes** — CRUD con teléfono, email, dirección, notas y elegibilidad de importación (**MIPYME**,
  **permiso de importación** y nº opcional); búsqueda.
- **Pedidos** — alta con cliente (de la lista o nombre libre con teléfono opcional guardado), canal,
  notas e ítems. Selector múltiple de productos en el formulario (selector de proveedor, buscador y
  checkboxes; el selector de proveedor limita la lista a los productos de ese proveedor): al marcar
  un producto se agrega como ítem con cantidad y precio unitario editables y comisión calculada por
  línea (no se duplican productos ya agregados), con subtotal,
  comisión total y total. Botón **Cargar vale**: abre un diálogo con el texto de la plantilla del
  proveedor ya rellenado con las variables automáticas del pedido (cliente, producto, precios,
  comisión, total) en un textarea grande y editable, con checkboxes si el proveedor tiene varios
  vales; al crear el pedido se abre WhatsApp (`wa.me`) con el teléfono del proveedor y el texto listo
  para enviar (sin enviar vales vacíos). Los datos escritos en el vale no se guardan en la base de
  datos.
  Listado filtrable por estado y detalle con máquina de estados:
  `Pendiente → Enviado a proveedor → Enviado → Entregado`, con cancelación y devolución sujetas a
  reglas (`cancelled` y `returned` son terminales).
- **Productos mayoristas** — sección propia con tres pestañas:
  - **Catálogo de ofertas** — ofertas normales (precio por unidad base con escalones por cantidad y
    comisión por porcentaje, por unidad/artículo o empaque, o fija por compra mínima en bloques) y de
    importación (precio por contenedor y comisión fija por contenedor), con imágenes en el bucket
    privado y borrado lógico.
  - **Ventas mayoristas** — ventas normales con ítems de varios proveedores, moneda de pago elegida
    (USD/CUP, sin conversión), subtotal/total y comisiones por ítem en su propia moneda; flujo de
    estados igual al de pedidos y detalle con snapshots de la oferta (no editable ítem por ítem).
  - **Importaciones** — reservas para clientes MIPYME con permiso de importación: contenedores,
    precio por contenedor, total, reserva 10 % y saldo 90 % con fechas de pago, comisión fija por
    contenedor y estados `Reservado → En tránsito → Llegó al puerto → Entregado` (cancelable solo
    en `Reservado`).
- **Comisiones** — listado multi-origen (pedidos, ventas mayoristas y reservas de importación) con
  filtros por estado y rango de fechas, totales separados por moneda (USD/CUP), selección múltiple y
  liquidación manual: marcar como cobradas (`settled_at`) o revertir a pendientes. Las comisiones de
  pedidos/ventas cancelados o devueltos y reservas canceladas quedan excluidas.
- **Gastos** — CRUD con categoría (texto libre con sugerencias: Compra, Envío, Publicidad, Otro),
  importe, moneda (USD por defecto o CUP), fecha y descripción; borrado lógico (`deleted_at`).
- **Finanzas** — dashboard por rango de fechas inclusivo (mes actual por defecto): bloques separados
  para USD y CUP con comisiones cobradas, comisiones pendientes (informativas, fuera del neto), gastos
  (por `expense_date`) y neto (`cobradas − gastos`), más una tabla de movimientos unificados con
  columna de moneda ordenada por fecha.
- **Dashboard** — informe del rango de fechas (mes actual por defecto): ventas por moneda separadas en
  minorista, mayorista normal e importación; comisiones cobradas y pendientes en USD y CUP con su
  origen; conteo de pedidos, ventas mayoristas, reservas y reportes de estafa; gráficos con
  `ng2-charts` + Chart.js (ventas por día, tipos de negocio y mayorista normal/importación) y la
  tabla de reportes de estafa del período. Todo se calcula al abrir la pantalla, sin tablas nuevas.
- **Estafadores** — lista privada de reportes de proveedores (nombre/alias, varios teléfonos,
  dirección, detalles, reportado por y fecha) con CRUD y borrado lógico. Los teléfonos se normalizan
  (incluido el prefijo cubano `+53`) y se buscan con `.overlaps` sobre un índice GIN; al registrar un
  pedido, venta mayorista o reserva de importación se comprueba el teléfono del cliente y, si
  coincide, una alerta SweetAlert2 muestra todos los reportes y permite continuar o cancelar (nunca
  bloquea: sin teléfono válido no consulta y un fallo de red avisa con un toast y deja continuar).
- **UI/UX** — sidebar blanca flotante y drawer en móvil, controles compactos de 36 px, modales
  accesibles con `<dialog>` nativo (focus trap, `Esc`, backdrop), confirmaciones y toasts con
  SweetAlert2 (WAI-ARIA), estados de carga/vacío/error, foco visible y enlace «Saltar al contenido».

## Stack tecnológico

| Área | Tecnología |
|---|---|
| Framework | Angular 22 (standalone, signals, Reactive Forms, Router con input binding) |
| Estilos | Tailwind CSS v4 vía `@tailwindcss/postcss` + tokens `@theme static` y clases compartidas en `src/styles.css` |
| Iconos | `@primeicons/angular` (componentes SVG standalone) |
| UI de popups/notificaciones | [SweetAlert2](https://sweetalert2.github.io/) + `@sweetalert2/ngx-sweetalert2` (confirmaciones y toasts) |
| Gráficos | `ng2-charts` 12 + [Chart.js](https://www.chartjs.org/) 4 (MIT) |
| Backend | Supabase: Postgres + PostgREST, Auth y Storage con Row Level Security (RLS) |
| Lenguaje | TypeScript 6 |
| Tests | Vitest 5 + jsdom |
| Formato | Prettier |
| Deploy | Cloudflare Pages (build estático + `_redirects` para el routing del SPA) |

## Arquitectura

```mermaid
flowchart LR
    subgraph Cliente["Navegador"]
        SPA["SPA Angular 22<br/>signals · Reactive Forms · Tailwind v4"]
    end
    subgraph CF["Cloudflare Pages"]
        Static["Build estático<br/>dist/web/browser + _redirects"]
    end
    subgraph SB["Supabase"]
        Auth["Auth<br/>email + contraseña"]
        DB["Postgres + PostgREST<br/>RLS: solo authenticated"]
        Storage["Storage privado<br/>product-images + signed URLs"]
    end
    Static --> SPA
    SPA --> Auth
    SPA --> DB
    SPA --> Storage
```

El frontend no tiene estado global ni capa de API propia: cada feature habla con Supabase a través de
un servicio inyectable, y la lógica de negocio sensible (cálculo de comisiones, máquina de estados de
pedidos, agregación financiera, mapeo de errores de base de datos) vive en funciones puras en `core/`
con tests unitarios propios.

### Estructura del proyecto

```text
gestor-ventas/
├── docs/
│   ├── deploy.md              # Guía de despliegue en Cloudflare Pages
│   └── screenshots/           # Capturas usadas en este README
├── odd/tasks/                 # Documentos ODD: spec, decisiones y evidencia de verificación
├── supabase/migrations/
│   ├── 0001_init.sql          # Esquema, triggers, índices, RLS y bucket de Storage
│   ├── 0002_grants.sql        # Grants explícitos de la Data API para authenticated
│   ├── 0003_auto_sku.sql      # Secuencia + trigger del SKU automático (PRO-0002)
│   ├── 0004_wholesale.sql     # Clientes MIPYME, moneda en gastos, ofertas/ventas/importaciones y comisiones multi-origen
│   ├── 0005_scammers.sql      # Teléfono en pedidos y tabla scammers con índice GIN
│   └── 0006_supplier_vales.sql # Vales de WhatsApp (plantillas) en proveedores
└── web/                       # Aplicación Angular 22
    ├── public/_redirects      # Fallback SPA para Cloudflare Pages
    ├── .postcssrc.json        # Plugin @tailwindcss/postcss
    ├── angular.json
    ├── package.json
    └── src/
        ├── app/
        │   ├── app.config.ts
        │   ├── app.routes.ts
        │   ├── app.ts / app.html
        │   ├── core/          # Modelos, lógica de dominio pura, auth, guard y cliente Supabase
        │   ├── features/      # Páginas, diálogos y servicios por módulo de negocio
        │   └── shared/ui/     # ModalService/ModalRef, helpers de Swal (confirmación/toast), DateValueAccessor
        ├── environments/      # URL y publishable key de Supabase
        ├── styles.css         # Tailwind v4 + tokens Coral + clases compartidas
        ├── index.html
        └── main.ts
```

### Decisiones de diseño

- **Sistema de UI en un solo lugar** — todos los patrones repetidos (`.btn*`, `.input`, `.field`,
  `.card`, `.chip*`, `.table`, `.dialog-actions`, etc.) se definen una vez en `web/src/styles.css`, y
  los componentes solo consumen esas clases. Los tokens de color, tipografía y radios viven en un
  bloque `@theme static` (Tailwind v4).
- **Primitivas propias en `shared/ui/`** — `ModalService` + `ModalRef` + `MODAL_DATA` + `UiModalHost`
  (sobre `<dialog>` nativo) y helpers de SweetAlert2 (`confirmAction`/`showToast`) para
  confirmaciones y toasts, más `DateValueAccessorDirective` para `<input type="date">` con `Date`.
- **Controles nativos** — `<select>`, `<input type="date">`, checkbox, radios segmentados y
  `<dialog>`; sin dependencias de UI pesadas.
- **Lógica de dominio pura y testeada** — `commission.ts` (redondeo monetario y comisión por línea),
  `money.ts` (formato y monedas USD/CUP sin conversión), `order-state.ts` (transiciones permitidas),
  `wholesale.ts` (ofertas, líneas mayoristas y reservas de importación), `scammer.ts` (normalización,
  validación y búsqueda de teléfonos), `finance.ts` (rangos inclusivos y métricas por moneda) y
  `db-errors.ts` (mensajes de errores de Postgres/PostgREST).
- **Diseño** — tipografía General Sans (Fontshare) para texto y Geist Mono (Google Fonts) para cifras;
  controles de 36 px con radio 6 px, tarjetas con radio 12 px, bordes finos y primario coral oscuro
  con texto blanco.

## Capturas

| Productos | Finanzas |
|---|---|
| ![Productos](docs/screenshots/productos.png) | ![Finanzas](docs/screenshots/finanzas.png) |
| **Detalle de pedido** | **Diálogo de producto** |
| ![Detalle de pedido](docs/screenshots/pedido-detalle.png) | ![Diálogo de producto](docs/screenshots/producto-dialogo.png) |
| **Inicio de sesión** | **Menú móvil** |
| ![Inicio de sesión](docs/screenshots/login.png) | ![Menú móvil](docs/screenshots/movil-menu.png) |

## Puesta en marcha

### Requisitos

- **Node.js 24** y **npm 11** (versiones con las que se desarrolló y verificó el proyecto; el repo usa
  `package-lock.json`).
- Una cuenta y un proyecto de **Supabase** para el backend.
- Opcional: **Git** y **Angular CLI** global (`npm i -g @angular/cli`), aunque todos los comandos
  funcionan con `npx`.

### 1. Clonar e instalar

```bash
git clone https://github.com/danysDeveloper/gestor-ventas.git
cd gestor-ventas/web
npm ci
```

### 2. Configurar Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Ejecuta en orden [`0001_init.sql`](supabase/migrations/0001_init.sql),
   [`0002_grants.sql`](supabase/migrations/0002_grants.sql),
   [`0003_auto_sku.sql`](supabase/migrations/0003_auto_sku.sql),
   [`0004_wholesale.sql`](supabase/migrations/0004_wholesale.sql),
   [`0005_scammers.sql`](supabase/migrations/0005_scammers.sql) y
   [`0006_supplier_vales.sql`](supabase/migrations/0006_supplier_vales.sql) en el **SQL Editor** del proyecto.
   `0001_init.sql` crea las tablas, triggers, índices, políticas RLS y el bucket privado
   `product-images`; `0002_grants.sql` concede los permisos explícitos a `authenticated` que Supabase
   exige desde 2026 para exponer tablas nuevas a la Data API (sin ellos, PostgREST devuelve `42501`);
   `0003_auto_sku.sql` crea la secuencia y el trigger que generan el SKU automático `PRO-0002`;
   `0004_wholesale.sql` añade la elegibilidad de importación en clientes, la moneda en gastos, las
   tablas mayoristas y las comisiones multi-origen/multimoneda; `0005_scammers.sql` añade
   `orders.customer_phone` y la tabla `scammers` con su índice GIN; y `0006_supplier_vales.sql`
   añade la columna `vales` (jsonb) a `suppliers` para las plantillas de vales de WhatsApp.
3. En **Authentication → Users**, crea el usuario con el que entrarás a la app (email + contraseña).
   La app está pensada para un único usuario: desactiva el registro público en
   **Authentication → Sign In / Providers → Email → «Allow new users to sign up»**.
4. Copia la URL del proyecto y la **publishable key** (clave pública; nunca la `service_role`), y
   actualízalas en:
   - `web/src/environments/environment.ts` (producción)
   - `web/src/environments/environment.development.ts` (desarrollo, usado por `ng serve`)

   ```ts
   export const environment = {
     production: false,
     supabaseUrl: 'https://<tu-proyecto>.supabase.co',
     supabaseAnonKey: '<tu-publishable-key>',
   };
   ```

   > El repositorio incluye la URL y la publishable key de un proyecto de demostración. Son claves
   > públicas por diseño (viajan al navegador), pero para tu propia instancia debes usar las de tu
   > proyecto y mantener el registro público desactivado.

### 3. Arrancar en desarrollo

```bash
npm start        # ng serve → http://localhost:4200
```

La aplicación redirige a `/login`; tras autenticarte entra en `/reports` (Dashboard).

## Base de datos

El esquema está en las migraciones de [`supabase/migrations/`](supabase/migrations/):
[`0001_init.sql`](supabase/migrations/0001_init.sql) (esquema base),
[`0002_grants.sql`](supabase/migrations/0002_grants.sql) (permisos explícitos de la Data API),
[`0003_auto_sku.sql`](supabase/migrations/0003_auto_sku.sql) (SKU automático),
[`0004_wholesale.sql`](supabase/migrations/0004_wholesale.sql) (mayoristas, importaciones, monedas y
comisiones multi-origen), [`0005_scammers.sql`](supabase/migrations/0005_scammers.sql) (estafadores y
teléfono en pedidos) y [`0006_supplier_vales.sql`](supabase/migrations/0006_supplier_vales.sql)
(vales de WhatsApp en proveedores).

| Tabla | Propósito |
|---|---|
| `suppliers` | Proveedores (contacto, notas, vales de WhatsApp en `vales` jsonb, soft delete) |
| `products` | Catálogo: SKU único automático (`PRO-0002`), precio, costo, stock, comisión (`percent`/`fixed`), estado, imágenes y soft delete |
| `channels` | Canales de venta (activo/inactivo, soft delete) |
| `product_channels` | Relación N:M entre productos y canales |
| `customers` | Clientes (contacto, dirección, notas, soft delete) y elegibilidad de importación (`is_mipyme`, `has_import_permit`, `import_permit_number`) |
| `orders` | Pedidos con snapshot de cliente, estado, subtotal, comisión total, total y teléfono opcional (`customer_phone`) |
| `order_items` | Líneas del pedido con snapshot de producto, precio unitario, cantidad y comisión |
| `commissions` | Comisiones multi-origen (`source`: `order`/`wholesale`/`import`) y multimoneda (`currency`), `pending`/`settled` y `settled_at`; `order_id` nullable y referencias a venta/ítem mayorista y reserva |
| `expenses` | Gastos por categoría, importe, moneda (`USD`/`CUP`; existentes en `USD`) y fecha (soft delete) |
| `wholesale_offers` | Ofertas mayoristas normales e importación (empaque, precios por contenedor, configuración de comisión, estado, imágenes y soft delete) |
| `wholesale_price_tiers` | Escalones de precio por unidad base según cantidad de empaques |
| `wholesale_commission_tiers` | Escalones de comisión fija por compra mínima (bloques) |
| `wholesale_orders` | Ventas mayoristas normales (cliente, teléfono, canal, moneda, estado, subtotal y total) |
| `wholesale_order_items` | Ítems de venta mayorista con snapshots de oferta/proveedor/empaque y comisión en su moneda |
| `import_reservations` | Reservas de importación (cliente, oferta, contenedores, precio, total, 10 %/90 %, fechas de pago y estado) |
| `scammers` | Reportes de estafadores (`phones`, `phones_normalized`, dirección, detalles, reportado por, fecha y soft delete) |

- **Grants + RLS** — `0002_grants.sql` concede `select, insert, update, delete` sobre las 9 tablas
  originales a `authenticated` (sin grants a `anon`); `0004_wholesale.sql` y `0005_scammers.sql` hacen
  lo propio con las 7 tablas nuevas. Todas las tablas tienen Row Level Security activado con una
  política `owner_all` para `authenticated`; el acceso anónimo queda bloqueado y la autorización es de
  «usuario único».
- **SKU automático** — `0003_auto_sku.sql` crea la secuencia `public.products_sku_seq` (empieza en 2)
  y el trigger `products_auto_sku` (`before insert`) que asigna `PRO-` + 4 dígitos cuando el cliente no
  envía `sku`. El SKU existente `0001` no se renombra. La app lo muestra en solo lectura (en creación
  como «Automático») y no lo envía en `create`/`update`.
- **Storage** — bucket privado `product-images` con política para `authenticated`; guarda imágenes de
  productos y de ofertas mayoristas (`wholesale/{offerId}/...`) y se sirven mediante signed URLs
  generadas desde el frontend.
- **Triggers** — `updated_at` se actualiza automáticamente en las tablas que lo tienen (incluidas
  `wholesale_offers`, `wholesale_orders`, `import_reservations` y `scammers`) y `products_auto_sku`
  genera el SKU al insertar un producto.
- **Búsqueda de teléfonos reportados** — índice GIN `scammers_phones_normalized_gin_idx` sobre
  `phones_normalized`, usado por `findByPhones` con `.overlaps`.

## Scripts disponibles

Todos se ejecutan dentro de `web/`:

| Comando | Descripción |
|---|---|
| `npm start` | Servidor de desarrollo (`ng serve`) en `http://localhost:4200` |
| `npm run build` | Build de producción en `web/dist/web/browser` |
| `npm run watch` | Build de desarrollo en modo watch |
| `npm test` | Tests unitarios con Vitest en modo watch (`ng test`) |
| `npx ng test --watch=false` | Ejecución única de tests (CI) |
| `npx ng build` | Build de producción mediante Angular CLI |

## Tests y calidad

- **58 archivos de spec / 438 tests** con Vitest 5 + jsdom: lógica de dominio pura (comisiones,
  moneda, estados de pedido, finanzas por moneda, reportes, mayoristas, importaciones, estafadores,
  vales de proveedor, anuncios de producto, modelos, errores de BD), servicios con Supabase mockeado,
  diálogos, primitivas de UI (portapapeles, descarga de blobs) y helpers de SweetAlert2
  (confirmación/toast/alerta de estafadores).
- `npx ng test --watch=false` → **438 passed** (58 archivos).
- `npx ng build` → build de producción correcto: `main` ~**1.26 MB** (≈279 kB de transferencia
  estimada), CSS ~**19.9 kB** (~4.6 kB de transferencia) y ~**1.28 MB** iniciales (≈284 kB de
  transferencia estimada). El presupuesto de error (1.50 MB) se cumple; queda un aviso porque se
  supera el presupuesto de aviso de 500 kB.
- No hay tests end-to-end ni pipeline de CI en el repositorio; la verificación visual se realizó con
  Puppeteer sobre Supabase mockeado.

## Despliegue

El build es estático y está pensado para **Cloudflare Pages**. Resumen de la configuración:

| Campo | Valor |
|---|---|
| Root directory | `web` |
| Build command | `npx ng build` (o `npm run build`) |
| Build output directory | `dist/web/browser` |
| Variables de entorno | Ninguna: `supabaseUrl` y `supabaseAnonKey` se compilan desde `environment.ts` |

`web/public/_redirects` reescribe cualquier ruta a `index.html` para que funcionen las rutas internas
del SPA (`/orders/...`, `/products/...`, etc.). La guía completa (incluida la alternativa con
Wrangler CLI) está en [`docs/deploy.md`](docs/deploy.md).

## Seguridad

- **Nunca** uses la `service_role` key en el frontend ni la subas al repositorio. La app solo usa la
  publishable/anon key, que es pública por diseño.
- La seguridad de los datos depende de **Supabase Auth + RLS**. Como las políticas permiten todo a
  cualquier usuario `authenticated`, es imprescindible **desactivar el registro público** en Supabase y
  crear los usuarios manualmente desde el panel.
- Las imágenes de producto viven en un bucket privado y se sirven con signed URLs.
- No hay secretos de servidor en el repositorio: las credenciales de `environment*.ts` son la URL y la
  publishable key del proyecto (claves de cliente).

## Documentación

- [`docs/deploy.md`](docs/deploy.md) — despliegue en Cloudflare Pages paso a paso.
- [`odd/tasks/gestor-ventas.md`](odd/tasks/gestor-ventas.md) — spec y diseño original del producto.
- [`odd/tasks/productos-mayoristas.md`](odd/tasks/productos-mayoristas.md) — spec y plan de productos
  mayoristas, importaciones, comisiones multi-origen y finanzas multimoneda.
- [`odd/tasks/estafadores.md`](odd/tasks/estafadores.md) — spec y plan de la lista privada de
  estafadores y la alerta al registrar ventas.
- [`odd/tasks/fase-6-reportes.md`](odd/tasks/fase-6-reportes.md) — spec, decisiones y verificación de
  la pantalla de reportes y estadísticas.
- [`odd/tasks/tailwind-ui-rewrite.md`](odd/tasks/tailwind-ui-rewrite.md) — documento ODD del rewrite de
  UI a Angular 22 + Tailwind puro: requisitos, tareas, decisiones, verificación y registro del ajuste
  del scrollbar del formulario de producto.
- [`odd/tasks/primeng-migration.md`](odd/tasks/primeng-migration.md) — etapa intermedia (PrimeNG),
  conservada como contexto histórico.

## Estado y limitaciones

- **Estado**: funcional y verificado (445/445 tests y build de producción correcto). La pantalla de
  Reportes no se revisó visualmente en un navegador; falta comprobarla con sesión iniciada. Los
  vales de proveedor y el envío por WhatsApp no se revisaron visualmente en un navegador.
- Aplicación de **usuario único**: no hay multi-tenant, roles ni permisos por usuario; RLS confía en
  cualquier usuario autenticado.
- La liquidación de comisiones es **manual** (no se integra con pasarelas de pago).
- Las ventas mayoristas **no se editan ítem por ítem** tras crearse: si hay un error se cancela y se
  crea otra; el detalle solo permite transiciones de estado.
- Sin CI ni tests end-to-end configurados.
- Aviso de presupuesto de bundle (500 kB de aviso; 1.50 MB de error).

## Licencia

Este proyecto aún no tiene una licencia open source definida. Si quieres reutilizarlo o contribuir,
abre un issue o contacta con el autor: [@danysDeveloper](https://github.com/danysDeveloper).
