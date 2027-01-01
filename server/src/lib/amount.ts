/**
 * Amounts are counted in hundredths of the main unit, whatever the currency: 12550 is 125.50.
 * Six currencies have a third decimal. It is kept beside the hundredths as one digit (`mils`), so that
 * every amount saved without one, and every app version from before it, keeps its exact value.
 * In calculations an amount is one number, and a third decimal is a tenth of a hundredth: 1.255 is 125.5.
 *
 * Shared by the API and the web app.
 */
const THREE_DECIMALS = ['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']

export const hasThreeDecimals = (currency: string) => THREE_DECIMALS.includes(currency)

/** Takes away what adding tenths leaves behind, such as 0.30000000000000004. */
export const tidy = (amount: number) => (Number.isInteger(amount) ? amount : Math.round(amount * 10) / 10)

export const sumOf = (amounts: number[]) => tidy(amounts.reduce((sum, amount) => sum + amount, 0))

/** Rounds down to the smallest coin of a currency. */
export const floorAmount = (amount: number, currency: string) =>
  hasThreeDecimals(currency) ? Math.floor(tidy(amount * 10)) / 10 : Math.floor(amount)

/** Main units as entered, such as 1.255, to the nearest amount that the currency has. */
export const fromMajor = (value: number, currency: string) =>
  hasThreeDecimals(currency) ? Math.round(value * 1000) / 10 : Math.round(value * 100)

export const toMajor = (amount: number) => (Number.isInteger(amount) ? amount / 100 : Math.round(amount * 10) / 1000)

/** With as many decimals as the currency has. A third one that is there is never left out. */
export const majorText = (amount: number, currency: string) =>
  toMajor(amount).toFixed(hasThreeDecimals(currency) || !Number.isInteger(amount) ? 3 : 2)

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
