import { Link } from 'react-router-dom'
import { LEGAL_EFFECTIVE_DATE, PRIVACY_VERSION } from '../constants/legal'
import ThemeToggle from '../components/ThemeToggle'
import { Card, CardContent } from '../components/ui/Card'

function Privacy() {
  return (
    <div className="relative min-h-screen bg-white dark:bg-neutral-950 px-4 py-10 text-neutral-900 dark:text-neutral-100 sm:px-6">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="mx-auto max-w-3xl space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/register"
              className="text-sm font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 underline underline-offset-4"
            >
              Back to Create Account
            </Link>
            <span className="text-xs font-medium text-neutral-500">
              Version {PRIVACY_VERSION} • Effective {LEGAL_EFFECTIVE_DATE}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            Privacy Policy
          </h1>
          <p className="text-sm text-neutral-500">
            How ProTracker handles your account, learning, project, and internship data.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                1. Information We Collect
              </h2>
              <p>
                We collect only the information needed to provide ProTracker: your
                username, email address, authentication credentials (or Google account
                identifier when using Google Sign-In), consent acceptance records
                (accepted versions and timestamp), and the courses, goals, sessions,
                projects, and internship entries you create.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                2. How We Use Your Data
              </h2>
              <p>
                Your data is used strictly to operate and sync your ProTracker workspace,
                calculate learning and project statistics, and verify legal consent
                compliance. We do not sell or rent your personal information.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                3. Security &amp; Local Storage
              </h2>
              <p>
                Authentication uses JWT tokens. In the ProTracker desktop application,
                credentials are encrypted via Electron safeStorage, and internship resume
                PDFs are stored locally on your device rather than uploaded to the remote
                database.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                4. Data Access &amp; Deletion
              </h2>
              <p>
                All user records are scoped to your authenticated account. You can edit or
                delete your courses, projects, goals, sessions, and internship records at
                any time.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                5. Policy Updates
              </h2>
              <p>
                If we make material updates to this Privacy Policy, we will update the
                version number and request your renewed consent when required. See also
                our{' '}
                <Link to="/terms" className="underline underline-offset-4">
                  Terms &amp; Conditions
                </Link>
                .
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default Privacy
