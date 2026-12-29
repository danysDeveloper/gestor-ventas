import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

function setClipboard(value: unknown): void {
  Object.defineProperty(navigator, 'clipboard', {
    value,
    configurable: true,
    writable: true,
  });
}

function setExecCommand(value: unknown): void {
  Object.defineProperty(document, 'execCommand', {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
  else Reflect.deleteProperty(document, 'execCommand');
  document.body.innerHTML = '';
});

describe('copyText', () => {
  it('devuelve false con texto vacío sin tocar el portapapeles', async () => {
    const writeText = vi.fn();
    setClipboard({ writeText });

    await expect(copyText('')).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('usa la Async Clipboard API cuando está disponible', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await expect(copyText('Hola')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('Hola');
  });

  it('recurre a execCommand si no hay Clipboard API, copia el texto y restaura el foco', async () => {
    Reflect.deleteProperty(navigator, 'clipboard');
    let copiedValue = '';
    const execCommand = vi.fn((command: string) => {
      copiedValue = document.querySelector('textarea')?.value ?? '';
      return command === 'copy';
    });
    setExecCommand(execCommand);
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    await expect(copyText('texto de prueba')).resolves.toBe(true);

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(copiedValue).toBe('texto de prueba');
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('recurre a execCommand si writeText rechaza', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denegado')) });
    const execCommand = vi.fn(() => true);
    setExecCommand(execCommand);

    await expect(copyText('texto')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });

  it('devuelve false si ambos métodos fallan', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denegado')) });
    setExecCommand(vi.fn(() => false));

    await expect(copyText('texto')).resolves.toBe(false);
  });

  it('devuelve false si no hay ningún método disponible', async () => {
    Reflect.deleteProperty(navigator, 'clipboard');
    Reflect.deleteProperty(document, 'execCommand');

    await expect(copyText('texto')).resolves.toBe(false);
  });
});
