import { Component, inject } from '@angular/core';
import type { Product } from '../../core/models/product.model';
import { buildProductPublication, type ProductPublication } from '../../core/product-publication';
import { copyText } from '../../shared/ui/clipboard';
import { MODAL_DATA } from '../../shared/ui/modal';
import { showToast } from '../../shared/ui/swal';

/**
 * Diálogo «Anuncio para Revolico»: muestra título, precio y descripción del
 * producto en campos de solo lectura y permite copiar cada uno al portapapeles.
 * El encabezado y el botón de cerrar los pone `<ui-modal-host>`.
 */
@Component({
  selector: 'app-product-publication-dialog',
  template: `
    <div class="publication">
      <p class="publication-intro">
        Copia cada campo y selecciona USD en Revolico. La publicación es manual.
      </p>

      <div class="field">
        <label class="field-label" for="publication-title">Título</label>
        <textarea
          class="input"
          id="publication-title"
          rows="3"
          readonly
          [value]="publication.title"
        ></textarea>
        <button type="button" class="btn btn-primary btn-block" (click)="copyTitle()">
          Copiar título
        </button>
      </div>

      <div class="field">
        <label class="field-label" for="publication-price">Precio (USD)</label>
        <input
          class="input"
          id="publication-price"
          type="text"
          readonly
          [value]="publication.price"
        />
        <button type="button" class="btn btn-primary btn-block" (click)="copyPrice()">
          Copiar precio (usd)
        </button>
      </div>

      <div class="field">
        <label class="field-label" for="publication-description">Descripción</label>
        <textarea
          class="input"
          id="publication-description"
          rows="5"
          readonly
          [value]="publication.description"
        ></textarea>
        <button
          type="button"
          class="btn btn-primary btn-block"
          [disabled]="!publication.description"
          (click)="copyDescription()"
        >
          Copiar descripción
        </button>
      </div>
    </div>
  `,
  styles: `
    .publication {
      display: flex;
      flex-direction: column;
      gap: var(--space-md);
      padding-top: var(--space-xs);
    }
    .publication-intro {
      margin: 0;
      color: var(--color-muted);
      font-size: var(--text-sm);
      line-height: 1.45;
    }
    .publication .field {
      gap: var(--space-xs);
    }
  `,
})
export class ProductPublicationDialogComponent {
  private readonly data = inject<{ product: Product } | null>(MODAL_DATA);

  readonly publication: ProductPublication = this.data
    ? buildProductPublication(this.data.product)
    : { title: '', price: '', description: '' };

  async copyTitle(): Promise<void> {
    await this.copy(this.publication.title, 'Título copiado');
  }

  async copyPrice(): Promise<void> {
    await this.copy(this.publication.price, 'Precio copiado');
  }

  async copyDescription(): Promise<void> {
    await this.copy(this.publication.description, 'Descripción copiada');
  }

  private async copy(text: string, successMessage: string): Promise<void> {
    const copied = await copyText(text);
    if (copied) {
      showToast('success', successMessage, 3000);
    } else {
      showToast('error', 'No se pudo copiar al portapapeles', 4000);
    }
  }
}
