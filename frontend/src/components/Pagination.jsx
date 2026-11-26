function Pagination({ page, count, pageSize = 5, hasNext, hasPrevious, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil((count || 0) / pageSize))

  if (!count || totalPages <= 1) {
    return null
  }

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <p className="text-sm text-neutral-500">
        Page <span className="text-neutral-800 dark:text-neutral-200">{page}</span> of{' '}
        <span className="text-neutral-800 dark:text-neutral-200">{totalPages}</span> ({count} total)
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={!hasPrevious}
          className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:border-black disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:hover:border-white dark:focus:ring-white"
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={!hasNext}
          className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:border-black disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:hover:border-white dark:focus:ring-white"
        >
          Next
        </button>
      </div>
    </div>
  )
}

export default Pagination
