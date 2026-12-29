export const number = (n) => n.toLocaleString('en-IN')
export const signed = (n, digits = 1) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}%`

// Rupees in the Nepali style: Rs 3,50,000, or Rs 3.5L (lakh) and Rs 2.32Cr (crore) when short.
const rupees = { style: 'currency', currency: 'NPR', currencyDisplay: 'narrowSymbol' }
const whole = new Intl.NumberFormat('en-IN', { ...rupees, maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-IN', rupees)
const compact = new Intl.NumberFormat('en-IN', { ...rupees, notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 2 })
export const money = {
  full: (n) => (Number(n) % 1 ? exact : whole).format(n),
  short: (n) => compact.format(n),
}

// Plain dates have no time zone, so they are read as local midday to stay on the same day.
export const day = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'
export const moment = (iso, timeZone) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone })
