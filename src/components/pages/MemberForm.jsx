import { useEffect, useState } from 'react'
import { CircleCheck, Printer } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day } from '../../lib/format.js'
import { Button } from '../ui/Button.jsx'
import { ErrorNote, Modal } from '../ui/Modal.jsx'
import { PrintSheet } from '../ui/PrintSheet.jsx'
import { StepForm } from '../ui/StepForm.jsx'
import { METHODS, MONTHS } from './PaymentForm.jsx'

const GENDERS = [['female', 'Female'], ['male', 'Male'], ['other', 'Other']]
const labelOf = (options, key) => options.find(([k]) => k === key)?.[1] ?? ''

/* Prints a member's form, or an empty one to fill in by hand. */
export function MemberSheet({ member: m = {}, onClose }) {
  const date = (value) => (value ? day(value) : '')
  return (
    <PrintSheet
      title="Membership form" number={m.id && `Member no. ${m.id}`} onClose={onClose}
      sections={[
        { title: 'Member', rows: [['Full name', m.name, true], ['Phone', m.phone], ['Email', m.email], ['Gender', labelOf(GENDERS, m.gender)], ['Date of birth', date(m.date_of_birth)], ['Address', m.address, true]] },
        { title: 'Health and emergency', rows: [['Emergency contact', m.emergency_name], ['Emergency phone', m.emergency_phone], ['Training goal', m.goal, true], ['Injuries, conditions or medicine', m.health_notes, true]] },
        { title: 'Membership', rows: [['Plan', m.plan_name], ['Joined on', date(m.joined_on)], ['Paid until', date(m.paid_until)], ['Payment method', '']].slice(0, m.id ? 3 : 4) },
      ]}
      declaration="The details above are correct. I will tell the gym if my health or contact details change."
      signatures={['Member, date', 'Parent or guardian if under 18, date', 'For the gym, date']}
    />
  )
}

const personal = [
  { name: 'name', label: 'Full name', required: true, full: true, maxLength: 120 },
  { name: 'phone', label: 'Phone', type: 'tel', maxLength: 30 },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'gender', label: 'Gender', type: 'select', options: GENDERS, blank: 'Not given' },
  { name: 'date_of_birth', label: 'Date of birth', type: 'date' },
  { name: 'address', label: 'Address', full: true, maxLength: 200, placeholder: 'Baneshwor, Kathmandu' },
]
const health = [
  { name: 'emergency_name', label: 'Emergency contact', maxLength: 120 },
  { name: 'emergency_phone', label: 'Emergency phone', type: 'tel', maxLength: 30 },
  { name: 'goal', label: 'Training goal', full: true, maxLength: 120, placeholder: 'Lose weight, build strength' },
  { name: 'health_notes', label: 'Injuries, conditions or medicine', type: 'textarea', rows: 3, full: true, help: 'Trainers can see this, so they can train the member safely.' },
]

export function MemberForm({ record, onClose, onSaved, notify }) {
  const { money, today } = useSession()
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState('')
  const [made, setMade] = useState(null)
  const [printing, setPrinting] = useState(false)
  useEffect(() => { api('plans/').then((r) => setPlans(r.results), (e) => setError(e.message)) }, [])

  if (made) {
    return (
      <Modal title="Member added" onClose={onClose}>
        <div className="flex gap-4">
          <CircleCheck size={32} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-up" />
          <div>
            <p className="text-lg font-bold">{made.name}</p>
            <p className="text-muted">{made.plan_name} plan. {made.paid_until ? `Paid until ${day(made.paid_until)}.` : 'Nothing paid yet.'}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button quiet onClick={() => setPrinting(true)}><Printer size={18} strokeWidth={1.75} aria-hidden="true" />Print form</Button>
          <Button onClick={onClose}>Done</Button>
        </div>
        {printing && <MemberSheet member={made} onClose={() => setPrinting(false)} />}
      </Modal>
    )
  }

  const title = record ? `Edit ${record.name}` : 'New membership'
  if (!plans) return <Modal title={title} onClose={onClose}><ErrorNote>{error}</ErrorNote>{!error && <p role="status" className="py-6 text-muted">Loading…</p>}</Modal>

  const total = (planId, months) => (Number(plans.find((p) => String(p.id) === String(planId))?.monthly_price ?? 0) * Number(months)).toFixed(2)
  const paying = (form) => Boolean(form.months)
  const membership = [
    { name: 'plan', label: 'Plan', type: 'select', options: plans.map((p) => [p.id, `${p.label}, ${money.full(p.monthly_price)} a month`]), required: true, full: true },
    { name: 'joined_on', label: 'Joined on', type: 'date', required: true, value: today },
    ...(record ? [] : [
      { name: 'months', label: 'Pays now for', type: 'select', options: MONTHS, blank: 'Not paying now', value: 1 },
      { name: 'method', label: 'Paid by', type: 'select', options: METHODS, required: true, value: 'cash', when: paying },
      { name: 'amount', label: 'Amount (Rs)', type: 'number', min: 0, step: '0.01', required: true, when: paying, help: 'Change it to give a discount.' },
    ]),
    { name: 'workout', label: 'Workout routine', type: 'select', from: 'workouts' },
    { name: 'diet', label: 'Diet chart', type: 'select', from: 'diets' },
    ...(record ? [{ name: 'notes', label: 'Notes', type: 'textarea', rows: 2, full: true }] : []),
  ]
  const save = async ({ months, method, amount, ...data }) => {
    if (record) {
      await api(`members/${record.id}/`, { method: 'PATCH', data })
      notify('Changes saved.')
      onSaved()
      onClose()
    } else {
      setMade(await api('members/', { method: 'POST', data: { ...data, first_payment: months ? { months, method, amount } : null } }))
      onSaved()
    }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <StepForm
        steps={[{ title: 'Personal', fields: personal }, { title: 'Health', fields: health }, { title: record ? 'Plan' : 'Plan and payment', fields: membership }]}
        values={record} submitLabel={record ? 'Save changes' : 'Add member'} onSubmit={save} onCancel={onClose}
        onField={(name, value, _, form) => {
          if (name === 'plan') return { amount: total(value, form.months || 1) }
          if (name === 'months' && value && form.plan) return { amount: total(form.plan, value) }
        }}
      />
    </Modal>
  )
}
