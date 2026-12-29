import { useState } from 'react'
import { Ban, ClipboardCheck, PackagePlus, ShoppingCart } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { day, number } from '../../lib/format.js'
import { Form } from '../ui/Form.jsx'
import { Confirm, Modal } from '../ui/Modal.jsx'
import { column, PageTitle, Records, RowButton } from '../ui/Records.jsx'
import { Tabs } from '../ui/Tabs.jsx'
import { METHODS } from './PaymentForm.jsx'

const KINDS = [['sale', 'Sale'], ['purchase', 'Purchase'], ['correction', 'Correction']]
const CONDITIONS = [['working', 'Working'], ['repair', 'Needs repair'], ['broken', 'Out of order']]
const labelOf = (options, key) => options.find(([k]) => k === key)?.[1] ?? '–'

function TextButton({ icon: Icon, name, children, onClick }) {
  return (
    <button type="button" aria-label={`${children} ${name}`} onClick={onClick} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors hover:bg-raised">
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />{children}
    </button>
  )
}

function StockForm({ kind, product, onClose, onDone }) {
  const total = (count) => (Number(product.price) * Number(count)).toFixed(2)
  const note = { name: 'note', label: 'Note', maxLength: 200, full: true }
  const forms = {
    sale: {
      title: `Sell ${product.name}`, button: 'Record sale',
      fields: [
        { name: 'quantity', label: 'How many', type: 'number', min: 1, max: product.quantity, required: true, value: 1, help: `${number(product.quantity)} in stock.` },
        { name: 'method', label: 'Paid by', type: 'select', options: METHODS, required: true, value: 'cash' },
        { name: 'amount', label: 'Total (Rs)', type: 'number', min: 0, step: '0.01', required: true, value: total(1), omitEmpty: true, full: true },
      ],
    },
    purchase: {
      title: `Add stock of ${product.name}`, button: 'Add stock',
      fields: [
        { name: 'quantity', label: 'How many came in', type: 'number', min: 1, required: true },
        { name: 'amount', label: 'Total you paid (Rs)', type: 'number', min: 0, step: '0.01', required: true, omitEmpty: true, help: 'Added to your expenses.' },
        note,
      ],
    },
    correction: {
      title: `Correct the count of ${product.name}`, button: 'Save count',
      fields: [
        { name: 'quantity', label: 'How many are there now', type: 'number', min: 0, required: true, full: true, help: `The app says ${number(product.quantity)}.` },
        { ...note, placeholder: 'Damaged, expired, miscounted' },
      ],
    },
  }
  const { title, button, fields } = forms[kind]
  const submit = async (data) => {
    await api('stock/', { method: 'POST', data: { ...data, kind, product: product.id } })
    onDone(kind === 'sale' ? 'Sale recorded.' : 'Stock updated.')
  }
  return (
    <Modal title={title} onClose={onClose}>
      <Form
        fields={fields} submitLabel={button} onSubmit={submit} onCancel={onClose}
        onField={(name, value) => (kind === 'sale' && name === 'quantity' && value ? { amount: total(value) } : undefined)}
      />
    </Modal>
  )
}

export function InventoryPage({ notify, params }) {
  const { is, readOnly, money } = useSession()
  const manager = is('owner', 'manager')
  const canWrite = manager && !readOnly
  const history = manager ? 'Stock history' : 'Sales'
  const [tab, setTab] = useState(params.tab ?? 'Products')
  const [dialog, setDialog] = useState(null)
  const [changes, setChanges] = useState(0)
  const close = () => setDialog(null)
  const done = (text) => { close(); notify(text); setChanges((n) => n + 1) }
  const open = (kind, record) => () => setDialog({ kind, record })

  return (
    <>
      <PageTitle title="Inventory" text="Products you sell and equipment you own." />
      <Tabs label="Inventory section" tabs={['Products', history, 'Equipment']} value={tab} onChange={setTab} />
      {tab === 'Products' && (
        <Records
          key="products" path="products" noun="Product" addLabel="Add product" notify={notify} canWrite={canWrite} canDelete={canWrite} refreshKey={changes}
          initial={{ status: params.status ?? 'active' }}
          filters={[{ name: 'status', label: 'Show products', all: 'All products', options: [['active', 'On sale'], ['low', 'Low stock']] }]}
          fields={(record) => [
            { name: 'name', label: 'Name', required: true, full: true },
            { name: 'price', label: 'Selling price (Rs)', type: 'number', min: 0, step: '0.01', required: true },
            ...(record ? [] : [{ name: 'opening_stock', label: 'How many you have now', type: 'number', min: 0, required: true, value: 0 }]),
            { name: 'low_stock_at', label: 'Warn me when stock falls to', type: 'number', min: 0, required: true, value: 5 },
            { name: 'is_active', label: 'Status', type: 'select', required: true, value: 'true', options: [['true', 'On sale'], ['false', 'Not sold any more']] },
          ]}
          columns={[
            column('Product', (p) => p.name),
            column('Price', (p) => money.full(p.price), { end: true }),
            column('In stock', (p) => number(p.quantity), { end: true }),
            column('Status', (p) => (!p.is_active ? 'Not sold any more' : p.quantity === 0 ? <strong className="text-chart-pink">Out of stock</strong> : p.quantity <= p.low_stock_at ? <strong className="text-chart-yellow">Low stock</strong> : 'In stock')),
          ]}
          actions={readOnly ? undefined : (p) => (
            <>
              {p.is_active && p.quantity > 0 && <TextButton icon={ShoppingCart} name={p.name} onClick={open('sale', p)}>Sell</TextButton>}
              {manager && <TextButton icon={PackagePlus} name={p.name} onClick={open('purchase', p)}>Add stock</TextButton>}
              {manager && <RowButton icon={ClipboardCheck} label={`Correct count of ${p.name}`} onClick={open('correction', p)} />}
            </>
          )}
        />
      )}
      {tab === history && (
        <Records
          key="stock" path="stock" noun="Stock entry" notify={notify} refreshKey={changes}
          filters={manager ? [{ name: 'kind', label: 'Type of entry', all: 'All entries', options: KINDS }] : []}
          columns={[
            column('Product', (e) => e.product_name), column('Type', (e) => labelOf(KINDS, e.kind)), column('Date', (e) => day(e.day)),
            column('Change', (e) => `${e.quantity > 0 ? '+' : '−'}${number(Math.abs(e.quantity))}`, { end: true }),
            column('Note', (e) => e.note || '–'),
            column('Amount', (e) => (e.voided_at ? <><s className="text-muted">{money.full(e.amount)}</s> Void</> : e.kind === 'correction' ? '–' : money.full(e.amount)), { end: true }),
          ]}
          actions={canWrite ? (e) => !e.voided_at && <RowButton icon={Ban} label={`Void ${labelOf(KINDS, e.kind).toLowerCase()} of ${e.product_name}`} onClick={open('void', e)} /> : undefined}
        />
      )}
      {tab === 'Equipment' && (
        <Records
          key="equipment" path="equipment" noun="Equipment" addLabel="Add equipment" notify={notify} canWrite={canWrite} canDelete={canWrite}
          fields={[
            { name: 'name', label: 'Name', required: true, full: true },
            { name: 'quantity', label: 'How many', type: 'number', min: 1, required: true, value: 1 },
            { name: 'condition', label: 'Condition', type: 'select', options: CONDITIONS, required: true, value: 'working' },
            { name: 'bought_on', label: 'Bought on', type: 'date' },
            { name: 'service_due_on', label: 'Next service', type: 'date' },
            { name: 'note', label: 'Note', maxLength: 200, full: true },
          ]}
          columns={[
            column('Name', (e) => e.name), column('How many', (e) => number(e.quantity), { end: true }), column('Condition', (e) => labelOf(CONDITIONS, e.condition)),
            column('Next service', (e) => day(e.service_due_on)), column('Note', (e) => e.note || '–'),
          ]}
        />
      )}
      {['sale', 'purchase', 'correction'].includes(dialog?.kind) && <StockForm kind={dialog.kind} product={dialog.record} onClose={close} onDone={done} />}
      {dialog?.kind === 'void' && (
        <Confirm
          title="Void this entry?" body="The stock goes back to what it was before, and the money no longer counts. The entry stays on record." confirmLabel="Void entry"
          onConfirm={async () => { await api(`stock/${dialog.record.id}/void/`, { method: 'POST' }); done('The entry is void.') }} onClose={close}
        />
      )}
    </>
  )
}
