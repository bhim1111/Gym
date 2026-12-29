import { useState } from 'react'
import { Ban, Plus } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day } from '../../lib/format.js'
import { Button } from '../ui/Button.jsx'
import { Confirm } from '../ui/Modal.jsx'
import { column, PageTitle, Records, RowButton } from '../ui/Records.jsx'
import { Tabs } from '../ui/Tabs.jsx'
import { METHODS, PaymentForm } from './PaymentForm.jsx'

export const CATEGORIES = [['payroll', 'Payroll'], ['rent', 'Rent'], ['upkeep', 'Upkeep'], ['stock', 'Stock'], ['other', 'Other']]
const label = (options, key) => options.find(([k]) => k === key)?.[1] ?? key

export function BillingPage({ notify, params }) {
  const { is, readOnly, money, today } = useSession()
  const manager = is('owner', 'manager')
  const [tab, setTab] = useState('Payments')
  const [dialog, setDialog] = useState(params.action === 'pay' && !readOnly ? { kind: 'pay' } : null)
  const [changes, setChanges] = useState(0)
  const close = () => setDialog(null)
  const done = (text) => { close(); notify(text); setChanges((n) => n + 1) }

  return (
    <>
      <PageTitle title="Billing" text="Money coming in and going out.">
        {!readOnly && tab === 'Payments' && <Button onClick={() => setDialog({ kind: 'pay' })}><Plus size={18} strokeWidth={2} aria-hidden="true" />Take payment</Button>}
      </PageTitle>
      {manager && <Tabs label="Billing section" tabs={['Payments', 'Expenses']} value={tab} onChange={setTab} />}
      {tab === 'Payments' ? (
        <Records
          key="payments" path="payments" noun="Payment" notify={notify} refreshKey={changes}
          filters={[{ name: 'method', label: 'Payment method', all: 'All methods', options: METHODS }]}
          columns={[
            column('Invoice', (p) => `#${p.invoice_number}`), column('Member', (p) => p.member_name), column('Paid on', (p) => day(p.paid_on)),
            column('Covers', (p) => `${day(p.period_start)} to ${day(p.period_end)}`), column('Method', (p) => label(METHODS, p.method)),
            column('Amount', (p) => (p.voided_at ? <><s className="text-muted">{money.full(p.amount)}</s> Void</> : money.full(p.amount)), { end: true }),
          ]}
          actions={manager && !readOnly ? (p) => !p.voided_at && <RowButton icon={Ban} label={`Void invoice ${p.invoice_number}`} onClick={() => setDialog({ kind: 'void', payment: p })} /> : undefined}
        />
      ) : (
        <Records
          key="expenses" path="expenses" noun="Expense" addLabel="Add expense" notify={notify} canWrite={!readOnly} canDelete={!readOnly} locked={(e) => e.automatic}
          fields={[
            { name: 'category', label: 'Category', type: 'select', options: CATEGORIES, required: true, value: 'other' },
            { name: 'amount', label: 'Amount (Rs)', type: 'number', min: 0, step: '0.01', required: true },
            { name: 'spent_on', label: 'Date', type: 'date', required: true, value: today },
            { name: 'note', label: 'Note', maxLength: 200 },
          ]}
          columns={[column('Category', (e) => label(CATEGORIES, e.category)), column('Date', (e) => day(e.spent_on)), column('Note', (e) => e.note || '–'), column('Amount', (e) => money.full(e.amount), { end: true })]}
        />
      )}
      {dialog?.kind === 'pay' && <PaymentForm onClose={close} onDone={done} />}
      {dialog?.kind === 'void' && (
        <Confirm
          title={`Void invoice ${dialog.payment.invoice_number}?`}
          body={`${money.full(dialog.payment.amount)} from ${dialog.payment.member_name} will no longer count, and their paid-until date moves back. The invoice stays on record.`}
          confirmLabel="Void invoice"
          onConfirm={async () => { await api(`payments/${dialog.payment.id}/void/`, { method: 'POST' }); done('The invoice is void.') }}
          onClose={close}
        />
      )}
    </>
  )
}
