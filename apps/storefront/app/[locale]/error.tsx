"use client"

/**
 * In place of a page that could not be made, such as while Medusa does not answer.
 * Next.js logs the error on the server, and gives the browser only its `digest`. The
 * header and the footer are left out, because they need Medusa too.
 */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main>
      <h1>This page could not be loaded</h1>
      <p>Something went wrong on our side. Please try again in a moment.</p>
      <button type="button" className="button" onClick={() => retry()}>
        Try again
      </button>
    </main>
  )
}
