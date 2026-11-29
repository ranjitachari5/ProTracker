function Badge({ children, tone = 'neutral', className = '' }) {
  const toneClass =
    tone === 'solid'
      ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300'

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${toneClass} ${className}`.trim()}
    >
      {children}
    </span>
  )
}

export default Badge

