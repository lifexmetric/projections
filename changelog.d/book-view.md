---
section: viewer
---

- **A Book view reads a comparison like a book, a page per step.** The default viewer's toolbar has a "Read as a book" button, and Settings → Show as has "Book", while comparing. It opens on a contents page, then turns one page per comparison step beside the diagram, which follows the page: each page names its changes and shows changed fields as old → new values. Turn pages with Previous and Next, the contents, or the arrow and Page Up/Down keys, or press Play to turn them with the animation. The page model is exported from `@githubnext/projections-host` (`bookPage`, `bookContents` and their helpers) for other hosts to draw; the VS Code UI doesn't offer the Book yet.
