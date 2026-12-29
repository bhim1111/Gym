import { useState } from 'react'
import { Ban, CalendarCheck, CircleCheck, Printer, Undo2 } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day } from '../../lib/format.js'
import { Button } from '../ui/Button.jsx'
import { Confirm, Modal } from '../ui/Modal.jsx'
import { PrintSheet } from '../ui/PrintSheet.jsx'
import { column, Records, RowButton } from '../ui/Records.jsx'
import { StepForm } from '../ui/StepForm.jsx'
import { METHODS } from './PaymentForm.jsx'

const LEVELS = [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']]
const STATUS = [['active', 'Active'], ['finished', 'Finished'], ['expired', 'Out of date'], ['cancelled', 'Cancelled']]
const labelOf = (options, key) => options.find(([k]) => k === key)?.[1] ?? ''

// One month later, less a day: 5 Jan gives 4 Feb. Short months end on their last day.
function monthFrom(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const end = new Date(Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) - 1))
  return end.toISOString().slice(0, 10)
}

function PtSheet({ pt: p = {}, onClose }) {
  const { money } = useSession()
  const date = (value) => (value ? day(value) : '')
  return (
    <PrintSheet
      title="Personal training form" number={p.receipt_number && `Receipt no. ${p.receipt_number}`} onClose={onClose}
      sections={[
        { title: 'Member', rows: [['Full name', p.member_name], ['Phone', p.member_phone], ['Goal', p.goal], ['Level', labelOf(LEVELS, p.level)], ['Injuries, conditions or medicine', p.member_health, true]] },
        { title: 'Training', rows: [['Trainer', p.trainer_name], ['Preferred time', p.preferred_time], ['Number of sessions', p.sessions], ['First day', date(p.starts_on)], ['Last day', date(p.ends_on)], ['Note', p.note]] },
        { title: 'Payment', rows: [['Amount', p.amount && money.full(p.amount)], ['Paid by', labelOf(METHODS, p.method)], ['Paid on', date(p.paid_on)]] },
      ]}
      declaration="I agree to the sessions, dates and price above. I will tell my trainer if my health changes. Unused sessions end on the last day shown."
      signatures={['Member, date', 'Trainer, date', 'For the gym, date']}
    />
  )
}

function PtForm({ record, onClose, onSaved, notify }) {
  const { today, money } = useSession()
  const [made, setMade] = useState(null)
  const [printing, setPrinting] = useState(false)
  if (made) {
    return (
      <Modal title="Personal training added" onClose={onClose}>
        <div className="flex gap-4">
          <CircleCheck size={32} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-up" />
          <div>
            <p className="text-lg font-bold">{made.member_name}</p>
            <p className="text-muted">{made.sessions} sessions with {made.trainer_name}, until {day(made.ends_on)}. Receipt {made.receipt_number}: {money.full(made.amount)}.</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button quiet onClick={() => setPrinting(true)}><Printer size={18} strokeWidth={1.75} aria-hidden="true" />Print form</Button>
          <Button onClick={onClose}>Done</Button>
        </div>
        {printing && <PtSheet pt={made} onClose={() => setPrinting(false)} />}
      </Modal>
    )
  }
  const isNew = !record
  const only = (...fields) => (isNew ? fields : [])
  const steps = [
    { title: 'Goal', fields: [
      ...only({ name: 'member', label: 'Member', type: 'member', required: true, full: true }),
      { name: 'goal', label: 'Goal', maxLength: 120, placeholder: 'Lose 5 kg' },
      { name: 'level', label: 'Level', type: 'select', options: LEVELS, required: true, value: 'beginner' },
    ] },
    { title: 'Trainer', fields: [
      { name: 'trainer', label: 'Trainer', type: 'select', from: 'trainers', required: true },
      ...only({ name: 'sessions', label: 'Number of sessions', type: 'number', min: 1, max: 200, required: true, value: 12 }, { name: 'starts_on', label: 'First day', type: 'date', required: true, value: today }),
      { name: 'ends_on', label: 'Last day', type: 'date', required: true, value: monthFrom(today) },
      { name: 'preferred_time', label: 'Preferred time', full: true, maxLength: 60, placeholder: '6 to 7 AM' },
      ...(isNew ? [] : [{ name: 'note', label: 'Note', full: true, maxLength: 200 }]),
    ] },
    ...(isNew ? [{ title: 'Payment', fields: [
      { name: 'amount', label: 'Total price (Rs)', type: 'number', min: 0, step: '0.01', required: true },
      { name: 'method', label: 'Paid by', type: 'select', options: METHODS, required: true, value: 'cash' },
      { name: 'note', label: 'Note', full: true, maxLength: 200 },
    ], note: (f) => Number(f.amount) > 0 && Number(f.sessions) > 0 && <p className="mt-4 text-sm text-muted">That is {money.full(Math.round(f.amount / f.sessions))} for each of {f.sessions} sessions.</p> }] : []),
  ]
  const save = async (data) => {
    if (isNew) { setMade(await api('pt/', { method: 'POST', data })); onSaved(); return }
    await api(`pt/${record.id}/`, { method: 'PATCH', data })
    notify('Changes saved.')
    onSaved()
    onClose()
  }
  return (
    <Modal title={isNew ? 'New personal training' : `Edit ${record.member_name}`} onClose={onClose}>
      <StepForm steps={steps} values={record} submitLabel={isNew ? 'Add and record payment' : 'Save changes'} onSubmit={save} onCancel={onClose} onField={(name, value) => (name === 'starts_on' && value && isNew ? { ends_on: monthFrom(value) } : undefined)} />
    </Modal>
  )
}

function Progress({ pt }) {
  const done = pt.session_days.length
  return (
    <div className="ml-auto w-32 md:ml-0">
      <span className="tabular-nums">{done} of {pt.sessions}</span>
      <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${(done / pt.sessions) * 100}%` }} /></div>
    </div>
  )
}

export function PersonalTraining({ notify, params }) {
  const { is, readOnly } = useSession()
  const desk = is('owner', 'manager', 'reception') && !readOnly
  const [printing, setPrinting] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const act = async (pt, action, text, reload) => {
    try { await api(`pt/${pt.id}/${action}/`, { method: 'POST' }); notify(text); reload() } catch (e) { notify(e.message) }
  }
  return (
    <>
      <Records
        path="pt" noun="Personal training" addLabel="New personal training" notify={notify} canWrite={desk} startOpen={params?.action === 'add'}
        initial={{ status: 'active' }} filters={[{ name: 'status', label: 'Show packages', all: 'All packages', options: STATUS }]}
        locked={(p) => p.status === 'cancelled'}
        form={(props) => <PtForm {...props} notify={notify} />}
        tools={desk && <Button quiet onClick={() => setPrinting({})}><Printer size={18} strokeWidth={1.75} aria-hidden="true" />Print blank form</Button>}
        columns={[
          column('Member', (p) => p.member_name), column('Trainer', (p) => p.trainer_name), column('Goal', (p) => p.goal || '–'), column('Time', (p) => p.preferred_time || '–'),
          column('Sessions done', (p) => <Progress pt={p} />), column('Last day', (p) => day(p.ends_on)), column('Status', (p) => labelOf(STATUS, p.status)),
        ]}
        actions={(p, reload) => (
          <>
            {!readOnly && p.status === 'active' && (
              <button type="button" aria-label={`Mark today's session of ${p.member_name}`} onClick={() => act(p, 'session', `Session marked for ${p.member_name}.`, reload)} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors hover:bg-raised">
                <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />Done today
              </button>
            )}
            {desk && p.status !== 'cancelled' && p.session_days.length > 0 && <RowButton icon={Undo2} label={`Undo last session of ${p.member_name}`} onClick={() => act(p, 'undo-session', 'The last session is removed.', reload)} />}
            {desk && <RowButton icon={Printer} label={`Print form of ${p.member_name}`} onClick={() => setPrinting(p)} />}
            {is('owner', 'manager') && !readOnly && p.status !== 'cancelled' && !p.session_days.length && <RowButton icon={Ban} label={`Cancel training of ${p.member_name}`} onClick={() => setCancelling({ p, reload })} />}
          </>
        )}
      />
      {printing && <PtSheet pt={printing} onClose={() => setPrinting(null)} />}
      {cancelling && (
        <Confirm
          title={`Cancel ${cancelling.p.member_name}'s training?`} confirmLabel="Cancel training" onClose={() => setCancelling(null)}
          body="The payment no longer counts as income. The app does not return any money: refund the member yourself."
          onConfirm={async () => { await api(`pt/${cancelling.p.id}/cancel/`, { method: 'POST' }); setCancelling(null); notify('The training is cancelled.'); cancelling.reload() }}
        />
      )}
    </>
  )
}
