import {
  TemplatePurchaseInputSchema,
  TemplatePurchaseDataSchema,
  coinEnvelope,
} from '@/services/contracts/index';
import { failure, type ApiFailure } from '@/services/api/index';
import type { CreatorSession } from '@/services/creator-session/index';
import type { TemplateItem } from './client';

export type TemplatePurchase = ReturnType<typeof TemplatePurchaseDataSchema.parse>;
const responseSchema = coinEnvelope(TemplatePurchaseDataSchema);

/** Euro cents as the shop shows them, e.g. '799' → '€7.99'. */
export function euroAmount(amountMinor: string) {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(
    Number(amountMinor) / 100,
  );
}

/** True when a look can be bought by card right now (Stripe test mode only). */
export function cashPurchasable(item: TemplateItem) {
  return Boolean(item.cashPrice) && item.available && item.ownershipState === 'not_owned';
}

/**
 * Opens (or reuses) a Stripe test-mode checkout for one look at its current cash price.
 * The backend decides ownership; this only reports what it returned.
 */
export async function openTemplatePurchase(
  session: CreatorSession,
  item: TemplateItem,
): Promise<{ kind: 'data'; purchase: TemplatePurchase } | ApiFailure> {
  if (!item.cashPrice) return failure('protocol', 'NOT_FOR_SALE');
  const input = TemplatePurchaseInputSchema.parse({
    cashRevision: item.cashPrice.revision,
    amountMinor: item.cashPrice.amountMinor,
    currency: 'EUR',
    confirmation: { templateId: item.id },
  });
  const result = await session
    .request({
      path: '/api/templates/' + item.id + '/purchases',
      method: 'POST',
      body: input,
      idempotencyKey: crypto.randomUUID(),
      schema: responseSchema,
      success: [200],
    })
    .catch(() => failure('network', 'PURCHASE_RESULT_UNKNOWN'));
  if (result.kind !== 'data')
    return result.kind === 'error' ? result : failure('protocol', 'UNEXPECTED_PURCHASE_RESPONSE');
  const purchase = result.data.data;
  if (purchase.templateId !== item.id) return failure('protocol', 'PURCHASE_RESPONSE_MISMATCH');
  return { kind: 'data', purchase };
}

/** Reads a purchase; the backend asks Stripe and settles it when the checkout finished. */
export async function readTemplatePurchase(
  session: CreatorSession,
  purchaseId: string,
  signal?: AbortSignal,
): Promise<TemplatePurchase> {
  const result = await session.request({
    path: '/api/template-purchases/' + encodeURIComponent(purchaseId),
    schema: responseSchema,
    success: [200],
    signal,
  });
  if (result.kind !== 'data') throw new Error('The payment could not be checked.');
  return result.data.data;
}
