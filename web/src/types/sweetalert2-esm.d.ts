/**
 * Tipos para el build ESM de sweetalert2.
 * El paquete no declara campo `exports`, así que el subpath del build ESM
 * (`dist/sweetalert2.esm.all.js`) no trae sus propios tipos; se re-exportan
 * desde el módulo ambiental de 'sweetalert2'.
 */
declare module 'sweetalert2/dist/sweetalert2.esm.all.js' {
  export * from 'sweetalert2';
  export { default } from 'sweetalert2';
}
