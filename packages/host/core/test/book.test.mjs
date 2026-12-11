import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  bookContents,
  bookPage,
  bookPageCount,
  bookStepEnds,
  chapterTitle,
  clampPage,
  offeredViews,
  pageProgress,
  progressPage,
  subjectRows,
  viewLabel,
} from '../dist/index.js'

const extraction = (entities, relationships = []) => ({protocolVersion: 0, schema: 'graph/v0', entities, relationships})
const before = extraction(
  [
    {id: 'api', kind: 'service', label: 'API', data: {owner: 'web', replicas: 2}},
    {id: 'legacy', kind: 'service', label: 'Legacy'},
    {id: 'db', kind: 'database'},
  ],
  [{id: 'reads', kind: 'reads', from: 'api', to: 'db'}],
)
const after = extraction(
  [
    {id: 'api', kind: 'service', label: 'API', data: {owner: 'platform', replicas: 2, tier: 'gold'}},
    {id: 'billing', kind: 'service', label: 'Billing'},
    {id: 'invoices', kind: 'service', label: 'Invoices'},
    {id: 'ledger', kind: 'service', label: 'Ledger'},
    {id: 'db', kind: 'database'},
  ],
  [{id: 'reads', kind: 'reads', from: 'api', to: 'db'}],
)
const comparison = {
  protocolVersion: 0,
  changes: [
    {id: 'legacy', collection: 'entities', before: ['legacy'], after: [], status: 'removed', correspondence: 'none'},
    {id: 'api', collection: 'entities', before: ['api'], after: ['api'], status: 'modified', correspondence: 'exact'},
    {id: 'billing', collection: 'entities', before: [], after: ['billing'], status: 'added', correspondence: 'none'},
    {id: 'invoices', collection: 'entities', before: [], after: ['invoices'], status: 'added', correspondence: 'none'},
    {id: 'ledger', collection: 'entities', before: [], after: ['ledger'], status: 'added', correspondence: 'none'},
  ],
  steps: [
    {changes: ['legacy'], kind: 'remove', summary: 'The `legacy` service retires'},
    {changes: ['api'], kind: 'restructure'},
    {changes: ['billing', 'invoices', 'ledger'], kind: 'add'},
  ],
}
const subject = {mode: 'comparison', before, after, comparison}
const rows = subjectRows(subject)

test('a Book has an opening page and a page per step, and pages outside it are clamped', () => {
  assert.equal(bookPageCount(subject), 4)
  assert.equal(clampPage(-3, 4), 0)
  assert.equal(clampPage(9, 4), 3)
  assert.equal(bookPage(subject, rows, rows, 12).page, 3)
})

test('the opening page leads with the comparison and lists a chapter per step', () => {
  const opening = bookPage(subject, rows, rows, 0)
  assert.equal(opening.type, 'opening')
  assert.match(opening.lead, /items are unchanged/u)
  assert.deepEqual(
    opening.contents.map(chapter => [chapter.page, chapter.title, chapter.changes, chapter.kind]),
    [
      [1, 'The `legacy` service retires', 1, 'remove'],
      [2, 'Changing API', 1, 'restructure'],
      [3, 'Adding Billing, Invoices and 1 more', 3, 'add'],
    ],
  )
})

test('a chapter title is the step summary, else a verb for what its changes share and their first names', () => {
  const byId = id => rows.find(row => row.id === id)
  assert.equal(chapterTitle({changes: ['legacy'], summary: 'Given'}, [byId('legacy')]), 'Given')
  assert.equal(chapterTitle({changes: ['billing', 'invoices']}, [byId('billing'), byId('invoices')]), 'Adding Billing and Invoices')
  assert.equal(
    chapterTitle({changes: ['legacy', 'billing'], kind: 'restructure'}, [byId('legacy'), byId('billing')]),
    'Reshaping Legacy and Billing',
  )
  assert.equal(chapterTitle({changes: ['legacy', 'billing']}, [byId('legacy'), byId('billing')]), 'Changing Legacy and Billing')
  // An item without a label is named by its ID, as code.
  assert.equal(chapterTitle({changes: ['x']}, [{id: 'db', label: 'db', status: 'added'}]), 'Adding `db`')
  assert.equal(chapterTitle({changes: ['x']}, []), 'Changes')
})

test('a chapter page tells each change, and a modified item with each changed field, old and new', () => {
  const page = bookPage(subject, rows, rows, 2)
  assert.equal(page.type, 'chapter')
  assert.equal(page.chapter.title, 'Changing API')
  const [passage] = page.passages
  assert.match(passage.sentence, /^Modified entity API/u)
  assert.deepEqual(
    passage.fields.map(field => [field.name, field.before, field.after]),
    [
      ['owner', 'web', 'platform'],
      ['tier', undefined, 'gold'],
    ],
  )
  // An added item is told by its sentence alone.
  const added = bookPage(subject, rows, rows, 3)
  assert.deepEqual(
    added.passages.map(entry => [entry.row.id, entry.fields.length]),
    [
      ['billing', 0],
      ['invoices', 0],
      ['ledger', 0],
    ],
  )
})

test('filtered rows leave a step out of the contents but keep its page, so pages always match playback', () => {
  const listed = rows.filter(row => row.id !== 'api')
  assert.deepEqual(
    bookContents(subject, listed).map(chapter => chapter.page),
    [1, 3],
  )
  assert.deepEqual(bookPage(subject, listed, rows, 2).passages, [])
})

test('pages and playback progress map onto each other through the step ends', () => {
  // Without one end per step (no renderer, or one reporting slots), steps spread evenly.
  assert.deepEqual(bookStepEnds(3, []), [1 / 3, 2 / 3, 1])
  assert.deepEqual(bookStepEnds(3, [0.2, 0.3, 0.6, 1]), [1 / 3, 2 / 3, 1])
  assert.deepEqual(bookStepEnds(3, [0.2, 0.5, 1]), [0.2, 0.5, 1])
  assert.equal(pageProgress(0, 3, []), 0)
  assert.equal(pageProgress(2, 3, [0.2, 0.5, 1]), 0.5)
  assert.equal(pageProgress(7, 3, [0.2, 0.5, 1]), 1)
  assert.equal(pageProgress(1, 0, []), 0)
  const ends = [0.2, 0.5, 1]
  assert.equal(progressPage(0, 3, ends), 0)
  assert.equal(progressPage(0.1, 3, ends), 1, 'a step in progress is its page')
  assert.equal(progressPage(0.2, 3, ends), 1, 'a step end is its own page')
  assert.equal(progressPage(0.2 - 1e-9, 3, ends), 1, 'a seek a hair short of a step end')
  assert.equal(progressPage(0.21, 3, ends), 2)
  assert.equal(progressPage(1, 3, ends), 3)
  assert.equal(progressPage(0.5, 0, []), 0)
  for (let page = 0; page < 4; page++) assert.equal(progressPage(pageProgress(page, 3, ends), 3, ends), page)
})

test('the Book is offered only for a comparison, after the built-in views, and a host may turn it off', () => {
  const renderer = {name: 'graph', title: 'Graph', source: 'builtin', url: 'graph.html'}
  assert.deepEqual(offeredViews({renderer, comparing: true}), ['renderer', 'table', 'text', 'book'])
  assert.deepEqual(offeredViews({renderer, comparing: false}), ['renderer', 'table', 'text'])
  assert.deepEqual(offeredViews({renderer, comparing: true}, {book: false}), ['renderer', 'table', 'text'])
  assert.equal(viewLabel({renderer}, 'book'), 'Built-in Book view')
  assert.equal(viewLabel({renderer: undefined}, 'renderer'), 'Built-in text view')
})
