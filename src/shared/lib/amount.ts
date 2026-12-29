/**
 * Amounts are counted in hundredths of the main unit, whatever the currency: 12550 is 125.50.
 * Six currencies (Bahrain, Jordan, Kuwait, Libya, Oman, Tunisia) have a third decimal. It travels
 * beside the hundredths as `thousandths`, the same amount counted in thousandths of the main unit,
 * so that an app version from before it, and every amount saved without one, keep their exact value.
 * Mirrors server/src/lib/amount.ts.
 */
const THREE_DECIMALS = ['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']

export const hasThreeDecimals = (currency: string) => THREE_DECIMALS.includes(currency)

/** Takes away what adding tenths leaves behind, such as 0.30000000000000004. */
export const tidy = (amount: number) => (Number.isInteger(amount) ? amount : Math.round(amount * 10) / 10)

export const sumOf = (amounts: number[]) => tidy(amounts.reduce((sum, amount) => sum + amount, 0))

/** Rounds down to the smallest coin of a currency. */
export const floorAmount = (amount: number, currency: string) =>
  hasThreeDecimals(currency) ? Math.floor(tidy(amount * 10)) / 10 : Math.floor(amount)

/** As the API sends and takes it. Whoever changes `amount` alone makes `thousandths` disagree, and it is then ignored. */
export interface WireAmount {
  amount: number
  thousandths?: number
}

const agrees = ({ amount, thousandths }: WireAmount) =>
  thousandths !== undefined && Math.floor(thousandths / 10) === amount

export const toWire = (amount: number): Required<WireAmount> => {
  const thousandths = Math.round(amount * 10)
  return { amount: Math.floor(thousandths / 10), thousandths }
}

export const fromWire = (wire: WireAmount): number => (agrees(wire) ? wire.thousandths! / 10 : wire.amount)
