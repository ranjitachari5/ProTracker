import { useState } from 'react'
import { detectProjectTechnologies } from '../../services/projectService'
import { isDesktop } from '../../services/desktopUtils'
import { parseApiError } from '../../services/errorUtils'
import { ErrorAlert, FieldError } from '../Alert'
import Badge from '../ui/Badge'
import Button from '../ui/Button'

const STATUS_OPTIONS = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
]

const isValidGithubUrl = (value) => {
  try {
    const parsed = new URL(value.trim())
    const host = parsed.hostname.toLowerCase()
    const parts = parsed.pathname.split('/').filter(Boolean)
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'github.com' || host === 'www.github.com') &&
      parts.length >= 2
    )
  } catch {
    return false
  }
}

function buildInitialForm(initialProject) {
  if (!initialProject) {
    return {
      title: '',
      short_description: '',
      github_url: '',
      live_url: '',
      local_path: '',
      technologies: [],
      status: 'not_started',
      start_date: '',
      expected_completion_date: '',
      actual_completed_date: '',
      progress: 0,
    }
  }
  return {
    title: initialProject.title || '',
    short_description: initialProject.short_description || '',
    github_url: initialProject.github_url || '',
    live_url: initialProject.live_url || '',
    local_path: initialProject.local_path || '',
    technologies: Array.isArray(initialProject.technologies)
      ? initialProject.technologies
      : [],
    status: initialProject.status || 'not_started',
    start_date: initialProject.start_date || '',
    expected_completion_date: initialProject.expected_completion_date || '',
    actual_completed_date: initialProject.actual_completed_date || '',
    progress: initialProject.progress ?? 0,
  }
}

function ProjectForm({ initialProject = null, onSubmit, onCancel, submitLabel = 'Save Project' }) {
  const desktop = isDesktop()
  const [form, setForm] = useState(() => buildInitialForm(initialProject))
  const [techInput, setTechInput] = useState('')
  const [techManuallyEdited, setTechManuallyEdited] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [detectMessage, setDetectMessage] = useState('')
  const [detectError, setDetectError] = useState('')
  const [gitMessage, setGitMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setFieldErrors((prev) => ({ ...prev, [field]: '' }))
  }

  const handleAddTech = () => {
    const cleaned = techInput.trim()
    if (!cleaned) return
    const exists = form.technologies.some(
      (item) => item.toLowerCase() === cleaned.toLowerCase()
    )
    if (!exists) {
      setForm((prev) => ({
        ...prev,
        technologies: [...prev.technologies, cleaned],
      }))
      setTechManuallyEdited(true)
    }
    setTechInput('')
  }

  const handleRemoveTech = (techToRemove) => {
    setForm((prev) => ({
      ...prev,
      technologies: prev.technologies.filter((t) => t !== techToRemove),
    }))
    setTechManuallyEdited(true)
  }

  const handleDetectTechnologies = async (overrideUrl) => {
    const targetUrl = (overrideUrl ?? form.github_url).trim()
    setDetectError('')
    setDetectMessage('')

    if (!isValidGithubUrl(targetUrl)) {
      setDetectError('Enter a valid GitHub repository URL (e.g. https://github.com/owner/repo).')
      return
    }

    if (
      techManuallyEdited &&
      form.technologies.length > 0 &&
      !window.confirm(
        'You manually edited the technology tags. Replace them with technologies detected from GitHub?'
      )
    ) {
      return
    }

    setDetecting(true)
    try {
      const result = await detectProjectTechnologies(targetUrl)
      const detected = Array.isArray(result.technologies) ? result.technologies : []
      const meta = result.repo_metadata || {}

      setForm((prev) => ({
        ...prev,
        technologies: detected,
        title: prev.title.trim() ? prev.title : meta.title || prev.title,
        short_description: prev.short_description.trim()
          ? prev.short_description
          : meta.description || prev.short_description,
        live_url: prev.live_url.trim() ? prev.live_url : meta.live_url || prev.live_url,
      }))
      setTechManuallyEdited(false)
      setDetectMessage(
        detected.length > 0
          ? `Detected ${detected.length} technologies from ${result.owner}/${result.repo}.`
          : 'No technologies detected automatically. You can add tags manually.'
      )
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to detect technologies from GitHub.')
      setDetectError(parsed.message)
    } finally {
      setDetecting(false)
    }
  }

  const handlePickDirectory = async () => {
    if (!desktop || !window.protrackerDesktop?.projects?.pickDirectory) return
    setGitMessage('')
    try {
      const res = await window.protrackerDesktop.projects.pickDirectory()
      if (res?.canceled || !res?.path) return
      handleFieldChange('local_path', res.path)
      if (res.remoteUrl && !form.github_url.trim() && isValidGithubUrl(res.remoteUrl)) {
        handleFieldChange('github_url', res.remoteUrl)
      }
    } catch (err) {
      setGitMessage(err?.message || 'Unable to select directory.')
    }
  }

  const handleOpenInVsCode = async () => {
    if (!desktop || !form.local_path || !window.protrackerDesktop?.projects?.openInVsCode) {
      return
    }
    setGitMessage('')
    try {
      await window.protrackerDesktop.projects.openInVsCode(form.local_path)
    } catch (err) {
      setGitMessage(err?.message || 'Could not launch VS Code.')
    }
  }

  const handleInitGitRepo = async () => {
    if (!desktop || !form.local_path || !window.protrackerDesktop?.projects?.initGitRepo) {
      return
    }
    setGitMessage('')
    try {
      const res = await window.protrackerDesktop.projects.initGitRepo(form.local_path)
      setGitMessage(res?.message || 'Git repository initialized.')
    } catch (err) {
      setGitMessage(err?.message || 'Failed to initialize Git repository.')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    setFieldErrors({})

    const nextErrors = {}
    if (form.title.trim().length < 2) {
      nextErrors.title = 'Project title must be at least 2 characters.'
    }
    if (form.github_url.trim() && !isValidGithubUrl(form.github_url)) {
      nextErrors.github_url = 'Enter a valid GitHub repository URL.'
    }
    const progressNum = Number(form.progress)
    if (Number.isNaN(progressNum) || progressNum < 0 || progressNum > 100) {
      nextErrors.progress = 'Progress must be between 0 and 100.'
    }
    if (
      form.start_date &&
      form.expected_completion_date &&
      form.expected_completion_date < form.start_date
    ) {
      nextErrors.expected_completion_date =
        'Expected completion date cannot be earlier than start date.'
    }
    if (
      form.start_date &&
      form.actual_completed_date &&
      form.actual_completed_date < form.start_date
    ) {
      nextErrors.actual_completed_date =
        'Actual completed date cannot be earlier than start date.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    const payload = {
      title: form.title.trim(),
      short_description: form.short_description.trim(),
      github_url: form.github_url.trim(),
      live_url: form.live_url.trim(),
      local_path: desktop ? form.local_path.trim() : form.local_path,
      technologies: form.technologies,
      status: form.status,
      start_date: form.start_date || null,
      expected_completion_date: form.expected_completion_date || null,
      actual_completed_date:
        form.status === 'completed' ? form.actual_completed_date || null : form.actual_completed_date || null,
      progress: Math.round(progressNum),
    }

    setSubmitting(true)
    try {
      await onSubmit(payload)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save project.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <ErrorAlert message={formError} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Project Title *
          </label>
          <input
            type="text"
            value={form.title}
            onChange={(e) => handleFieldChange('title', e.target.value)}
            placeholder="e.g. ProTracker"
            className={inputClass}
          />
          <FieldError error={fieldErrors.title} />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Short Description
          </label>
          <textarea
            rows={2}
            value={form.short_description}
            onChange={(e) => handleFieldChange('short_description', e.target.value)}
            placeholder="Brief explanation of what this project does..."
            className={inputClass}
          />
          <FieldError error={fieldErrors.short_description} />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            GitHub Repository URL
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={form.github_url}
              onChange={(e) => handleFieldChange('github_url', e.target.value)}
              onBlur={() => {
                if (
                  form.github_url.trim() &&
                  isValidGithubUrl(form.github_url) &&
                  form.technologies.length === 0 &&
                  !techManuallyEdited
                ) {
                  handleDetectTechnologies(form.github_url)
                }
              }}
              placeholder="https://github.com/username/repository"
              className={inputClass}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={detecting || !form.github_url.trim()}
              onClick={() => handleDetectTechnologies()}
              className="shrink-0"
            >
              {detecting
                ? 'Detecting...'
                : form.technologies.length > 0
                  ? 'Refresh Technologies'
                  : 'Detect Technologies'}
            </Button>
          </div>
          <FieldError error={fieldErrors.github_url} />
          {detectMessage && (
            <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
              {detectMessage}
            </p>
          )}
          {detectError && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {detectError}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Live Project URL
          </label>
          <input
            type="url"
            value={form.live_url}
            onChange={(e) => handleFieldChange('live_url', e.target.value)}
            placeholder="https://your-project.vercel.app"
            className={inputClass}
          />
          <FieldError error={fieldErrors.live_url} />
        </div>

        {desktop && (
          <div className="sm:col-span-2 rounded-md border border-neutral-200 dark:border-neutral-800 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Local Project Folder (Desktop)
              </span>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={handlePickDirectory}>
                  Choose Directory
                </Button>
                {form.local_path && (
                  <>
                    <Button type="button" size="sm" variant="secondary" onClick={handleOpenInVsCode}>
                      Open in VS Code
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={handleInitGitRepo}>
                      Initialize Git Repo
                    </Button>
                  </>
                )}
              </div>
            </div>
            {form.local_path ? (
              <p className="truncate text-xs font-mono text-neutral-600 dark:text-neutral-400">
                {form.local_path}
              </p>
            ) : (
              <p className="text-xs text-neutral-500">
                No local folder selected.
              </p>
            )}
            {gitMessage && (
              <p className="text-xs text-neutral-600 dark:text-neutral-300">{gitMessage}</p>
            )}
          </div>
        )}

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Technologies
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={techInput}
              onChange={(e) => setTechInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddTech()
                }
              }}
              placeholder="Add technology (e.g. React, Django, Docker)"
              className={inputClass}
            />
            <Button type="button" variant="secondary" onClick={handleAddTech}>
              Add
            </Button>
          </div>
          {form.technologies.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {form.technologies.map((tech) => (
                <Badge key={tech} className="gap-1.5 pr-1">
                  <span>{tech}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTech(tech)}
                    aria-label={`Remove ${tech}`}
                    className="rounded px-1 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100"
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}
          <FieldError error={fieldErrors.technologies} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Status
          </label>
          <select
            value={form.status}
            onChange={(e) => handleFieldChange('status', e.target.value)}
            className={inputClass}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <FieldError error={fieldErrors.status} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Progress ({form.progress}%)
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min="0"
              max="100"
              value={form.progress}
              onChange={(e) => handleFieldChange('progress', Number(e.target.value))}
              className="w-full accent-neutral-900 dark:accent-neutral-100"
            />
            <input
              type="number"
              min="0"
              max="100"
              value={form.progress}
              onChange={(e) => handleFieldChange('progress', e.target.value)}
              className="w-20 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1.5 text-sm text-neutral-900 dark:text-neutral-100"
            />
          </div>
          <FieldError error={fieldErrors.progress} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Start Date
          </label>
          <input
            type="date"
            value={form.start_date}
            onChange={(e) => handleFieldChange('start_date', e.target.value)}
            className={inputClass}
          />
          <FieldError error={fieldErrors.start_date} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Expected Completion Date
          </label>
          <input
            type="date"
            value={form.expected_completion_date}
            onChange={(e) => handleFieldChange('expected_completion_date', e.target.value)}
            className={inputClass}
          />
          <FieldError error={fieldErrors.expected_completion_date} />
        </div>

        {form.status === 'completed' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Actual Completed Date
            </label>
            <input
              type="date"
              value={form.actual_completed_date}
              onChange={(e) => handleFieldChange('actual_completed_date', e.target.value)}
              className={inputClass}
            />
            <FieldError error={fieldErrors.actual_completed_date} />
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </Button>
      </div>
    </form>
  )
}

export default ProjectForm
