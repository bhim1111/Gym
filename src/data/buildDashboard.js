// Turns the raw figures (from Django, or the sample file) into what the cards show.
// Totals and percentages are calculated here once, so the cards cannot disagree.
import { Footprints, UserPlus, Users } from 'lucide-react'
import { slots, tiers } from './mockData.js'

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0)
const allTiers = (counts) => sum(tiers, (t) => counts[t.key] ?? 0)
const percentOf = (part, whole) => (whole ? (part / whole) * 100 : 0)
// null means there is no earlier figure to compare with.
const change = (now, before) => (before ? ((now - before) / before) * 100 : null)

const midday = (isoDate) => new Date(`${isoDate}T12:00:00`)
const format = (isoDate, options) => midday(isoDate).toLocaleDateString('en-GB', options).replace(',', '')

export function buildDashboard(raw) {
  const year = midday(raw.date).getFullYear()
  const current = raw.membership.findLast((m) => m.gold !== undefined || m.silver !== undefined || m.platinum !== undefined) ?? {}
  const currentTotal = allTiers(current)
  const attendance = slots.map((s) => ({ ...s, visits: raw.attendance[s.key] }))
  const visitors = sum(attendance, (a) => a.visits)

  const target = (key, label, now, before, goal) => ({
    key, label, current: now, target: goal,
    percent: percentOf(now, goal),
    gain: percentOf(now - before, goal), // percentage points since the baseline month
  })
  const perTier = tiers.map((t) =>
    target(t.key, t.label, current[t.key] ?? 0, raw.baseline.members[t.key] ?? 0, raw.targets[t.key] ?? 0))

  const reviews = sum(raw.ratings, (r) => r.count)

  return {
    year,
    today: format(raw.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^(\w+) /, '$1, '),
    membership: raw.membership,
    finance: raw.finance, // null when the role may not see money
    renewalsDue: raw.renewalsDue,
    attendance,
    visitors,
    kpis: [
      { title: 'Current Members', icon: Users, value: currentTotal, trend: change(currentTotal, raw.membersLastQuarter), period: 'vs last quarter' },
      { title: 'New Members', icon: UserPlus, value: raw.newMembers.current, trend: change(raw.newMembers.current, raw.newMembers.previous), period: `this year vs ${year - 1}` },
      { title: "Today's Visitors", icon: Footprints, value: visitors, trend: change(visitors, raw.visitorsLastWeek), period: `vs last ${format(raw.date, { weekday: 'long' })}` },
    ],
    baselineMonth: raw.baseline.label,
    targets: [
      target('all', 'All tiers', currentTotal, allTiers(raw.baseline.members), allTiers(raw.targets)),
      ...perTier,
    ],
    satisfaction: {
      reviews,
      average: reviews ? sum(raw.ratings, (r) => r.stars * r.count) / reviews : 0,
      ratings: raw.ratings.map((r) => ({ ...r, percent: Math.round(percentOf(r.count, reviews)) })),
    },
  }
}
