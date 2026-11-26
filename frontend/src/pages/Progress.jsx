import { useEffect, useState } from 'react'
import { getProgressHistory, getProgressDetail } from '../services/progressService'
import { getAllCourses } from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import Pagination from '../components/Pagination'

function Progress() {
  const [items, setItems] = useState([])
  const [courses, setCourses] = useState([])
  const [selectedCourse, setSelectedCourse] = useState('')
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    getAllCourses()
      .then(setCourses)
      .catch(() => {})
  }, [])

  useEffect(() => {
    let active = true
    const params = { page }
    if (selectedCourse) params.course = selectedCourse

    getProgressHistory(params)
      .then((data) => {
        if (!active) return
        setItems(data.results || [])
        setCount(data.count || 0)
        setHasNext(Boolean(data.next))
        setHasPrevious(Boolean(data.previous))
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load progress history.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page, selectedCourse])

  const handleViewDetail = async (id) => {
    setDetailLoading(true)
    setError('')
    try {
      const data = await getProgressDetail(id)
      setDetail(data)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load progress entry.')
      setError(parsed.message)
    } finally {
      setDetailLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200">Progress History</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Read-only log of progress snapshots recorded when courses are created or updated.
          </p>
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="progress-course-filter" className="mb-1 block text-xs font-medium text-neutral-500">
            Filter by course
          </label>
          <select
            id="progress-course-filter"
            value={selectedCourse}
            onChange={(e) => {
              setSelectedCourse(e.target.value)
              setPage(1)
            }}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 focus:border-neutral-600 dark:focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-600 dark:focus:ring-neutral-400"
          >
            <option value="" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">
                {course.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ErrorAlert message={error} />

      {detail && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
              Snapshot #{detail.id}
            </h2>
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="rounded-md border border-neutral-200 dark:border-neutral-800 px-2.5 py-1 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
            >
              Close
            </button>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-neutral-500">Course</dt>
              <dd className="text-neutral-800 dark:text-neutral-200">{detail.course_title}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Progress</dt>
              <dd className="text-neutral-800 dark:text-neutral-200">{detail.progress}%</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Recorded At</dt>
              <dd className="text-neutral-800 dark:text-neutral-200">{new Date(detail.recorded_at).toLocaleString()}</dd>
            </div>
          </dl>
        </section>
      )}

      {loading ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 text-sm text-neutral-500">
          Loading progress history...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-8 text-center text-sm text-neutral-500">
          No progress entries found.
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs uppercase tracking-wider text-neutral-500">
                  <th className="pb-3 font-medium">Course</th>
                  <th className="pb-3 font-medium">Progress</th>
                  <th className="pb-3 font-medium">Recorded</th>
                  <th className="pb-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4 font-medium text-neutral-800 dark:text-neutral-200">{item.course_title}</td>
                    <td className="py-3 pr-4 text-neutral-800 dark:text-neutral-200">{item.progress}%</td>
                    <td className="py-3 pr-4 text-neutral-500">
                      {new Date(item.recorded_at).toLocaleString()}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        disabled={detailLoading}
                        onClick={() => handleViewDetail(item.id)}
                        className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-2.5 py-1 text-xs text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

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

export default Progress
