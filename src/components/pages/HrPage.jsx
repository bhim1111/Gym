import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, Eye, Plus, X } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day, number } from '../../lib/format.js'
import { Button } from '../ui/Button.jsx'
import { Card } from '../ui/Card.jsx'
import { Form, inputClass } from '../ui/Form.jsx'
import { Confirm, ErrorNote, Modal } from '../ui/Modal.jsx'
import { column, PageTitle, Records, RowButton } from '../ui/Records.jsx'
import { Tabs } from '../ui/Tabs.jsx'

const JOBS = [['trainer', 'Trainer'], ['manager', 'Manager'], ['reception', 'Reception'], ['cleaner', 'Cleaner'], ['other', 'Other']]
const LEAVE_KINDS = [['paid', 'Paid leave'], ['sick', 'Sick leave (paid)'], ['unpaid', 'Unpaid leave']]
const LEAVE_STATUS = [['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected']]
const MARKS = [['present', 'Present'], ['half', 'Half day'], ['absent', 'Absent']]
const labelOf = (options, key) => options.find(([k]) => k === key)?.[1] ?? '–'
const monthName = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

function Employees({ notify, canWrite }) {
  const { money, today } = useSession()
  return (
    <Records
      path="employees" noun="Employee" addLabel="Add employee" notify={notify} canWrite={canWrite} canDelete={canWrite}
      initial={{ status: 'current' }}
      filters={[{ name: 'status', label: 'Show employees', all: 'Everyone', options: [['current', 'Working here'], ['left', 'Left']] }]}
      fields={(record) => [
        { name: 'name', label: 'Full name', required: true, full: true },
        { name: 'job', label: 'Job', type: 'select', options: JOBS, required: true, value: 'trainer' },
        { name: 'speciality', label: 'Speciality', placeholder: 'Yoga, boxing' },
        { name: 'monthly_salary', label: 'Salary per month (Rs)', type: 'number', min: 0, step: '0.01', required: true },
        { name: 'phone', label: 'Phone', type: 'tel' },
        { name: 'email', label: 'Email', type: 'email' },
        { name: 'joined_on', label: 'First day', type: 'date', value: record ? '' : today },
        ...(record ? [{ name: 'left_on', label: 'Last day', type: 'date', full: true, help: 'Fill in only when they stop working here.' }] : []),
      ]}
      columns={[
        column('Name', (e) => e.name), column('Job', (e) => labelOf(JOBS, e.job)), column('Phone', (e) => e.phone || '–'),
        column('First day', (e) => day(e.joined_on)), column('Last day', (e) => day(e.left_on)),
        column('Salary per month', (e) => money.full(e.monthly_salary), { end: true }),
      ]}
    />
  )
}

function AttendanceSheet({ canWrite }) {
  const { today } = useSession()
  const [date, setDate] = useState(today)
  const [sheet, setSheet] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!date) return
    const stop = new AbortController()
    setSheet(null)
    setError('')
    api(`attendance/?day=${date}`, { signal: stop.signal }).then(setSheet, (e) => e.name !== 'AbortError' && setError(e.message))
    return () => stop.abort()
  }, [date])

  const mark = async (employees, status) => {
    setError('')
    try { setSheet(await api('attendance/', { method: 'POST', data: { day: date, employees, status } })) } catch (e) { setError(e.fields?.employees ?? e.message) }
  }
  const waiting = sheet?.filter((p) => !p.status && !p.leave) ?? []

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <label className="text-sm font-semibold">Day
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={`${inputClass} mt-1.5 block font-normal`} />
        </label>
        {canWrite && waiting.length > 0 && (
          <Button onClick={() => mark(waiting.map((p) => p.id), 'present')}><Check size={18} strokeWidth={2} aria-hidden="true" />Mark the rest present</Button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <p role="status" className="mb-2 text-sm text-muted">{!sheet ? (error ? '' : 'Loading…') : !sheet.length ? 'Nobody worked here on this day.' : waiting.length ? `${waiting.length} not marked yet` : 'Everyone is marked.'}</p>
      <ul className="divide-y divide-line/50">
        {sheet?.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
            <div>
              <p className="font-semibold">{p.name}</p>
              <p className="text-sm text-muted">{p.job}{p.leave && `, on ${labelOf(LEAVE_KINDS, p.leave).toLowerCase()}`}</p>
            </div>
            <div role="group" aria-label={`Attendance of ${p.name}`} className="flex gap-2">
              {MARKS.map(([key, label]) => (
                <button
                  key={key} type="button" aria-pressed={p.status === key} disabled={!canWrite} onClick={() => mark([p.id], key)}
                  className={`min-h-11 rounded-lg border px-3 text-sm transition-colors ${p.status === key ? 'border-accent bg-accent font-bold text-on-accent' : 'border-line enabled:hover:bg-raised'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function LeaveList({ notify, canWrite }) {
  const { today } = useSession()
  const decide = async (leave, action, reload) => {
    try {
      await api(`leave/${leave.id}/${action}/`, { method: 'POST' })
      notify(action === 'approve' ? 'Leave approved.' : 'Leave rejected.')
      reload()
    } catch (e) { notify(Object.values(e.fields ?? {})[0] ?? e.message) }
  }
  return (
    <Records
      path="leave" noun="Leave" addLabel="Add leave" notify={notify} canWrite={canWrite} canDelete={canWrite} locked={(l) => l.status !== 'pending' && 'edit'}
      filters={[{ name: 'status', label: 'Show leave', all: 'All leave', options: LEAVE_STATUS }]}
      fields={[
        { name: 'employee', label: 'Employee', type: 'select', from: 'employees', params: { status: 'current' }, required: true, full: true },
        { name: 'kind', label: 'Type', type: 'select', options: LEAVE_KINDS, required: true, value: 'paid', full: true, help: 'Only unpaid leave lowers the salary.' },
        { name: 'starts_on', label: 'First day', type: 'date', required: true, value: today },
        { name: 'ends_on', label: 'Last day', type: 'date', required: true, value: today },
        { name: 'reason', label: 'Reason', maxLength: 200, full: true },
      ]}
      columns={[
        column('Employee', (l) => l.employee_name), column('Type', (l) => labelOf(LEAVE_KINDS, l.kind)), column('First day', (l) => day(l.starts_on)), column('Last day', (l) => day(l.ends_on)),
        column('Reason', (l) => l.reason || '–'), column('Status', (l) => labelOf(LEAVE_STATUS, l.status)),
      ]}
      actions={canWrite ? (l, reload) => l.status === 'pending' && (
        <>
          <RowButton icon={Check} label={`Approve leave of ${l.employee_name}`} onClick={() => decide(l, 'approve', reload)} />
          <RowButton icon={X} label={`Reject leave of ${l.employee_name}`} onClick={() => decide(l, 'reject', reload)} />
        </>
      ) : undefined}
    />
  )
}

function PayrollRun({ id, notify, canWrite, onBack }) {
  const { money, is } = useSession()
  const [run, setRun] = useState(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [changes, setChanges] = useState(0)
  const load = useCallback(() => api(`payroll/${id}/`).then(setRun, (e) => setError(e.message)), [id])
  useEffect(() => { load() }, [load])

  const act = async (action, text) => {
    setRun(await api(`payroll/${id}/${action}/`, { method: 'POST' }))
    setDialog(null)
    setChanges((n) => n + 1)
    notify(text)
  }
  const back = <Button quiet onClick={onBack}><ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />All payrolls</Button>
  if (!run) return <div className="space-y-4">{back}<ErrorNote>{error}</ErrorNote></div>
  const draft = !run.paid_on
  const people = `${number(run.people)} ${run.people === 1 ? 'person' : 'people'}`

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">{monthName(run.month)}</h2>
          <p className="mt-1 text-muted">{people}, {money.full(run.total ?? 0)} in total. {draft ? 'Not paid yet.' : `Paid on ${day(run.paid_on)}.`}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {back}
          {canWrite && draft && <Button quiet onClick={() => act('recalculate', 'Worked out again from salaries and attendance.').catch((e) => notify(e.message))}>Recalculate</Button>}
          {canWrite && draft && <Button onClick={() => setDialog('pay')}>Mark as paid</Button>}
          {canWrite && !draft && is('owner') && <Button quiet onClick={() => setDialog('reopen')}>Reopen</Button>}
        </div>
      </div>
      <Records
        path="payslips" noun="Payslip" initial={{ run: id }} notify={notify} refreshKey={changes} canWrite={canWrite && draft}
        onSave={async (data, record) => { await api(`payslips/${record.id}/`, { method: 'PATCH', data }); await load() }}
        fields={[
          { name: 'bonus', label: 'Bonus (Rs)', type: 'number', min: 0, step: '0.01', required: true },
          { name: 'deduction', label: 'Deduction (Rs)', type: 'number', min: 0, step: '0.01', required: true, help: 'Tax, SSF or an advance.' },
          { name: 'note', label: 'Note', maxLength: 200, full: true },
        ]}
        columns={[
          column('Employee', (p) => p.employee_name), column('Job', (p) => p.job), column('Salary', (p) => money.full(p.salary), { end: true }),
          column('Unpaid days', (p) => (Number(p.unpaid_days) ? `${Number(p.unpaid_days)} (−${money.full(p.absence)})` : '0'), { end: true }),
          column('Bonus', (p) => money.full(p.bonus), { end: true }), column('Deduction', (p) => money.full(p.deduction), { end: true }),
          column('To pay', (p) => <strong>{money.full(p.net)}</strong>, { end: true }),
        ]}
      />
      {dialog === 'pay' && (
        <Confirm
          title={`Mark ${monthName(run.month)} as paid?`} confirmLabel="Mark as paid" onClose={() => setDialog(null)}
          body={`This adds ${money.full(run.total ?? 0)} to your expenses and locks the payslips. The app does not send any money: pay your staff yourself.`}
          onConfirm={() => act('pay', 'Payroll marked as paid.')}
        />
      )}
      {dialog === 'reopen' && (
        <Confirm title={`Reopen ${monthName(run.month)}?`} body="The payslips can be changed again, and the expense is removed until you mark it as paid." confirmLabel="Reopen" onConfirm={() => act('reopen', 'Payroll reopened.')} onClose={() => setDialog(null)} />
      )}
    </>
  )
}

function Payroll({ notify, canWrite }) {
  const { money, today } = useSession()
  const [open, setOpen] = useState(null)
  const [preparing, setPreparing] = useState(false)
  if (open) return <PayrollRun id={open} notify={notify} canWrite={canWrite} onBack={() => setOpen(null)} />

  const [year, month] = today.split('-').map(Number)
  const months = Array.from({ length: 12 }, (_, back) => {
    const n = year * 12 + month - 1 - back
    const iso = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`
    return [iso, monthName(iso)]
  })
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-sm text-muted">Pay is worked out from each salary, attendance and unpaid leave. Days you did not mark count as worked.</p>
        {canWrite && <Button onClick={() => setPreparing(true)}><Plus size={18} strokeWidth={2} aria-hidden="true" />Prepare payroll</Button>}
      </div>
      <Records
        path="payroll" noun="Payroll" searchable={false} notify={notify} canDelete={canWrite} locked={(r) => Boolean(r.paid_on)}
        columns={[
          column('Month', (r) => monthName(r.month)), column('People', (r) => number(r.people), { end: true }),
          column('Status', (r) => (r.paid_on ? `Paid on ${day(r.paid_on)}` : 'Not paid yet')), column('Total', (r) => money.full(r.total ?? 0), { end: true }),
        ]}
        actions={(r) => <RowButton icon={Eye} label={`Open ${monthName(r.month)}`} onClick={() => setOpen(r.id)} />}
      />
      {preparing && (
        <Modal title="Prepare payroll" onClose={() => setPreparing(false)}>
          <Form
            fields={[{ name: 'month', label: 'Month', type: 'select', options: months, required: true, value: months[0][0], full: true }]}
            submitLabel="Prepare payroll" onCancel={() => setPreparing(false)}
            onSubmit={async (data) => { const run = await api('payroll/', { method: 'POST', data }); setPreparing(false); setOpen(run.id) }}
          />
        </Modal>
      )}
    </>
  )
}

const SECTIONS = { Employees, Attendance: AttendanceSheet, Leave: LeaveList, Payroll }

export function HrPage({ notify, params }) {
  const { readOnly } = useSession()
  const [tab, setTab] = useState(params.tab ?? 'Employees')
  const Section = SECTIONS[tab]
  return (
    <>
      <PageTitle title="HR & Payroll" text="Your team, their attendance and their pay." />
      <Tabs label="HR section" tabs={Object.keys(SECTIONS)} value={tab} onChange={setTab} />
      <Section notify={notify} canWrite={!readOnly} />
    </>
  )
}
