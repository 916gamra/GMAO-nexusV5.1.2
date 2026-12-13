import { z } from 'zod';

/**
 * Strips ASCII control characters (NUL..US, DEL) while preserving normal Unicode/Arabic/French text.
 */
export function sanitizeIndustrialText(input: unknown): string {
  const raw = String(input ?? '');
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    cleaned += code < 32 || code === 127 ? ' ' : raw[i];
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export const ORDER_NATURE_VALUES = ['STOCK_PERMANENT', 'ACHAT_UNIQUE'] as const;
export type OrderNature = (typeof ORDER_NATURE_VALUES)[number];

export const MAX_ORDER_QUANTITY = 1_000_000;

export const DashboardPurchaseOrderSchema = z.object({
  ref: z
    .string()
    .transform(sanitizeIndustrialText)
    .pipe(
      z
        .string()
        .min(1, 'La référence article est obligatoire.')
        .max(60, 'La référence article ne doit pas dépasser 60 caractères.')
    ),
  designation: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(160, 'La désignation ne doit pas dépasser 160 caractères.')),
  quantite: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? Number.NaN : Number(v)),
    z
      .number()
      .finite('La quantité doit être un nombre valide.')
      .int('La quantité doit être un entier positif.')
      .min(1, 'La quantité demandée doit être strictement supérieure à 0.')
      .max(MAX_ORDER_QUANTITY, `La quantité maximale autorisée est ${MAX_ORDER_QUANTITY.toLocaleString('fr-FR')}.`)
  ),
  order_nature: z.enum(ORDER_NATURE_VALUES, {
    message: 'Nature de commande invalide (STOCK_PERMANENT ou ACHAT_UNIQUE requis).',
  }),
  code_bon: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(40, 'Le N° de commande ne doit pas dépasser 40 caractères.')),
  fournisseur: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(100, 'Le nom du fournisseur ne doit pas dépasser 100 caractères.')),
  technicien: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(100, 'Le nom du demandeur ne doit pas dépasser 100 caractères.')),
  id_zone: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(60)),
  id_machine_registered: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(60)),
  commentaire: z
    .string()
    .optional()
    .default('')
    .transform(sanitizeIndustrialText)
    .pipe(z.string().max(500, 'Les notes ne doivent pas dépasser 500 caractères.')),
});

export type ValidatedDashboardPurchaseOrder = z.infer<typeof DashboardPurchaseOrderSchema>;

export type PurchaseOrderValidationResult =
  | { ok: true; data: ValidatedDashboardPurchaseOrder; resolvedCodeBon: string; error?: undefined }
  | { ok: false; error: string; data?: undefined; resolvedCodeBon?: undefined };

/**
 * Pure domain validation boundary for Dashboard purchase orders.
 * Enforces Zod schema invariants, control-char sanitization, and uniqueness of `code_bon`.
 */
export function validateDashboardPurchaseOrder(
  rawInput: unknown,
  existingCodeBons: Iterable<string>
): PurchaseOrderValidationResult {
  const parsed = DashboardPurchaseOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue?.message || 'Données de commande invalides.',
    };
  }

  const resolvedCodeBon = parsed.data.code_bon || `CMD-${Date.now()}`;
  const normalizedBon = resolvedCodeBon.toUpperCase();

  for (const existing of existingCodeBons) {
    if (String(existing || '').trim().toUpperCase() === normalizedBon) {
      return {
        ok: false,
        error: `Le N° de commande "${resolvedCodeBon}" existe déjà dans le journal des mouvements.`,
      };
    }
  }

  return {
    ok: true,
    data: parsed.data,
    resolvedCodeBon,
  };
}
