export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-md border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900 ${className}`.trim()}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-6 py-4 dark:border-neutral-800 ${className}`.trim()}
    >
      <div>
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {description}
          </p>
        )}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  )
}

export function CardContent({ children, className = '' }) {
  return <div className={`p-6 ${className}`.trim()}>{children}</div>
}
