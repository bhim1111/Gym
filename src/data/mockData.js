// Brand, navigation and chart styling, plus the sample figures used when the page
// is opened without Django. Live figures come from /api/dashboard/.
import {
  LayoutDashboard, Users, Dumbbell, CreditCard, Package, IdCard, ChartColumn, Settings,
} from 'lucide-react'

export const brand = { name: 'ROWX Fitness', suffix: 'Gym management' }

const EVERYONE = ['owner', 'manager', 'reception', 'trainer']

// Django enforces the same roles. Hiding a page here only tidies the menu.
export const navItems = [
  { label: 'Dashboard', icon: LayoutDashboard, roles: EVERYONE },
  { label: 'Members', icon: Users, roles: EVERYONE },
  { label: 'Training', icon: Dumbbell, roles: EVERYONE },
  { label: 'Billing', icon: CreditCard, roles: ['owner', 'manager', 'reception'] },
  { label: 'Inventory', icon: Package, roles: ['owner', 'manager', 'reception'] },
  { label: 'HR & Payroll', icon: IdCard, roles: ['owner', 'manager'] },
  { label: 'Reports', icon: ChartColumn, roles: ['owner', 'manager'] },
  { label: 'Settings', icon: Settings, roles: EVERYONE },
]

export const heroSlides = (renewals) => [
  {
    headline: renewals ? `${renewals} ${renewals === 1 ? 'renewal is' : 'renewals are'} due this week` : 'No renewals are due this week',
    body: 'Speak to members while they are still training.',
    cta: 'Review Renewals', page: 'Members', params: { status: 'due' },
  },
  { headline: 'Fill your classes early', body: 'See which batches still have places before the next busy week.', cta: 'Plan Batches', page: 'Training' },
]

export const sampleAlerts = [
  { id: 'due', title: '36 memberships are due for renewal this week', page: 'Members' },
  { id: 'batch', title: 'Evening Burn is full', page: 'Training' },
]

export const sampleSession = {
  user: { name: 'Maya Torres', role: 'owner', roleLabel: 'Super Admin' },
  gym: { name: 'ROWX Fitness', tagline: 'Nepal', timezone: 'Asia/Kathmandu' },
  today: '2026-12-29',
  readOnly: false,
  subscription: { plan: 'Basic', daysLeft: 21 },
}

// Check-in time slots. The hours match SLOTS in backend/gym/stats.py.
export const slots = [
  { key: 'early', slot: 'Early morning', hours: '5–8 AM', color: 'var(--color-chart-pink)', ink: '#1a1b1f' },
  { key: 'morning', slot: 'Morning', hours: '8–11 AM', color: 'var(--color-chart-yellow)', ink: '#1a1b1f' },
  { key: 'midday', slot: 'Midday', hours: '11 AM–2 PM', color: 'var(--color-chart-blue)', edge: 'var(--color-chart-blue-edge)', ink: '#ffffff' },
  { key: 'afternoon', slot: 'Afternoon', hours: '2–5 PM', color: 'var(--color-chart-green)', ink: '#1a1b1f' },
  { key: 'evening', slot: 'Evening', hours: '5–9 PM', color: 'var(--color-chart-orange)', ink: '#1a1b1f' },
]

// Colour and dash both identify a tier, so colour is never the only cue.
export const tiers = [
  { key: 'gold', label: 'Gold', color: 'var(--color-chart-yellow)', dash: undefined },
  { key: 'silver', label: 'Silver', color: 'var(--color-chart-pink)', dash: '8 5' },
  { key: 'platinum', label: 'Platinum', color: 'var(--color-chart-orange)', dash: '2 5' },
]

export const financeSeries = [
  { key: 'income', label: 'Income', color: 'var(--color-chart-orange)' },
  { key: 'expense', label: 'Expense', color: 'var(--color-chart-pink)' },
]

// Same shape as the Django response.
export const sampleData = {
  renewalsDue: 36,
  date: '2026-12-29',
  targets: { gold: 2600, silver: 3600, platinum: 1600 },
  membership: [
    { month: 'Jan', silver: 2210, platinum: 920, gold: 1640 },
    { month: 'Feb', silver: 2260, platinum: 940, gold: 1690 },
    { month: 'Mar', silver: 2330, platinum: 965, gold: 1660 },
    { month: 'Apr', silver: 2300, platinum: 990, gold: 1735 },
    { month: 'May', silver: 2330, platinum: 1000, gold: 1770 },
    { month: 'Jun', silver: 2355, platinum: 1005, gold: 1750 },
    { month: 'Jul', silver: 2380, platinum: 1040, gold: 1800 },
    { month: 'Aug', silver: 2405, platinum: 1080, gold: 1875 },
    { month: 'Sep', silver: 2440, platinum: 1104, gold: 1890 },
    { month: 'Oct', silver: 2500, platinum: 1130, gold: 1940 },
    { month: 'Nov', silver: 2580, platinum: 1165, gold: 1985 },
    { month: 'Dec', silver: 2640, platinum: 1200, gold: 2050 },
  ],
  membersLastQuarter: 5434,
  baseline: { label: 'June', members: { silver: 2355, platinum: 1005, gold: 1750 } },
  newMembers: { current: 2000, previous: 1784 },
  attendance: { early: 120, morning: 85, midday: 65, afternoon: 70, evening: 160 },
  visitorsLastWeek: 475,
  finance: [
    { month: 'Jan', income: 18525000, expense: 13440000 },
    { month: 'Feb', income: 18990000, expense: 13160000 },
    { month: 'Mar', income: 19220000, expense: 13680000 },
    { month: 'Apr', income: 19620000, expense: 13560000 },
    { month: 'May', income: 19905000, expense: 14080000 },
    { month: 'Jun', income: 19922500, expense: 13880000 },
    { month: 'Jul', income: 20430000, expense: 14480000 },
    { month: 'Aug', income: 21072500, expense: 14760000 },
    { month: 'Sep', income: 21388000, expense: 14320000 },
    { month: 'Oct', income: 21920000, expense: 15040000 },
    { month: 'Nov', income: 22545000, expense: 15400000 },
    { month: 'Dec', income: 23200000, expense: 16080000 },
  ],
  ratings: [
    { stars: 5, count: 660 },
    { stars: 4, count: 324 },
    { stars: 3, count: 132 },
    { stars: 2, count: 48 },
    { stars: 1, count: 36 },
  ],
}
