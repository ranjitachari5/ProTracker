export function ErrorAlert({ message }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="rounded-md border border-red-300 bg-white px-4 py-3 text-sm text-red-600 dark:border-red-800 dark:bg-black dark:text-red-500"
    >
      {message}
    </div>
  )
}

export function FieldError({ message }) {
  if (!message) return null
  return <p className="mt-1.5 text-xs text-red-600 dark:text-red-500">{message}</p>
}
