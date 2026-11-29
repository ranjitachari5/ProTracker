import Button from './ui/Button'

function Pagination({ page, count, pageSize = 5, hasNext, hasPrevious, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil((count || 0) / pageSize))

  if (!count || totalPages <= 1) {
    return null
  }

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
      <p className="text-sm text-neutral-500">
        Page <span className="font-medium text-neutral-900 dark:text-neutral-100">{page}</span> of{' '}
        <span className="font-medium text-neutral-900 dark:text-neutral-100">{totalPages}</span> ({count} total)
      </p>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={!hasPrevious}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={!hasNext}
        >
          Next
        </Button>
      </div>
    </div>
  )
}

export default Pagination
