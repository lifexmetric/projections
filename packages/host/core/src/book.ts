// The Book view's model: a comparison read like a book, one page per step. Headless and pure, so every host UI can
// draw the same pages, and the page shown is always derived from playback progress rather than kept beside it.
import {codeSpan, escapeProse, type ChangeStatus, type Step} from '@githubnext/projections-schemas'
import {describeChange, type Row, type ViewSubject} from './model.js'
import {rowDetails} from './details.js'
import type {FieldChange} from './details/fields.js'
import {comparisonLead} from './review.js'
import {bookFieldsPerChange, bookPageEpsilon, bookTitleNames} from './constants.js'

/** One entry of the Book's contents: a chapter (a step) by its number, title and how many changes it holds. */
export interface BookChapter {
  /** The page the chapter is on: its step's index plus one, since page 0 is the opening page. */
  page: number
  /** The chapter's title, as protocol prose (`Prose` draws it): the step's summary, else one made from its changes. */
  title: string
  /** How many of the step's changes the view lists. */
  changes: number
  /** The step's kind, when the comparator gave one. */
  kind?: Step['kind']
}

/** One change as a Book page tells it: its sentence, then each changed field's old and new value. */
export interface BookPassage {
  row: Row
  /** The change in one sentence (`describeChange`), as protocol prose. */
  sentence: string
  /** The fields that changed, old and new; none for an addition or removal, whose item is told by its sentence. */
  fields: FieldChange[]
  /** How many more changed fields there are than `fields` lists. */
  moreFields: number
}

/** The Book's opening page: what the comparison is about, in sentences, and its contents. */
export interface BookOpening {
  type: 'opening'
  page: 0
  /** The comparison's opening sentences (`comparisonLead`). */
  lead: string
  contents: BookChapter[]
}

/** One chapter's page: a step's title and the passages that tell its changes, in the step's order. */
export interface BookChapterPage {
  type: 'chapter'
  page: number
  chapter: BookChapter
  passages: BookPassage[]
}

export type BookPage = BookOpening | BookChapterPage

/** The verb a chapter title made from changes uses, by the status its changes share. */
const titleVerbs: Record<ChangeStatus, string> = {added: 'Adding', removed: 'Removing', modified: 'Changing', unchanged: 'Renaming'}

/** The verb for a step whose changes have different statuses, by the step's kind. */
const kindVerbs: Record<NonNullable<Step['kind']>, string> = {remove: 'Removing', restructure: 'Reshaping', add: 'Adding'}

/** A row's name in a title: an ID as inline code, a label as escaped prose. */
const nameOf = (row: Row) => (row.label === row.id ? codeSpan(row.label) : escapeProse(row.label))

/**
 * A chapter's title, as protocol prose: the comparator's summary of the step when it gave one; else a verb (from the
 * status the step's changes share, else from its kind, else "Changing") and the names of its first changes, with how
 * many more there are: "Adding `billing` and 2 more".
 */
export function chapterTitle(step: Step, rows: readonly Row[]): string {
  if (step.summary) return step.summary
  if (!rows.length) return 'Changes'
  const statuses = new Set(rows.map(row => row.status ?? 'unchanged'))
  const [only] = statuses
  const shared = statuses.size === 1 && only !== undefined ? titleVerbs[only] : undefined
  const verb = shared ?? (step.kind ? kindVerbs[step.kind] : 'Changing')
  const names = rows.slice(0, bookTitleNames).map(nameOf)
  const more = rows.length - names.length
  const listed = names.length === 2 && more === 0 ? names.join(' and ') : names.join(', ')
  return `${verb} ${listed}${more > 0 ? ` and ${more.toLocaleString()} more` : ''}`
}

/** The rows of a step the view lists, in the step's order. */
function stepRows(step: Step, byId: ReadonlyMap<string, Row>): Row[] {
  return step.changes.flatMap(id => {
    const row = byId.get(id)
    return row ? [row] : []
  })
}

/**
 * The Book's contents: one chapter per step that has a change among `rows` (the rows the view lists), on the page after
 * the step's index. Steps whose changes are all filtered out keep their page, so pages always match playback, and are
 * left out of the contents.
 */
export function bookContents(subject: Extract<ViewSubject, {mode: 'comparison'}>, rows: readonly Row[]): BookChapter[] {
  const byId = new Map(rows.map(row => [row.id, row]))
  return subject.comparison.steps.flatMap((step, index) => {
    const listed = stepRows(step, byId)
    if (!listed.length) return []
    return [{page: index + 1, title: chapterTitle(step, listed), changes: listed.length, ...(step.kind ? {kind: step.kind} : {})}]
  })
}

/** How many pages a comparison's Book has: the opening page and one per step. */
export const bookPageCount = (subject: Extract<ViewSubject, {mode: 'comparison'}>) => subject.comparison.steps.length + 1

/** A page within a Book of `count` pages. */
export const clampPage = (page: number, count: number) => Math.max(0, Math.min(count - 1, Math.round(page)))

/** A change told as a passage: its sentence and, for a change to an item both sides have, its changed fields. */
function passage(subject: ViewSubject, row: Row, rows: readonly Row[]): BookPassage {
  const sentence = describeChange(row)
  if (row.status === 'added' || row.status === 'removed') return {row, sentence, fields: [], moreFields: 0}
  const details = rowDetails(subject, row, rows, {fields: bookFieldsPerChange, evidence: 0, connections: 0})
  return {row, sentence, fields: details.fields, moreFields: details.moreFields}
}

/**
 * One page of a comparison's Book: page 0 opens it (the lead and the contents), and page N tells step N's changes
 * among `rows`, the rows the view lists, with their changed fields. `allRows` are the subject's rows, to resolve what a
 * change connects to. A page out of range is clamped to the Book.
 */
export function bookPage(
  subject: Extract<ViewSubject, {mode: 'comparison'}>,
  rows: readonly Row[],
  allRows: readonly Row[],
  page: number,
): BookPage {
  const at = clampPage(page, bookPageCount(subject))
  const step = at === 0 ? undefined : subject.comparison.steps[at - 1]
  if (!step) return {type: 'opening', page: 0, lead: comparisonLead(subject, rows), contents: bookContents(subject, rows)}
  const listed = stepRows(step, new Map(rows.map(row => [row.id, row])))
  return {
    type: 'chapter',
    page: at,
    chapter: {page: at, title: chapterTitle(step, listed), changes: listed.length, ...(step.kind ? {kind: step.kind} : {})},
    passages: listed.map(row => passage(subject, row, allRows)),
  }
}

/**
 * Where each step ends, as presentation progress: the renderer's step ends when it declared one per step, else the
 * steps evenly spread from 0 to 1, as the text view counts them. A renderer that declares slots (steps plus time to
 * read what a step removes) has more ends than steps, so the even spread is used for it too.
 */
export function bookStepEnds(steps: number, stepEnds: readonly number[]): readonly number[] {
  if (stepEnds.length === steps) return stepEnds
  return Array.from({length: steps}, (_, index) => (index + 1) / steps)
}

/** The progress a page shows: 0 for the opening page (the before revision), else the end of its step. */
export function pageProgress(page: number, steps: number, stepEnds: readonly number[]): number {
  if (page <= 0 || steps === 0) return 0
  const ends = bookStepEnds(steps, stepEnds)
  return ends[Math.min(page, steps) - 1] ?? 1
}

/**
 * The page playback stands on: the opening page at the start, else the page of the step in progress, the step whose
 * end is the first at or after `progress` (a seek that lands a hair short of a step's end still shows that step).
 */
export function progressPage(progress: number, steps: number, stepEnds: readonly number[]): number {
  if (steps === 0 || progress <= bookPageEpsilon) return 0
  const ends = bookStepEnds(steps, stepEnds)
  const index = ends.findIndex(end => end >= progress - bookPageEpsilon)
  return index === -1 ? steps : index + 1
}
