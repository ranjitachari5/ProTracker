import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createInternship,
  deleteInternship,
  fetchInternshipResume,
  getAllInternships,
  getInternships,
  patchInternship,
} from '../services/internshipService'
import { isDesktop } from '../services/desktopUtils'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/Pagination'

const STATUS_OPTIONS = [
  { value: 'applied', label: 'Applied' },
  { value: 'interview_scheduled', label: 'Interview Scheduled' },
  { value: 'selected', label: 'Selected' },
  { value: 'rejected', label: 'Rejected' },
]

const STATUS_LABELS = {
  applied: 'Applied',
  interview_scheduled: 'Interview Scheduled',
  selected: 'Selected',
  rejected: 'Rejected',
}

const emptyForm = {
  company_name: '',
  company_website: '',
  role: '',
  status: 'applied',
  resumeFile: null,
}

function Internships() {
  const desktop = isDesktop()
  const [internships, setInternships] = useState([])
  const [allInternships, setAllInternships] = useState([])
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  const [selectedItem, setSelectedItem] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewTitle, setPreviewTitle] = useState('')

  const loadInternships = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page }
      if (search.trim()) params.search = search.trim()
      if (statusFilter) params.status = statusFilter

      const [paged, all] = await Promise.all([
        getInternships(params),
        getAllInternships(),
      ])
      setInternships(paged.results || [])
      setCount(paged.count || 0)
      setHasNext(Boolean(paged.next))
      setHasPrevious(Boolean(paged.previous))
      setAllInternships(all)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load internship applications.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [page, search, statusFilter])

  useEffect(() => {
    let active = true
    const params = { page }
    if (search.trim()) params.search = search.trim()
    if (statusFilter) params.status = statusFilter

    Promise.all([getInternships(params), getAllInternships()])
      .then(([paged, all]) => {
        if (!active) return
        setInternships(paged.results || [])
        setCount(paged.count || 0)
        setHasNext(Boolean(paged.next))
        setHasPrevious(Boolean(paged.previous))
        setAllInternships(all)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load internship applications.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page, search, statusFilter])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const stats = useMemo(() => {
    const total = allInternships.length
    const applied = allInternships.filter((i) => i.status === 'applied').length
    const interviewScheduled = allInternships.filter(
      (i) => i.status === 'interview_scheduled'
    ).length
    const selected = allInternships.filter((i) => i.status === 'selected').length
    const rejected = allInternships.filter((i) => i.status === 'rejected').length
    return { total, applied, interviewScheduled, selected, rejected }
  }, [allInternships])

  const openCreateForm = () => {
    setEditingItem(null)
    setForm(emptyForm)
    setFormError('')
    setFieldErrors({})
    setShowForm((prev) => !prev)
  }

  const openEditForm = (item) => {
    setEditingItem(item)
    setForm({
      company_name: item.company_name || '',
      company_website: item.company_website || '',
      role: item.role || '',
      status: item.status || 'applied',
      resumeFile: null,
    })
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    setFieldErrors({})

    const nextErrors = {}
    if (form.company_name.trim().length < 2) {
      nextErrors.company_name = 'Company name must be at least 2 characters.'
    }
    if (form.role.trim().length < 2) {
      nextErrors.role = 'Role must be at least 2 characters.'
    }
    if (form.resumeFile) {
      if (!form.resumeFile.name.toLowerCase().endsWith('.pdf')) {
        nextErrors.resume = 'Only PDF files (.pdf) are allowed.'
      } else if (form.resumeFile.size > 5 * 1024 * 1024) {
        nextErrors.resume = 'Resume file size must not exceed 5 MB.'
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    const payload = {
      company_name: form.company_name.trim(),
      company_website: form.company_website.trim(),
      role: form.role.trim(),
      status: form.status,
      resumeFile: desktop ? form.resumeFile : null,
    }

    setSubmitting(true)
    try {
      if (editingItem) {
        await patchInternship(editingItem.id, payload)
        setNotice('Internship application updated.')
      } else {
        await createInternship(payload)
        setPage(1)
        setNotice('Internship application added.')
      }
      setShowForm(false)
      setEditingItem(null)
      setForm(emptyForm)
      await loadInternships()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save internship application.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async (item, newStatus) => {
    setError('')
    try {
      await patchInternship(item.id, { status: newStatus })
      setNotice(`Updated status for ${item.company_name}.`)
      await loadInternships()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update application status.')
      setError(parsed.message)
    }
  }

  const handleDelete = async (id) => {
    try {
      await deleteInternship(id)
      setConfirmDeleteId(null)
      if (selectedItem?.id === id) setSelectedItem(null)
      setNotice('Internship application deleted.')
      await loadInternships()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete internship application.')
      setError(parsed.message)
    }
  }

  const handlePreviewResume = async (item) => {
    setError('')
    try {
      const blob = await fetchInternshipResume(item.id, { download: false })
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      const nextUrl = URL.createObjectURL(blob)
      setPreviewUrl(nextUrl)
      setPreviewTitle(`${item.company_name} — ${item.resume_filename || 'Resume.pdf'}`)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to preview resume.')
      setError(parsed.message)
    }
  }

  const handleDownloadResume = async (item) => {
    setError('')
    try {
      const blob = await fetchInternshipResume(item.id, { download: true })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = item.resume_filename || 'resume.pdf'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to download resume.')
      setError(parsed.message)
    }
  }

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl('')
    setPreviewTitle('')
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Internships"
        description="Track submitted internship applications, uploaded resumes, and interview progress."
        actions={
          <Button onClick={openCreateForm}>
            {showForm ? 'Close Form' : 'Add Application'}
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
          { label: 'Total Applications', value: stats.total },
          { label: 'Applied', value: stats.applied },
          { label: 'Interview Scheduled', value: stats.interviewScheduled },
          { label: 'Selected', value: stats.selected },
          { label: 'Rejected', value: stats.rejected },
        ].map((item) => (
          <div key={item.label} className="p-4">
            <p className="text-xs font-medium text-neutral-500">{item.label}</p>
            <p className="mt-1.5 text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {showForm && (
        <Card>
          <CardHeader
            title={
              editingItem
                ? `Edit Application: ${editingItem.company_name}`
                : 'Add Internship Application'
            }
          />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <ErrorAlert message={formError} />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    value={form.company_name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, company_name: e.target.value }))
                    }
                    placeholder="e.g. Acme Corp"
                    className={inputClass}
                  />
                  <FieldError error={fieldErrors.company_name} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Role *
                  </label>
                  <input
                    type="text"
                    value={form.role}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, role: e.target.value }))
                    }
                    placeholder="e.g. Software Engineering Intern"
                    className={inputClass}
                  />
                  <FieldError error={fieldErrors.role} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Company Website
                  </label>
                  <input
                    type="url"
                    value={form.company_website}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, company_website: e.target.value }))
                    }
                    placeholder="https://company.com"
                    className={inputClass}
                  />
                  <FieldError error={fieldErrors.company_website} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Application Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, status: e.target.value }))
                    }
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

                {desktop && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Resume (PDF only, stored locally on this computer, max 5 MB)
                      {editingItem?.has_resume
                        ? ` — Current: ${editingItem.resume_filename}`
                        : ''}
                    </label>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          resumeFile: e.target.files?.[0] || null,
                        }))
                      }
                      className="block w-full text-sm text-neutral-700 dark:text-neutral-300 file:mr-3 file:rounded-md file:border file:border-neutral-200 dark:file:border-neutral-800 file:bg-white dark:file:bg-neutral-950 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-neutral-900 dark:file:text-neutral-100"
                    />
                    <FieldError error={fieldErrors.resume} />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setShowForm(false)
                    setEditingItem(null)
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? 'Saving...'
                    : editingItem
                      ? 'Save Changes'
                      : 'Add Application'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Filter */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search by company or role..."
          className={inputClass}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          className={inputClass}
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {previewUrl && (
        <Card>
          <CardHeader
            title={previewTitle}
            action={
              <Button size="sm" variant="secondary" onClick={closePreview}>
                Close Preview
              </Button>
            }
          />
          <CardContent>
            <iframe
              src={previewUrl}
              title={previewTitle}
              className="h-[520px] w-full rounded-md border border-neutral-200 dark:border-neutral-800"
            />
          </CardContent>
        </Card>
      )}

      {selectedItem && (
        <Card>
          <CardHeader
            title={`${selectedItem.company_name} — Details`}
            action={
              <Button size="sm" variant="ghost" onClick={() => setSelectedItem(null)}>
                Close
              </Button>
            }
          />
          <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-neutral-500">Role</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                {selectedItem.role}
              </p>
            </div>
            <div>
              <p className="text-xs text-neutral-500">Status</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                {STATUS_LABELS[selectedItem.status] || selectedItem.status}
              </p>
            </div>
            <div>
              <p className="text-xs text-neutral-500">Company Website</p>
              {selectedItem.company_website ? (
                <a
                  href={selectedItem.company_website}
                  target="_blank"
                  rel="noreferrer"
                  className="text-neutral-900 dark:text-neutral-100 underline"
                >
                  {selectedItem.company_website}
                </a>
              ) : (
                <p className="text-neutral-500">—</p>
              )}
            </div>
            {desktop && (
              <div>
                <p className="text-xs text-neutral-500">Local Resume</p>
                <p className="font-medium text-neutral-900 dark:text-neutral-100">
                  {selectedItem.resume_filename || 'None saved locally'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {loading ? (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading internship applications...
          </CardContent>
        </Card>
      ) : internships.length === 0 ? (
        <EmptyState
          title="No internship applications found"
          description="Add your first internship application or adjust your search and filter."
          action={
            <Button onClick={openCreateForm}>Add Application</Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {internships.map((item) => {
            const isInterview = item.status === 'interview_scheduled'
            return (
              <Card
                key={item.id}
                className={
                  isInterview
                    ? 'border-amber-400 bg-amber-50/40 dark:border-amber-500/60 dark:bg-amber-950/20'
                    : ''
                }
              >
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.company_name}
                        </h3>
                        <Badge
                          tone={
                            item.status === 'selected' || isInterview ? 'solid' : 'neutral'
                          }
                        >
                          {STATUS_LABELS[item.status] || item.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400">
                        {item.role}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Status for ${item.company_name}`}
                        value={item.status}
                        onChange={(e) => handleStatusChange(item, e.target.value)}
                        className="h-8 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 text-xs text-neutral-900 dark:text-neutral-100"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedItem(item)}
                      >
                        Details
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openEditForm(item)}
                      >
                        Edit
                      </Button>
                      {confirmDeleteId === item.id ? (
                        <>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => handleDelete(item.id)}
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
                          onClick={() => setConfirmDeleteId(item.id)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-600 dark:text-neutral-400">
                    {item.company_website && (
                      <a
                        href={item.company_website}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-neutral-800 dark:text-neutral-200 underline"
                      >
                        Company Website
                      </a>
                    )}
                    {desktop && (
                      item.has_resume ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Resume: {item.resume_filename}</span>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handlePreviewResume(item)}
                          >
                            Preview PDF
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleDownloadResume(item)}
                          >
                            Download
                          </Button>
                        </div>
                      ) : (
                        <span>No local resume</span>
                      )
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}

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

export default Internships
