import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  createProject,
  deleteProject,
  getAllProjects,
  getProjects,
  patchProject,
} from '../services/projectService'
import { isDesktop } from '../services/desktopUtils'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'
import ProjectForm from '../components/projects/ProjectForm'

const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

function Projects() {
  const desktop = isDesktop()
  const [projects, setProjects] = useState([])
  const [allProjects, setAllProjects] = useState([])
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [techFilter, setTechFilter] = useState('')
  const [ordering, setOrdering] = useState('-created_at')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const loadProjects = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, ordering }
      if (search.trim()) params.search = search.trim()
      if (statusFilter) params.status = statusFilter
      if (techFilter) params.technology = techFilter

      const [paged, all] = await Promise.all([
        getProjects(params),
        getAllProjects(),
      ])
      setProjects(paged.results || [])
      setCount(paged.count || 0)
      setHasNext(Boolean(paged.next))
      setHasPrevious(Boolean(paged.previous))
      setAllProjects(all)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load projects.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [page, ordering, search, statusFilter, techFilter])

  useEffect(() => {
    let active = true
    const params = { page, ordering }
    if (search.trim()) params.search = search.trim()
    if (statusFilter) params.status = statusFilter
    if (techFilter) params.technology = techFilter

    Promise.all([getProjects(params), getAllProjects()])
      .then(([paged, all]) => {
        if (!active) return
        setProjects(paged.results || [])
        setCount(paged.count || 0)
        setHasNext(Boolean(paged.next))
        setHasPrevious(Boolean(paged.previous))
        setAllProjects(all)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load projects.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page, ordering, search, statusFilter, techFilter])

  const stats = useMemo(() => {
    const total = allProjects.length
    const notStarted = allProjects.filter((p) => p.status === 'not_started').length
    const inProgress = allProjects.filter((p) => p.status === 'in_progress').length
    const completed = allProjects.filter((p) => p.status === 'completed').length
    const overall =
      total > 0
        ? Math.round(
            allProjects.reduce((sum, p) => sum + (Number(p.progress) || 0), 0) / total
          )
        : 0
    return { total, notStarted, inProgress, completed, overall }
  }, [allProjects])

  const availableTechs = useMemo(() => {
    const map = new Map()
    allProjects.forEach((p) => {
      ;(p.technologies || []).forEach((tech) => {
        if (typeof tech === 'string' && tech.trim()) {
          const key = tech.trim().toLowerCase()
          if (!map.has(key)) map.set(key, tech.trim())
        }
      })
    })
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [allProjects])

  const handleCreate = async (payload) => {
    await createProject(payload)
    setShowCreateForm(false)
    setPage(1)
    setNotice('Project created successfully.')
    await loadProjects()
  }

  const handleUpdate = async (payload) => {
    if (!editingProject) return
    await patchProject(editingProject.id, payload)
    setEditingProject(null)
    setNotice('Project updated successfully.')
    await loadProjects()
  }

  const handleDelete = async (id) => {
    try {
      await deleteProject(id)
      setConfirmDeleteId(null)
      setNotice('Project deleted.')
      await loadProjects()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete project.')
      setError(parsed.message)
    }
  }

  const handleOpenVsCode = async (project) => {
    if (!desktop || !window.protrackerDesktop?.projects) {
      return
    }
    try {
      let targetPath = project.local_path
      if (!targetPath) {
        const picked = await window.protrackerDesktop.projects.pickDirectory()
        if (picked?.canceled || !picked?.path) return
        targetPath = picked.path
        const updated = await patchProject(project.id, { local_path: targetPath })
        setProjects((prev) =>
          prev.map((item) => (item.id === project.id ? updated : item))
        )
        setNotice('Project folder linked.')
      }
      await window.protrackerDesktop.projects.openInVsCode(targetPath)
    } catch (err) {
      setError(err?.message || 'Unable to open project in VS Code.')
    }
  }

  const selectClass =
    'rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Manage software projects, track manual progress, and detect technologies from GitHub."
        actions={
          <Button
            onClick={() => {
              setEditingProject(null)
              setShowCreateForm((prev) => !prev)
            }}
          >
            {showCreateForm ? 'Close Form' : 'New Project'}
          </Button>
        }
      />

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <ErrorAlert message={error} />

      {/* Stats */}
      <div className="grid grid-cols-2 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Total Projects', value: stats.total },
          { label: 'Not Started', value: stats.notStarted },
          { label: 'In Progress', value: stats.inProgress },
          { label: 'Completed', value: stats.completed },
          { label: 'Overall Progress', value: `${stats.overall}%` },
        ].map((item) => (
          <div key={item.label} className="p-4">
            <p className="text-xs font-medium text-neutral-500">{item.label}</p>
            <p className="mt-1.5 text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {showCreateForm && (
        <Card>
          <CardHeader title="Create Project" />
          <CardContent>
            <ProjectForm
              onSubmit={handleCreate}
              onCancel={() => setShowCreateForm(false)}
              submitLabel="Create Project"
            />
          </CardContent>
        </Card>
      )}

      {editingProject && (
        <Card>
          <CardHeader title={`Edit: ${editingProject.title}`} />
          <CardContent>
            <ProjectForm
              key={editingProject.id}
              initialProject={editingProject}
              onSubmit={handleUpdate}
              onCancel={() => setEditingProject(null)}
              submitLabel="Save Changes"
            />
          </CardContent>
        </Card>
      )}

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search projects..."
          className={selectClass}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          className={selectClass}
        >
          <option value="">All Statuses</option>
          <option value="not_started">Not Started</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={techFilter}
          onChange={(e) => {
            setTechFilter(e.target.value)
            setPage(1)
          }}
          className={selectClass}
        >
          <option value="">All Technologies</option>
          {availableTechs.map((tech) => (
            <option key={tech} value={tech}>
              {tech}
            </option>
          ))}
        </select>
        <select
          value={ordering}
          onChange={(e) => {
            setOrdering(e.target.value)
            setPage(1)
          }}
          className={selectClass}
        >
          <option value="-created_at">Recently Created</option>
          <option value="-updated_at">Recently Updated</option>
          <option value="-progress">Highest Progress</option>
          <option value="progress">Lowest Progress</option>
        </select>
      </div>

      {loading ? (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading projects...
          </CardContent>
        </Card>
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Create your first project or adjust your search and filter criteria."
          action={
            <Button onClick={() => setShowCreateForm(true)}>New Project</Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {projects.map((project) => (
            <Card key={project.id}>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/projects/${project.id}`}
                        className="text-base font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
                      >
                        {project.title}
                      </Link>
                      <Badge tone={project.status === 'completed' ? 'solid' : 'neutral'}>
                        {STATUS_LABELS[project.status] || project.status}
                      </Badge>
                    </div>
                    {project.short_description && (
                      <p className="text-sm text-neutral-600 dark:text-neutral-400">
                        {project.short_description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/projects/${project.id}`}
                      className="inline-flex h-8 items-center rounded-md border border-neutral-200 dark:border-neutral-800 px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                    >
                      Details
                    </Link>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setShowCreateForm(false)
                        setEditingProject(project)
                      }}
                    >
                      Edit
                    </Button>
                    {confirmDeleteId === project.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleDelete(project.id)}
                        >
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(project.id)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>

                {Array.isArray(project.technologies) && project.technologies.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {project.technologies.map((tech) => (
                      <Badge key={tech}>{tech}</Badge>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-500">Progress</span>
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {project.progress}%
                    </span>
                  </div>
                  <ProgressBar value={project.progress} label={`${project.title} progress`} />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {project.github_url && (
                    <a
                      href={project.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-neutral-700 dark:text-neutral-300 underline hover:text-neutral-900 dark:hover:text-neutral-100"
                    >
                      GitHub Repo
                    </a>
                  )}
                  {project.live_url && (
                    <a
                      href={project.live_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-neutral-700 dark:text-neutral-300 underline hover:text-neutral-900 dark:hover:text-neutral-100"
                    >
                      Live Project
                    </a>
                  )}
                  {desktop && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleOpenVsCode(project)}
                    >
                      {project.local_path ? 'Open in VS Code' : 'Link Folder & Open in VS Code'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}

          <Pagination
            page={page}
            count={count}
            hasNext={hasNext}
            hasPrevious={hasPrevious}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  )
}

export default Projects
