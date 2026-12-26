/**
 * Modelo de producto y mapeo puro snake_case (Postgres) ↔ camelCase (app).
 * Incluye validaciones puras reutilizables (testeables sin Angular).
 */

export type ProductStatus = 'draft' | 'published' | 'paused';
export type CommissionType = 'percent' | 'fixed';

/** Máximo de imágenes por producto (bucket privado `product-images`). */
export const MAX_PRODUCT_IMAGES = 6;

export const PRODUCT_STATUSES: { value: ProductStatus; label: string }[] = [
  { value: 'draft', label: 'Borrador' },
  { value: 'published', label: 'Publicado' },
  { value: 'paused', label: 'Pausado' },
];

export interface Product {
  id: string;
  sku: string;
  name: string;
  description?: string;
  /** Paths dentro del bucket `product-images` (NO son URLs públicas). */
  images: string[];
  price: number;
  supplierId?: string;
  supplierCost?: number;
  commissionType: CommissionType;
  commissionValue: number;
  stock?: number;
  status: ProductStatus;
  channelIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** Datos editables de un producto (sin id, SKU, imágenes ni timestamps). */
export interface ProductInput {
  name: string;
  description?: string;
  price: number;
  supplierId?: string;
  supplierCost?: number;
  commissionType: CommissionType;
  commissionValue: number;
  stock?: number;
  status: ProductStatus;
  /** Canales de venta; el servicio sincroniza `product_channels`. */
  channelIds: string[];
}

/** Resultado del diálogo de formulario: input + cambios de imágenes. */
export interface ProductFormResult {
  input: ProductInput;
  newFiles: File[];
  removedImagePaths: string[];
}

/** Fila cruda de la tabla `products` (snake_case, nullables de Postgres). */
export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  images: string[] | null;
  price: number | string;
  supplier_id: string | null;
  supplier_cost: number | string | null;
  commission_type: CommissionType;
  commission_value: number | string;
  stock: number | null;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

/** Payload de escritura hacia la tabla `products` (todos opcionales). */
export type ProductWriteRow = {
  [K in keyof ProductRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]?:
    | ProductRow[K]
    | undefined;
};

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

const toNumber = (v: number | string | null): number | undefined =>
  v === null ? undefined : Number(v);

/** Mapea una fila de Supabase a la entidad de dominio. Función pura. */
export function mapProduct(row: ProductRow, channelIds: string[] = []): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: EMPTY_TO_UNDEFINED(row.description),
    images: row.images ?? [],
    price: Number(row.price),
    supplierId: EMPTY_TO_UNDEFINED(row.supplier_id),
    supplierCost: toNumber(row.supplier_cost),
    commissionType: row.commission_type,
    commissionValue: Number(row.commission_value),
    stock: row.stock ?? undefined,
    status: row.status,
    channelIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Convierte input de dominio al payload snake_case para insert/update.
 * No incluye `sku`: lo genera la base de datos al crear y no se modifica al editar.
 */
export function toProductRow(input: ProductInput): ProductWriteRow {
  return {
    name: input.name,
    description: input.description ?? null,
    price: input.price,
    supplier_id: input.supplierId ?? null,
    supplier_cost: input.supplierCost ?? null,
    commission_type: input.commissionType,
    commission_value: input.commissionValue,
    stock: input.stock ?? null,
    status: input.status,
  };
}

/** Etiqueta legible de la comisión: "15%" o "$5". Función pura. */
export function commissionLabel(product: {
  commissionType: CommissionType;
  commissionValue: number;
}): string {
  const value = Number(product.commissionValue.toFixed(2));
  return product.commissionType === 'percent' ? `${value}%` : `$${value}`;
}

/**
 * Valida el tipo y valor de comisión. Devuelve mensaje de error o null.
 * Reglas: commission_value siempre >= 0 (constraint de Postgres).
 */
export function validateCommission(
  commissionType: CommissionType,
  commissionValue: number,
): string | null {
  if (Number.isNaN(commissionValue)) return 'Ingresa un valor de comisión válido';
  if (commissionValue < 0) return 'La comisión no puede ser negativa';
  if (commissionType === 'percent' && commissionValue > 100) {
    return 'El porcentaje no puede superar 100%';
  }
  return null;
}

/** Forma mínima de un archivo para validaciones puras (testeable). */
export interface ImageFileLike {
  name: string;
  type: string;
}

export function isImageFile(file: ImageFileLike): boolean {
  return file.type.startsWith('image/');
}

/**
 * Valida una selección de imágenes nuevas contra las ya existentes.
 * `existingCount` = imágenes que quedarán tras aplicar removidas/seleccionadas.
 * Devuelve mensaje de error o null si es válida.
 */
export function validateImageFiles(
  files: ImageFileLike[],
  existingCount = 0,
): string | null {
  if (existingCount + files.length > MAX_PRODUCT_IMAGES) {
    return `Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto`;
  }
  if (files.some((f) => !isImageFile(f))) {
    return 'Solo se permiten archivos de imagen';
  }
  return null;
}
