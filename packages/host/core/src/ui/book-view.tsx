import {useLayoutEffect, useMemo, useRef, type KeyboardEvent, type ReactNode} from 'react'
import {ChevronLeft, ChevronRight} from 'lucide-react'
import type {AnnotationMark} from '@githubnext/projections-renderer-sdk/protocol'
import {bookPage, bookPageCount, clampPage, pageProgress, progressPage, type BookChapter, type BookPassage} from '../book.js'
import type {ProjectionController} from '../projection.js'
import {AnnotationMarker} from './annotations.js'
import {Prose} from './prose.js'
import {Button} from './components/button.js'
import {statusTone} from './views.js'
import {statusLabel} from '../model.js'
import {cn} from './lib/utils.js'

/** The keys that turn a page while the page has focus: a step back, or a step on. */
const pageKeys: Readonly<Record<string, -1 | 1>> = {ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1}

/** The props of `BookView`: the controller it reads and turns, the revisions' labels and the annotation markers. */
export interface BookViewProps {
  projection: ProjectionController
  beforeLabel: string
  afterLabel: string
  /** Annotation markers by row ID (`ProjectionController.annotationMarks`). */
  marks: ReadonlyMap<string, AnnotationMark>
  /** Whether the renderer is drawn beside the page: without one, the page takes the panel's width. */
  illustrated: boolean
  className?: string
}

/**
 * The Book view: a comparison read like a book. Its opening page says what changed and lists the chapters, one per
 * step; each next page tells one step's changes in sentences, every modified item with its changed fields, old and new.
 * The page is never state of its own: it is the step playback stands on (`progressPage`), and turning a page moves
 * playback to that step's end (`pageProgress`), so the renderer beside it shows the same moment, and playing the
 * comparison turns the pages. Choosing a change selects it, and pointing at one highlights it in the renderer.
 */
export function BookView({projection: p, beforeLabel, afterLabel, marks, illustrated, className}: BookViewProps) {
  const {subject} = p
  const scroller = useRef<HTMLDivElement>(null)
  const comparison = subject.mode === 'comparison' ? subject : undefined
  const steps = comparison ? comparison.comparison.steps.length : 0
  const count = comparison ? bookPageCount(comparison) : 1
  const page = progressPage(p.progress, steps, p.stepEnds)
  const shown = useMemo(
    () => (comparison ? bookPage(comparison, p.visibleRows, p.rows, page) : undefined),
    [comparison, p.visibleRows, p.rows, page],
  )
  // A new page starts at its top, as a book's does. When the control that turned it went away with the old page (a
  // contents entry, or Next on the last page), focus returns to the page, so the arrow keys go on turning it.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    element.scrollTo({top: 0})
    const {activeElement, body} = element.ownerDocument
    // A focused control that the turn disabled keeps focus but takes no keys, so it counts as gone too.
    if (activeElement === null || activeElement === body || activeElement.matches(':disabled')) element.focus({preventScroll: true})
  }, [page])
  if (!comparison || !shown) return null
  const turnTo = (next: number) => p.seekProgress(pageProgress(clampPage(next, count), steps, p.stepEnds))
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const by = pageKeys[event.key]
    if (by === undefined || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    event.stopPropagation()
    turnTo(page + by)
  }
  return (
    // The arrow keys turn the page from any control on it (its turns, contents and passages), as a reader turns the
    // pages of an open book: they bubble here from whichever has focus.
    <div
      role="presentation"
      className={cn('ph-book-holder pj:flex pj:min-h-0 pj:min-w-0', illustrated ? 'pj:w-[min(30rem,45%)] pj:shrink-0' : 'pj:flex-1')}
      onKeyDown={onKeyDown}
    >
      <article
        className={cn(
          'ph-book pj:flex pj:min-h-0 pj:min-w-0 pj:flex-1 pj:flex-col pj:border-divider pj:bg-surface-raised pj:text-foreground',
          illustrated && 'pj:border-r',
          className,
        )}
        data-view="book"
        data-page={page}
        data-pages={count}
        aria-roledescription="book"
        aria-label={`${p.projection.title}, page ${page + 1} of ${count}`}
      >
        <header className="ph-book-head pj:flex pj:items-baseline pj:justify-between pj:gap-3 pj:border-b pj:border-divider pj:px-5 pj:py-2 pj:text-xs pj:text-muted-foreground">
          <span className="pj:truncate">{p.projection.title}</span>
          <span className="pj:shrink-0 pj:tabular-nums" aria-hidden="true">
            {page + 1} / {count}
          </span>
        </header>
        <div
          ref={scroller}
          role="region"
          aria-label={page === 0 ? 'Contents' : `Step ${page} of ${steps}`}
          // A scrolling page takes focus, so the keyboard scrolls it and the arrow keys turn it from there.
          tabIndex={0}
          className="ph-book-scroll pj:min-h-0 pj:flex-1 pj:overflow-auto pj:focus-visible:outline-hidden pj:focus-visible:ring-2 pj:focus-visible:ring-inset pj:focus-visible:ring-ring/50"
        >
          <div
            className={cn(
              'pj:flex pj:flex-col pj:gap-4 pj:px-5 pj:py-5 pj:text-sm pj:leading-relaxed',
              !illustrated && 'pj:mx-auto pj:max-w-[70ch]',
            )}
          >
            {shown.type === 'opening' ? (
              <Opening
                title={p.projection.title}
                beforeLabel={beforeLabel}
                afterLabel={afterLabel}
                lead={shown.lead}
                contents={shown.contents}
                onTurn={turnTo}
              />
            ) : (
              <Chapter
                projection={p}
                chapter={shown.chapter}
                passages={shown.passages}
                steps={steps}
                marks={marks}
                last={page === count - 1}
                onTurn={turnTo}
              />
            )}
          </div>
        </div>
        <footer className="ph-book-foot pj:flex pj:items-center pj:justify-between pj:gap-2 pj:border-t pj:border-divider pj:px-3 pj:py-2">
          <Button type="button" variant="ghost" size="sm" disabled={page === 0} onClick={() => turnTo(page - 1)} data-book-turn="back">
            <ChevronLeft aria-hidden="true" />
            Previous
          </Button>
          <span className="pj:text-xs pj:tabular-nums pj:text-muted-foreground" role="status" aria-live="polite">
            {page === 0 ? 'Contents' : `Step ${page} of ${steps}`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={page === count - 1}
            onClick={() => turnTo(page + 1)}
            data-book-turn="next"
          >
            {page === 0 ? 'Start reading' : 'Next'}
            <ChevronRight aria-hidden="true" />
          </Button>
        </footer>
      </article>
    </div>
  )
}

/** The opening page: the title, the two revisions, what changed in sentences, and the contents. */
function Opening({
  title,
  beforeLabel,
  afterLabel,
  lead,
  contents,
  onTurn,
}: {
  title: string
  beforeLabel: string
  afterLabel: string
  lead: string
  contents: readonly BookChapter[]
  onTurn: (page: number) => void
}) {
  return (
    <>
      <div className="pj:flex pj:flex-col pj:gap-1">
        <h3 className="pj:text-lg pj:font-semibold pj:leading-snug">{title}</h3>
        <p className="pj:text-xs pj:text-muted-foreground">
          From {beforeLabel} to {afterLabel}
        </p>
      </div>
      <p>{lead}</p>
      {contents.length > 0 ? (
        <nav aria-label="Contents" className="pj:flex pj:flex-col pj:gap-1">
          <h4 className="pj:text-xs pj:font-medium pj:uppercase pj:tracking-wide pj:text-muted-foreground">Contents</h4>
          <ol className="ph-book-contents pj:flex pj:flex-col">
            {contents.map(chapter => (
              <li key={chapter.page}>
                <button
                  type="button"
                  className="pj:flex pj:w-full pj:items-baseline pj:gap-2 pj:rounded-sm pj:px-1 pj:py-1 pj:text-left pj:hover:bg-muted pj:focus-visible:outline-hidden pj:focus-visible:ring-1 pj:focus-visible:ring-ring"
                  data-book-chapter={chapter.page}
                  onClick={() => onTurn(chapter.page)}
                >
                  <span className="pj:w-6 pj:shrink-0 pj:text-right pj:tabular-nums pj:text-muted-foreground">{chapter.page}.</span>
                  <span className="pj:min-w-0 pj:flex-1">
                    <Prose>{chapter.title}</Prose>
                  </span>
                  <span className="pj:shrink-0 pj:text-xs pj:tabular-nums pj:text-muted-foreground">
                    {chapter.changes.toLocaleString()} {chapter.changes === 1 ? 'change' : 'changes'}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : (
        <p className="pj:text-muted-foreground">There is nothing to read: no change is listed.</p>
      )}
    </>
  )
}

/** A chapter's page: its step's title and a passage per change, then where the reader goes next. */
function Chapter({
  projection: p,
  chapter,
  passages,
  steps,
  marks,
  last,
  onTurn,
}: {
  projection: ProjectionController
  chapter: BookChapter
  passages: readonly BookPassage[]
  steps: number
  marks: ReadonlyMap<string, AnnotationMark>
  last: boolean
  onTurn: (page: number) => void
}) {
  return (
    <>
      <div className="pj:flex pj:flex-col pj:gap-1">
        <p className="pj:text-xs pj:font-medium pj:uppercase pj:tracking-wide pj:text-muted-foreground">
          Step {chapter.page} of {steps}
          {chapter.kind ? ` · ${chapter.kind}` : ''}
        </p>
        <h3 className="pj:text-lg pj:font-semibold pj:leading-snug">
          <Prose>{chapter.title}</Prose>
        </h3>
      </div>
      {passages.length > 0 ? (
        passages.map(passage => <Passage key={passage.row.id} projection={p} passage={passage} mark={marks.get(passage.row.id)} />)
      ) : (
        <p className="pj:text-muted-foreground">The filter hides every change of this step.</p>
      )}
      {last && (
        <p className="ph-book-end pj:flex pj:items-center pj:justify-between pj:gap-2 pj:border-t pj:border-divider pj:pt-4 pj:text-muted-foreground">
          <span>That is every change.</span>
          <Button type="button" variant="outline" size="sm" onClick={() => onTurn(0)}>
            Back to contents
          </Button>
        </p>
      )}
    </>
  )
}

/** One change: its status, its sentence (choosing it selects the item), and each changed field, old and new. */
function Passage({
  projection: p,
  passage,
  mark,
}: {
  projection: ProjectionController
  passage: BookPassage
  mark: AnnotationMark | undefined
}) {
  const {row, sentence, fields, moreFields} = passage
  const selected = p.selectedId === row.id
  const name = <Prose>{sentence}</Prose>
  return (
    <section
      className="ph-book-passage pj:flex pj:flex-col pj:gap-2 pj:rounded-lg pj:border pj:border-divider pj:p-3 pj:data-[selected]:border-lens pj:data-[selected]:ring-1 pj:data-[selected]:ring-lens"
      data-item-id={row.id}
      data-status={row.status}
      data-selected={selected || undefined}
      onPointerEnter={() => p.hover(row.id)}
      onPointerLeave={() => p.hover(null)}
    >
      <p className="pj:flex pj:items-start pj:gap-2">
        {row.status && (
          <span className={cn('pj:mt-0.5 pj:shrink-0 pj:rounded-sm pj:border pj:px-1.5 pj:text-xs pj:font-medium', statusTone[row.status])}>
            {statusLabel(row.status)}
          </span>
        )}
        <span className="pj:min-w-0">
          {p.selectable ? (
            <button
              type="button"
              className="ph-link pj:whitespace-normal pj:rounded-xs pj:text-left pj:underline pj:decoration-muted-foreground/40 pj:underline-offset-4 pj:hover:decoration-foreground pj:focus-visible:outline-hidden pj:focus-visible:ring-1 pj:focus-visible:ring-ring pj:aria-pressed:decoration-foreground pj:aria-pressed:decoration-2"
              aria-pressed={selected}
              data-row-id={row.id}
              onClick={() => p.select(selected ? null : row.id)}
            >
              {name}
            </button>
          ) : (
            name
          )}
          {mark && <AnnotationMarker mark={mark} rowLabel={row.label} onActivate={p.activateAnnotation} className="pj:ml-1.5" />}
        </span>
      </p>
      {fields.length > 0 && (
        <dl className="ph-book-fields pj:grid pj:grid-cols-[auto_1fr] pj:gap-x-3 pj:gap-y-1 pj:text-xs">
          {fields.map(field => (
            <FieldLine key={field.key} name={field.name}>
              <FieldValue value={field.before} tone="removed" />
              <span className="pj:text-muted-foreground" aria-label="becomes">
                {' → '}
              </span>
              <FieldValue value={field.after} tone="added" />
            </FieldLine>
          ))}
        </dl>
      )}
      {moreFields > 0 && p.selectable && (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="pj:self-start pj:px-0"
          onClick={() => {
            p.select(row.id)
            p.revealDetails()
          }}
        >
          And {moreFields.toLocaleString()} more {moreFields === 1 ? 'field' : 'fields'}: show the details
        </Button>
      )}
    </section>
  )
}

function FieldLine({name, children}: {name: string; children: ReactNode}) {
  return (
    <>
      <dt className="pj:font-medium pj:text-muted-foreground">{name}</dt>
      <dd className="pj:min-w-0 pj:break-words pj:font-mono">{children}</dd>
    </>
  )
}

/** A field's value on one side: struck through in the removed color before, in the added color after; a dash when unset. */
function FieldValue({value, tone}: {value: string | undefined; tone: 'removed' | 'added'}) {
  if (value === undefined) return <span className="pj:text-muted-foreground">—</span>
  return tone === 'removed' ? <del className="pj:text-removed">{value}</del> : <ins className="pj:text-added pj:no-underline">{value}</ins>
}
