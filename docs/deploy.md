# Despliegue en Cloudflare Pages

La app Angular vive en `web/`. Cloudflare Pages sirve el build estático
(`ng build` → `web/dist/web/browser`) y `_redirects` (en `web/public/`, se copia
al output) reescribe cualquier ruta a `index.html` para el routing del SPA.

## Configuración inicial

1. **Crear el proyecto en Cloudflare Pages**
   - Dashboard → Workers & Pages → Create → Pages → Connect to Git.
   - Selecciona el repositorio `gestor-ventas`.

2. **Ajustes de build**

   | Campo | Valor |
   |---|---|
   | Framework preset | None |
   | Root directory | `web` |
   | Build command | `npx ng build` (o `npm run build` dentro de `web/`) |
   | Build output directory | `dist/web/browser` |

   Si el root directory es `web`, el output directory es relativo a ese root:
   `dist/web/browser`.

3. **Variables de entorno**

   No hacen falta: `supabaseUrl` y `supabaseAnonKey` están compiladas en
   `src/environments/environment.ts` (la publishable key es pública por diseño
   y está protegida por RLS). **Nunca** subir la `service_role` key.

4. **Deploy**

   Cada push a la rama principal genera un deploy de producción; cada PR/branch
   genera un preview deployment con URL propia. Las rutas internas
   (`/products`, `/orders/...`) funcionan gracias a
   `web/public/_redirects` → `/* /index.html 200`.

## Verificación

- Tras el primer deploy, abrir la URL de Pages, hacer login y navegar entre
  módulos; recargar en una ruta interna (p. ej. `/orders`) debe mostrar la app,
  no un 404.
- En local: `cd web && npx ng build && npx serve dist/web/browser` (o cualquier
  servidor estático) y comprobar el mismo comportamiento de rutas.

## Alternativa: Wrangler CLI

Si se prefiere despliegue manual sin conectar Git:

```bash
cd web
npx ng build
npx wrangler pages deploy dist/web/browser --project-name=gestor-ventas
```

Requiere `wrangler login` o `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`.
