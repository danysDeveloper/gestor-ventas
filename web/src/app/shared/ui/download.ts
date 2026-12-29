/** Descarga un Blob como archivo individual mediante un enlace temporal. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Esperar a que el navegador inicie la descarga antes de liberar la URL.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
