import { Download } from 'lucide-react'
import { isDesktop } from '../services/desktopUtils'

export const DESKTOP_RELEASE_URL =
  'https://github.com/ranjitachari5/ProTracker/releases/latest'

function InstallDesktopButton({ variant = 'button', className = '' }) {
  if (isDesktop()) {
    return null
  }

  if (variant === 'link') {
    return (
      <a
        href={DESKTOP_RELEASE_URL}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex items-center justify-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100 ${className}`.trim()}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Install Desktop App (Windows)</span>
      </a>
    )
  }

  return (
    <a
      href={DESKTOP_RELEASE_URL}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-1.5 text-xs font-medium text-neutral-900 dark:text-neutral-100 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 ${className}`.trim()}
    >
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Install App</span>
    </a>
  )
}

export default InstallDesktopButton
