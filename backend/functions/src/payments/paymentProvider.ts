import type { Pence } from '../domain/types'

/**
 * The boundary between us and the open banking provider (Plaid in the real project).
 * The shapes here are the "contract": see backend/contracts/*.schema.json.
 */
export interface CreatePaymentRequest {
  /** Our deposit id, sent to the provider as the payment reference. */
  depositId: string
  amountPence: Pence
  /** Deep link the customer is sent back to after their bank (e.g. mbdemo-dev://payment-return). */
  returnUrl?: string
}

export interface CreatePaymentResponse {
  providerPaymentId: string
  /** URL that opens the customer's bank to approve the payment. */
  authUrl: string
}

export interface ProviderContext {
  /** API base URL as seen by the customer's device (differs between host and Android emulator). */
  publicApiBase: string
  /** Mock bank page base URL as seen by the device. */
  bankBaseUrl: string
}

export interface PaymentProvider {
  createPayment(req: CreatePaymentRequest, ctx: ProviderContext): Promise<CreatePaymentResponse>
}

/** Webhook body the provider sends us when the customer finishes at their bank. */
export interface ProviderWebhookEvent {
  eventId: string
  providerPaymentId: string
  status: 'AUTHORISED' | 'REJECTED' | 'CANCELLED'
}

export const WEBHOOK_SIGNATURE_HEADER = 'x-mock-plaid-signature'
