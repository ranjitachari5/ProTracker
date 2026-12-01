import { Link } from 'react-router-dom'
import { LEGAL_EFFECTIVE_DATE, TERMS_VERSION } from '../constants/legal'
import ThemeToggle from '../components/ThemeToggle'
import { Card, CardContent } from '../components/ui/Card'

function Terms() {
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
              Version {TERMS_VERSION} • Effective {LEGAL_EFFECTIVE_DATE}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            Terms &amp; Conditions
          </h1>
          <p className="text-sm text-neutral-500">
            Please read these Terms &amp; Conditions carefully before using ProTracker.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                1. Acceptance of Terms
              </h2>
              <p>
                By creating an account or using ProTracker, you agree to be bound by these
                Terms &amp; Conditions and our{' '}
                <Link to="/privacy" className="underline underline-offset-4">
                  Privacy Policy
                </Link>
                . If you do not agree, do not register or use the service.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                2. Account Responsibilities
              </h2>
              <p>
                You are responsible for maintaining the confidentiality of your account
                credentials and for all activities recorded under your account. You agree
                to provide accurate registration details and to notify us if you suspect
                unauthorized access.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                3. Acceptable Use
              </h2>
              <p>
                ProTracker is designed for personal learning, project tracking, and
                internship application organization. You agree not to misuse the platform,
                attempt unauthorized access to other users&apos; data, or interfere with
                service availability or third-party integrations.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                4. Your Content
              </h2>
              <p>
                You retain ownership of the courses, notes, project metadata, and
                internship records you enter into ProTracker. You are solely responsible
                for any external URLs or files you choose to store or link.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                5. Changes &amp; Renewed Consent
              </h2>
              <p>
                We may update these Terms &amp; Conditions from time to time. When
                material changes occur, we will increment the document version and may
                prompt you to review and accept the updated terms.
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default Terms
