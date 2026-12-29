import { useState } from 'react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { moment, number } from '../../lib/format.js'
import { Card } from '../ui/Card.jsx'
import { Form } from '../ui/Form.jsx'
import { column, PageTitle, Records } from '../ui/Records.jsx'
import { Tabs } from '../ui/Tabs.jsx'

const ROLES = [['owner', 'Owner'], ['manager', 'Manager'], ['reception', 'Reception'], ['trainer', 'Trainer']]
const TIERS = [['gold', 'Gold'], ['silver', 'Silver'], ['platinum', 'Platinum']]
const zones = Intl.supportedValuesOf?.('timeZone') ?? []

const staffFields = (record) => [
  { name: 'name', label: 'Full name', required: true, full: true },
  { name: 'email', label: 'Email', type: 'email', required: true, help: 'Used to sign in.' },
  { name: 'role', label: 'Role', type: 'select', options: ROLES, required: true, value: 'reception' },
  { name: 'password', label: record ? 'New password' : 'First password', type: 'password', autoComplete: 'new-password', required: !record, omitEmpty: true, help: record ? 'Leave empty to keep the current one.' : 'At least 8 characters.' },
  ...(record ? [{ name: 'is_active', label: 'Access', type: 'select', required: true, options: [['true', 'Can sign in'], ['false', 'Switched off']] }] : []),
]

export function SettingsPage({ notify }) {
  const { gym, is, readOnly, refresh, money } = useSession()
  const owner = is('owner')
  const tabs = [...(owner ? ['Gym', 'Plans', 'Logins'] : []), ...(is('owner', 'manager') ? ['Activity'] : []), 'Password']
  const [tab, setTab] = useState(tabs[0])
  const [round, setRound] = useState(0)
  // The signed-in gym may keep an older zone name that this browser does not list.
  const zoneOptions = [...new Set([gym.timezone, ...zones])].sort().map((z) => [z, z.replaceAll('_', ' ')])

  return (
    <>
      <PageTitle title="Settings" />
      <Tabs label="Settings section" tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'Gym' && (
        <Card className="max-w-2xl">
          <Form
            values={gym}
            submitLabel="Save changes"
            fields={[
              { name: 'name', label: 'Gym name', required: true }, { name: 'tagline', label: 'Tagline' },
              { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' },
              { name: 'address', label: 'Address', full: true },
              { name: 'timezone', label: 'Time zone', type: 'select', options: zoneOptions, required: true },
            ]}
            onSubmit={async (data) => { await api('gym/', { method: 'PATCH', data }); notify('Changes saved.'); refresh() }}
          />
        </Card>
      )}
      {tab === 'Plans' && (
        <Records
          key="plans" path="plans" noun="Plan" addLabel="Add plan" searchable={false} notify={notify} canWrite={!readOnly} canDelete={!readOnly}
          fields={[
            { name: 'tier', label: 'Tier', type: 'select', options: TIERS, required: true },
            { name: 'monthly_price', label: 'Price per month (Rs)', type: 'number', min: 0, step: '0.01', required: true },
            { name: 'target_members', label: 'Member goal for the year', type: 'number', min: 0, required: true, full: true },
          ]}
          columns={[column('Tier', (p) => p.label), column('Price per month', (p) => money.full(p.monthly_price), { end: true }), column('Member goal', (p) => number(p.target_members), { end: true })]}
        />
      )}
      {tab === 'Logins' && (
        <Records
          key="staff" path="staff" noun="Login" addLabel="Add login" searchable={false} notify={notify} canWrite={!readOnly} fields={staffFields}
          columns={[column('Name', (p) => p.name), column('Email', (p) => p.email), column('Role', (p) => ROLES.find(([k]) => k === p.role)[1]), column('Access', (p) => (p.is_active ? 'Can sign in' : 'Switched off'))]}
        />
      )}
      {tab === 'Activity' && (
        <Records
          key="audit" path="audit" noun="Activity" notify={notify}
          columns={[column('Action', (a) => a.action), column('Record', (a) => a.target), column('By', (a) => a.user), column('When', (a) => moment(a.created_at, gym.timezone))]}
        />
      )}
      {tab === 'Password' && (
        <Card className="max-w-xl">
          <Form
            key={round}
            submitLabel="Change password"
            fields={[
              { name: 'current_password', label: 'Current password', type: 'password', autoComplete: 'current-password', required: true, full: true },
              { name: 'new_password', label: 'New password', type: 'password', autoComplete: 'new-password', required: true, full: true, help: 'At least 8 characters.' },
            ]}
            onSubmit={async (data) => { await api('password/', { method: 'POST', data }); notify('Your password is changed.'); setRound((n) => n + 1) }}
          />
        </Card>
      )}
    </>
  )
}
