import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  deleteProject,
  detectProjectTechnologies,
  getProject,
  patchProject,
} from '../services/projectService'
import { isDesktop } from '../services/desktopUtils'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import PageHeader from '../components/ui/PageHeader'
import ProgressBar from '../components/ProgressBar'
import ProjectForm from '../components/projects/ProjectForm'

const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const desktop = isDesktop()

  const [project, setProject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [progressDraft, setProgressDraft] = useState(0)
  const [statusDraft, setStatusDraft] = useState('not_started')
  const [actualDateDraft, setActualDateDraft] = useState('')
  const [savingQuick, setSavingQuick] = useState(false)
  const [refreshingTech, setRefreshingTech] = useState(false)

  useEffect(() => {
    let active = true
    getProject(id)
      .then((data) => {
        if (!active) return
        setProject(data)
        setProgressDraft(data.progress ?? 0)
        setStatusDraft(data.status || 'not_started')
        setActualDateDraft(data.actual_completed_date || '')
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load project details.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [id])

  const handleQuickSave = async () => {
    if (!project) return
    setSavingQuick(true)
    setError('')
    setNotice('')
    try {
      const updated = await patchProject(project.id, {
        progress: Math.max(0, Math.min(100, Math.round(Number(progressDraft) || 0))),
        status: statusDraft,
        actual_completed_date: actualDateDraft || null,
      })
      setProject(updated)
      setProgressDraft(updated.progress ?? 0)
      setStatusDraft(updated.status)
      setActualDateDraft(updated.actual_completed_date || '')
      setNotice('Progress and status updated.')
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update project.')
      setError(parsed.message)
    } finally {
      setSavingQuick(false)
    }
  }

  const handleRefreshTechnologies = async () => {
    if (!project?.github_url) return
    if (
      Array.isArray(project.technologies) &&
      project.technologies.length > 0 &&
      !window.confirm(
        'Replace the current technology list with technologies detected from GitHub?'
      )
    ) {
      return
    }
    setRefreshingTech(true)
    setError('')
    setNotice('')
    try {
      const detected = await detectProjectTechnologies(project.github_url)
      const updated = await patchProject(project.id, {
        technologies: detected.technologies || [],
      })
      setProject(updated)
      setNotice('Technologies refreshed from GitHub.')
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to refresh technologies from GitHub.')
      setError(parsed.message)
    } finally {
      setRefreshingTech(false)
    }
  }

  const handleFormUpdate = async (payload) => {
    const updated = await patchProject(project.id, payload)
    setProject(updated)
    setProgressDraft(updated.progress ?? 0)
    setStatusDraft(updated.status)
    setActualDateDraft(updated.actual_completed_date || '')
    setEditing(false)
    setNotice('Project updated.')
  }

  const handleDelete = async () => {
    try {
      await deleteProject(project.id)
      navigate('/projects', { replace: true })
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete project.')
      setError(parsed.message)
    }
  }

  const handleOpenVsCode = async () => {
    if (!desktop || !window.protrackerDesktop?.projects) return
    try {
      let targetPath = project?.local_path
      if (!targetPath) {
        const picked = await window.protrackerDesktop.projects.pickDirectory()
        if (picked?.canceled || !picked?.path) return
        targetPath = picked.path
        const updated = await patchProject(project.id, { local_path: targetPath })
        setProject(updated)
        setNotice('Project folder linked.')
      }
      await window.protrackerDesktop.projects.openInVsCode(targetPath)
    } catch (err) {
      setError(err?.message || 'Could not launch VS Code.')
    }
  }

  const handleInitGit = async () => {
    if (!desktop || !project?.local_path) return
    try {
      const res = await window.protrackerDesktop.projects.initGitRepo(project.local_path)
      setNotice(res?.message || 'Git repository initialized.')
    } catch (err) {
      setError(err?.message || 'Failed to initialize Git repository.')
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="text-sm text-neutral-500">
          Loading project details...
        </CardContent>
      </Card>
    )
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <ErrorAlert message={error || 'Project not found.'} />
        <Link
          to="/projects"
          className="text-sm font-medium text-neutral-900 dark:text-neutral-100 underline"
        >
          Back to Projects
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.title}
        description={project.short_description || 'No description provided.'}
        actions={
          <>
            <Link
              to="/projects"
              className="inline-flex h-9 items-center rounded-md border border-neutral-200 dark:border-neutral-800 px-4 text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
            >
              Back
            </Link>
            <Button variant="secondary" onClick={() => setEditing((prev) => !prev)}>
              {editing ? 'Cancel Edit' : 'Edit Project'}
            </Button>
            {confirmDelete ? (
              <>
                <Button variant="danger" onClick={handleDelete}>
                  Confirm Delete
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
          </>
        }
      />

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <ErrorAlert message={error} />

      {editing ? (
        <Card>
          <CardHeader title="Edit Project" />
          <CardContent>
            <ProjectForm
              initialProject={project}
              onSubmit={handleFormUpdate}
              onCancel={() => setEditing(false)}
              submitLabel="Save Changes"
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Progress & Status"
              action={
                <Badge tone={project.status === 'completed' ? 'solid' : 'neutral'}>
                  {STATUS_LABELS[project.status] || project.status}
                </Badge>
              }
            />
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-500">Manual Progress</span>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {progressDraft}%
                  </span>
                </div>
                <ProgressBar value={progressDraft} label="Project progress" heightClass="h-2.5" />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Progress (0–100%)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={progressDraft}
                      onChange={(e) => setProgressDraft(Number(e.target.value))}
                      className="w-full accent-neutral-900 dark:accent-neutral-100"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={progressDraft}
                      onChange={(e) => setProgressDraft(Number(e.target.value))}
                      className="w-20 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1.5 text-sm text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Status
                  </label>
                  <select
                    value={statusDraft}
                    onChange={(e) => setStatusDraft(e.target.value)}
                    className="w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="not_started">Not Started</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                {statusDraft === 'completed' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Actual Completed Date
                    </label>
                    <input
                      type="date"
                      value={actualDateDraft}
                      onChange={(e) => setActualDateDraft(e.target.value)}
                      className="w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <Button onClick={handleQuickSave} disabled={savingQuick}>
                  {savingQuick ? 'Saving...' : 'Update Progress & Status'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Technologies"
                action={
                  project.github_url && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={refreshingTech}
                      onClick={handleRefreshTechnologies}
                    >
                      {refreshingTech ? 'Refreshing...' : 'Refresh from GitHub'}
                    </Button>
                  )
                }
              />
              <CardContent>
                {Array.isArray(project.technologies) && project.technologies.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {project.technologies.map((tech) => (
                      <Badge key={tech}>{tech}</Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-neutral-500">
                    No technologies listed yet. Click Edit Project to add tags or detect from GitHub.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Links & Timeline" />
              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-3">
                  {project.github_url && (
                    <a
                      href={project.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center rounded-md border border-neutral-200 dark:border-neutral-800 px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                    >
                      Open GitHub Repository
                    </a>
                  )}
                  {project.live_url && (
                    <a
                      href={project.live_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center rounded-md border border-neutral-200 dark:border-neutral-800 px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                    >
                      Open Live Deployment
                    </a>
                  )}
                  {desktop && (
                    <>
                      <Button size="sm" variant="secondary" onClick={handleOpenVsCode}>
                        {project.local_path ? 'Open in VS Code' : 'Link Folder & Open in VS Code'}
                      </Button>
                      {project.local_path && (
                        <Button size="sm" variant="secondary" onClick={handleInitGit}>
                          Initialize Git Repo
                        </Button>
                      )}
                    </>
                  )}
                </div>

                {desktop && project.local_path && (
                  <p className="font-mono text-xs text-neutral-500 break-all">
                    Local Folder: {project.local_path}
                  </p>
                )}

                <dl className="grid grid-cols-2 gap-2 border-t border-neutral-200 dark:border-neutral-800 pt-3 text-xs">
                  <div>
                    <dt className="text-neutral-500">Start Date</dt>
                    <dd className="font-medium text-neutral-900 dark:text-neutral-100">
                      {project.start_date || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-neutral-500">Expected Completion</dt>
                    <dd className="font-medium text-neutral-900 dark:text-neutral-100">
                      {project.expected_completion_date || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-neutral-500">Actual Completed</dt>
                    <dd className="font-medium text-neutral-900 dark:text-neutral-100">
                      {project.actual_completed_date || '—'}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

export default ProjectDetail
