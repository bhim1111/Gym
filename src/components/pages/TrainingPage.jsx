import { useCallback, useEffect, useState } from 'react'
import { Eye, UserMinus, Users } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { api } from '../../lib/api.js'
import { number } from '../../lib/format.js'
import { daysText, MemberPicker } from '../ui/Form.jsx'
import { ErrorNote, Modal } from '../ui/Modal.jsx'
import { PersonalTraining } from './PersonalTraining.jsx'
import { column, PageTitle, Records, RowButton } from '../ui/Records.jsx'
import { Tabs } from '../ui/Tabs.jsx'

const LEVELS = [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']]
const labelOf = (options, key) => options.find(([k]) => k === key)?.[1] ?? key
const count = (n) => number(n ?? 0)

function LinesList({ path, noun, linesKey, fields, columns, notify }) {
  const { is, readOnly } = useSession()
  const canWrite = is('owner', 'manager', 'trainer') && !readOnly
  const [open, setOpen] = useState(null)
  return (
    <>
      <Records
        path={path} noun={noun} addLabel={`Add ${noun.toLowerCase()}`} notify={notify} canWrite={canWrite} canDelete={canWrite}
        fields={fields} columns={columns}
        actions={(r) => <RowButton icon={Eye} label={`View ${r.name}`} onClick={() => setOpen(r)} />}
      />
      {open && (
        <Modal title={open.name} onClose={() => setOpen(null)}>
          {open.goal && <p className="mb-3 text-muted">{open.goal}</p>}
          <ul className="divide-y divide-line/50">{open[linesKey].split('\n').filter((l) => l.trim()).map((l, i) => <li key={i} className="py-2">{l}</li>)}</ul>
        </Modal>
      )}
    </>
  )
}

const Workouts = ({ notify }) => (
  <LinesList
    path="workouts" noun="Routine" linesKey="exercises" notify={notify}
    fields={[
      { name: 'name', label: 'Name', required: true, full: true },
      { name: 'goal', label: 'Goal' },
      { name: 'level', label: 'Level', type: 'select', options: LEVELS, required: true, value: 'beginner' },
      { name: 'exercises', label: 'Exercises', type: 'textarea', rows: 7, required: true, full: true, placeholder: 'Bench press, 4 x 8', help: 'One exercise per line.' },
    ]}
    columns={[column('Name', (r) => r.name), column('Goal', (r) => r.goal || '–'), column('Level', (r) => labelOf(LEVELS, r.level)), column('Members', (r) => count(r.member_count), { end: true })]}
  />
)

const Diets = ({ notify }) => (
  <LinesList
    path="diets" noun="Diet chart" linesKey="meals" notify={notify}
    fields={[
      { name: 'name', label: 'Name', required: true, full: true },
      { name: 'goal', label: 'Goal' },
      { name: 'daily_calories', label: 'Calories per day', type: 'number', min: 800, max: 8000, required: true, value: 2000 },
      { name: 'meals', label: 'Meals', type: 'textarea', rows: 7, required: true, full: true, placeholder: 'Breakfast: oats and fruit', help: 'One meal per line.' },
    ]}
    columns={[column('Name', (r) => r.name), column('Goal', (r) => r.goal || '–'), column('Calories', (r) => count(r.daily_calories), { end: true }), column('Members', (r) => count(r.member_count), { end: true })]}
  />
)

function BatchMembers({ batch, canWrite, onClose }) {
  const [members, setMembers] = useState(null)
  const [error, setError] = useState('')
  const [round, setRound] = useState(0)
  const load = useCallback(() => api(`batches/${batch.id}/members/`).then(setMembers, (e) => setError(e.message)), [batch.id])
  useEffect(() => { load() }, [load])
  const change = async (action, member) => {
    setError('')
    try {
      await api(`batches/${batch.id}/${action}/`, { method: 'POST', data: { member } })
      load()
    } catch (e) { setError(e.message === 'Check the highlighted fields.' ? Object.values(e.fields)[0] : e.message) }
    setRound((n) => n + 1) // clears the search box
  }
  return (
    <Modal title={batch.name} onClose={onClose}>
      <p className="mb-4 text-muted">{members ? `${members.length} of ${batch.capacity} places taken` : 'Loading…'}</p>
      {canWrite && (
        <div className="mb-4">
          <label htmlFor="enrol" className="mb-1.5 block text-sm font-semibold">Add a member</label>
          <MemberPicker key={round} id="enrol" value="" onChange={(id) => id && change('enrol', id)} />
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <ul className="divide-y divide-line/50 text-sm">
        {members?.map((m) => (
          <li key={m.id} className="flex min-h-11 items-center justify-between gap-4">
            {m.name}
            {canWrite && <RowButton icon={UserMinus} label={`Remove ${m.name}`} onClick={() => change('remove', m.id)} />}
          </li>
        ))}
      </ul>
    </Modal>
  )
}

function Batches({ notify }) {
  const { is, readOnly } = useSession()
  const canWrite = is('owner', 'manager') && !readOnly
  const [open, setOpen] = useState(null)
  const time = (t) => t.slice(0, 5)
  return (
    <>
      <Records
        path="batches" noun="Batch" addLabel="Add batch" notify={notify} canWrite={canWrite} canDelete={canWrite}
        fields={[
          { name: 'name', label: 'Name', required: true, full: true },
          { name: 'days', label: 'Days', type: 'days', required: true, full: true, value: [] },
          { name: 'starts_at', label: 'Starts at', type: 'time', required: true },
          { name: 'ends_at', label: 'Ends at', type: 'time', required: true },
          { name: 'trainer', label: 'Trainer', type: 'select', from: 'trainers' },
          { name: 'capacity', label: 'Places', type: 'number', min: 1, required: true, value: 20 },
        ]}
        columns={[
          column('Name', (b) => b.name), column('Days', (b) => daysText(b.days)), column('Time', (b) => `${time(b.starts_at)}–${time(b.ends_at)}`), column('Trainer', (b) => b.trainer_name || '–'),
          column('Places', (b) => `${b.member_count} of ${b.capacity}${b.member_count >= b.capacity ? ', full' : ''}`),
        ]}
        actions={(b, reload) => <RowButton icon={Users} label={`Members of ${b.name}`} onClick={() => setOpen({ batch: b, reload })} />}
      />
      {open && <BatchMembers batch={open.batch} canWrite={is('owner', 'manager', 'reception') && !readOnly} onClose={() => { open.reload(); setOpen(null) }} />}
    </>
  )
}

const SECTIONS = { Batches, 'Personal training': PersonalTraining, Workouts, Diets }

export function TrainingPage({ notify, params }) {
  const [tab, setTab] = useState(params.tab ?? 'Batches')
  const [start, setStart] = useState(params) // used once, so coming back to a tab opens nothing
  const Section = SECTIONS[tab]
  return (
    <>
      <PageTitle title="Training" text="Classes, personal training, workouts and diets." />
      <Tabs label="Training section" tabs={Object.keys(SECTIONS)} value={tab} onChange={(t) => { setTab(t); setStart({}) }} />
      <Section notify={notify} params={start} />
    </>
  )
}
