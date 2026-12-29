import { useRef } from 'react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day } from '../../lib/format.js'
import { Form } from '../ui/Form.jsx'
import { Modal } from '../ui/Modal.jsx'

export const METHODS = [['cash', 'Cash'], ['card', 'Card'], ['bank', 'Bank transfer'], ['wallet', 'Mobile wallet']]
export const MONTHS = [[1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '12 months']]

export function PaymentForm({ member, onClose, onDone }) {
  const { money } = useSession()
  const price = useRef(Number(member?.monthly_price ?? 0))
  const amount = (months) => (price.current * Number(months)).toFixed(2)
  const fields = [
    { name: 'member', label: 'Member', type: 'member', required: true, full: true, initialName: member?.name },
    { name: 'months', label: 'Pays for', type: 'select', options: MONTHS, required: true, value: 1 },
    { name: 'method', label: 'Method', type: 'select', options: METHODS, required: true, value: 'cash' },
    { name: 'amount', label: 'Amount (Rs)', type: 'number', min: 0, step: '0.01', required: true, value: member ? amount(1) : '', omitEmpty: true, full: true, help: 'Filled in from the plan price. Change it to give a discount.' },
  ]
  // Choosing a member or a period fills in the amount again.
  const onField = (name, value, record, form) => {
    if (name === 'member' && record) { price.current = Number(record.monthly_price); return { amount: amount(form.months) } }
    if (name === 'months' && value && price.current) return { amount: amount(value) }
  }
  const submit = async (data) => {
    const paid = await api('payments/', { method: 'POST', data })
    onDone(`Invoice ${paid.invoice_number}: ${money.full(paid.amount)} from ${paid.member_name}, paid until ${day(paid.period_end)}.`)
  }
  return (
    <Modal title="Take payment" onClose={onClose}>
      <Form fields={fields} values={member && { member: member.id }} onSubmit={submit} onCancel={onClose} onField={onField} submitLabel="Record payment" />
    </Modal>
  )
}
