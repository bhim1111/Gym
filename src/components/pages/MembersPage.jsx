import { useEffect, useState } from 'react'
import { CircleCheck, CircleSlash, Clock, CreditCard, Download, History, LogIn, RotateCcw, TriangleAlert, UserX } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day, moment } from '../../lib/format.js'
import { Confirm, ErrorNote, Modal } from '../ui/Modal.jsx'
import { column, PageTitle, Records, RowButton } from '../ui/Records.jsx'
import { PaymentForm } from './PaymentForm.jsx'

const STATUS = {
  active: ['Active', CircleCheck, 'text-up'],
  due: ['Due soon', Clock, 'text-chart-yellow'],
  overdue: ['Overdue', TriangleAlert, 'text-chart-pink'],
  left: ['Ended', CircleSlash, 'text-muted'],
}

function Status({ value }) {
  const [label, Icon, color] = STATUS[value]
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${color}`}><Icon size={16} strokeWidth={2} aria-hidden="true" />{label}</span>
}

const fields = (record) => [
  { name: 'name', label: 'Full name', required: true, full: true, maxLength: 120 },
  { name: 'phone', label: 'Phone', type: 'tel', maxLength: 30 },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'plan', label: 'Plan', type: 'select', from: 'plans', required: true },
  { name: 'joined_on', label: 'Joined on', type: 'date', required: Boolean(record), omitEmpty: true, help: record ? undefined : 'Empty means today.' },
  { name: 'workout', label: 'Workout routine', type: 'select', from: 'workouts' },
  { name: 'diet', label: 'Diet chart', type: 'select', from: 'diets' },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, full: true },
]

function MemberHistory({ member, onClose }) {
  const { money, gym } = useSession()
  const [state, setState] = useState({})
  useEffect(() => {
    api(`members/${member.id}/history/`).then((data) => setState({ data }), (e) => setState({ error: e.message }))
  }, [member.id])
  const { data, error } = state
  const block = (title, items, empty) => (
    <section className="mt-5">
      <h3 className="mb-1 font-bold">{title}</h3>
      {items.length ? <ul className="divide-y divide-line/50 text-sm">{items}</ul> : <p className="text-sm text-muted">{empty}</p>}
    </section>
  )
  return (
    <Modal title={member.name} onClose={onClose}>
      <p className="text-sm text-muted">{member.plan_name} member since {day(member.joined_on)}. Paid until {day(member.paid_until)}.</p>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <p role="status" className="py-6 text-muted">Loading…</p>}
      {data && (
        <>
          {data.payments && block('Recent payments', data.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-4 py-2">
              <span>Invoice {p.invoice_number}, {day(p.paid_on)}{p.voided_at && ' (void)'}</span><strong>{money.full(p.amount)}</strong>
            </li>
          )), 'No payments yet.')}
          {block('Recent visits', data.visits.map((v) => <li key={v} className="py-2">{moment(v, gym.timezone)}</li>), 'No visits yet.')}
          {block('Batches', data.batches.map((b) => <li key={b} className="py-2">{b}</li>), 'Not in a batch.')}
        </>
      )}
    </Modal>
  )
}

export function MembersPage({ notify, params }) {
  const { is, readOnly } = useSession()
  const [dialog, setDialog] = useState(null)
  const desk = is('owner', 'manager', 'reception') && !readOnly
  const close = () => setDialog(null)

  const act = async (member, action, message, reload) => {
    await api(`members/${member.id}/${action}/`, { method: 'POST' })
    close()
    notify(message)
    reload()
  }
  const checkIn = (m, reload) => act(m, 'check-in', `${m.name} is checked in.`, reload).catch((e) => notify(e.message))

  return (
    <>
      <PageTitle title="Members" text="Everyone who trains here, and who still has to pay.">
        {is('owner', 'manager') && (
          <a href="/api/export/members/" download className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-5 text-sm font-bold transition-colors hover:bg-raised">
            <Download size={18} strokeWidth={1.75} aria-hidden="true" />Export
          </a>
        )}
      </PageTitle>
      <Records
        path="members"
        noun="Member"
        addLabel="Add member"
        notify={notify}
        canWrite={desk}
        initial={{ status: params.status ?? 'current', search: params.search ?? '' }}
        filters={[{ name: 'status', label: 'Status', all: 'All members', options: [['current', 'Current'], ['active', 'Active'], ['due', 'Due soon'], ['overdue', 'Overdue'], ['left', 'Ended']] }]}
        fields={fields}
        columns={[
          column('Name', (m) => m.name),
          column('Contact', (m) => <span className="break-all">{m.phone || m.email || '–'}</span>),
          column('Plan', (m) => m.plan_name),
          column('Joined', (m) => day(m.joined_on)),
          column('Paid until', (m) => day(m.paid_until)),
          column('Status', (m) => <Status value={m.status} />),
        ]}
        actions={(m, reload) => (
          <>
            {desk && m.status !== 'left' && <RowButton icon={LogIn} label={`Check in ${m.name}`} onClick={() => checkIn(m, reload)} />}
            {desk && m.status !== 'left' && <RowButton icon={CreditCard} label={`Take payment from ${m.name}`} onClick={() => setDialog({ kind: 'pay', member: m, reload })} />}
            <RowButton icon={History} label={`History of ${m.name}`} onClick={() => setDialog({ kind: 'history', member: m })} />
            {desk && (m.status === 'left'
              ? <RowButton icon={RotateCcw} label={`Reactivate ${m.name}`} onClick={() => act(m, 'reactivate', `${m.name} is active again.`, reload).catch((e) => notify(e.message))} />
              : <RowButton icon={UserX} label={`End membership of ${m.name}`} onClick={() => setDialog({ kind: 'end', member: m, reload })} />)}
          </>
        )}
      />
      {dialog?.kind === 'pay' && <PaymentForm member={dialog.member} onClose={close} onDone={(text) => { close(); notify(text); dialog.reload() }} />}
      {dialog?.kind === 'history' && <MemberHistory member={dialog.member} onClose={close} />}
      {dialog?.kind === 'end' && (
        <Confirm
          title={`End ${dialog.member.name}'s membership?`}
          body="They leave their batches from today. Payments and visits are kept, and you can reactivate them later."
          confirmLabel="End membership"
          onConfirm={() => act(dialog.member, 'end', `${dialog.member.name}'s membership has ended.`, dialog.reload)}
          onClose={close}
        />
      )}
    </>
  )
}
