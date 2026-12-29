import { useState } from 'react'
import { useDashboard } from '../../data/DashboardData.jsx'
import { number, signed } from '../../lib/format.js'
import { Card, CardHeader } from '../ui/Card.jsx'
import { Select } from '../ui/Select.jsx'
import { Trend } from '../ui/Trend.jsx'

const arc = 'M 20 130 A 110 110 0 0 1 240 130'

export function MembershipTarget() {
  const { targets, baselineMonth, year } = useDashboard()
  const [tier, setTier] = useState('all')
  const t = targets.find((x) => x.key === tier)
  const percent = `${t.percent.toFixed(1)}%`

  return (
    <Card aria-labelledby="target-title" className="flex flex-col">
      <CardHeader id="target-title" title="Membership Target" subtitle={`Progress to the ${year} goal`}>
        <Select label="Membership tier" value={tier} onChange={setTier} options={targets} />
      </CardHeader>
      <div className="my-auto" aria-live="polite">
        <div className="relative mx-auto max-w-72">
          <svg viewBox="0 0 260 142" role="img" aria-label={`${t.label}: ${percent} of target reached`} className="w-full">
            <path d={arc} fill="none" stroke="var(--color-raised)" strokeWidth="20" />
            <path d={arc} pathLength="100" className="gauge-fill" fill="none" stroke="var(--color-accent)" strokeWidth="20" strokeDasharray={`${Math.min(t.percent, 100)} 100`} />
          </svg>
          <p className="absolute inset-x-0 bottom-1 text-center text-4xl font-extrabold">{percent}</p>
        </div>
        <div className="mt-1 flex justify-between px-1 text-xs text-muted" aria-hidden="true">
          <span className="mx-auto flex w-full max-w-68 justify-between"><span>0%</span><span>100%</span></span>
        </div>
        <p className="mt-4 flex items-center justify-center gap-3 text-sm text-muted">
          <Trend down={t.gain < 0}>{signed(t.gain, 0)}</Trend> of target since {baselineMonth}
        </p>
      </div>
      <dl className="mt-6 grid grid-cols-2 divide-x divide-line border-t border-line pt-5 text-center">
        <div>
          <dt className="text-sm text-muted">Target</dt>
          <dd className="mt-1 text-xl font-bold">{number(t.target)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Current</dt>
          <dd className="mt-1 text-xl font-bold">{number(t.current)}</dd>
        </div>
      </dl>
    </Card>
  )
}
