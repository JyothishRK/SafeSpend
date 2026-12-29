import type { PaymentMethod } from '@/types'

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'netbanking', label: 'Net banking' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'other', label: 'Other' },
]

/** Before anything was entered. UPI is a payment system of India. */
export const defaultPaymentMethod = (currency: string): PaymentMethod => (currency === 'INR' ? 'upi' : 'card')

export const paymentLabel = (v: string) =>
  PAYMENT_METHODS.find((p) => p.value === v)?.label ?? 'Other'
