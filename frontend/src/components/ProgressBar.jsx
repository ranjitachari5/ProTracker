function getProgressColor(percent) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0))
  const hue = Math.round((clamped / 100) * 120)
  return `hsl(${hue}, 75%, 45%)`
}

function ProgressBar({ value, label, heightClass = 'h-2', className = '' }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0))
  const fillColor = getProgressColor(clamped)

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`${heightClass} overflow-hidden rounded-full border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-black ${className}`.trim()}
    >
      <div
        className="h-full transition-all duration-500"
        style={{
          width: `${clamped}%`,
          backgroundColor: fillColor,
        }}
      />
    </div>
  )
}

export default ProgressBar
