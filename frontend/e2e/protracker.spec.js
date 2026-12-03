import { expect, test } from '@playwright/test'

test('register, login, add course, complete lesson, check dashboard, and logout', async ({
  page,
}) => {
  const courses = []
  const lessonsByCourse = {}
  let nextCourseId = 1
  let nextLessonId = 1

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname
    const method = request.method()

    if (pathname.endsWith('/auth/register/') && method === 'POST') {
      const body = request.postDataJSON()
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          user: { id: 1, username: body.username, email: body.email },
          access: 'e2e-access-token',
          refresh: 'e2e-refresh-token',
        }),
      })
    }

    if (pathname.endsWith('/auth/login/') && method === 'POST') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access: 'e2e-access-token',
          refresh: 'e2e-refresh-token',
        }),
      })
    }

    if (pathname.endsWith('/auth/me/') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 1, username: 'e2e_user', email: 'e2e@example.com' }),
      })
    }

    if (pathname.endsWith('/courses/') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          count: courses.length,
          next: null,
          previous: null,
          results: courses,
        }),
      })
    }

    if (pathname.endsWith('/courses/') && method === 'POST') {
      const body = request.postDataJSON()
      const created = {
        id: nextCourseId++,
        title: body.title,
        description: body.description || '',
        platform: body.platform || 'Others',
        course_url: body.course_url,
        progress: 0,
        status: 'not_started',
        created_at: new Date().toISOString(),
        completed_at: null,
      }
      courses.unshift(created)
      lessonsByCourse[created.id] = []
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      })
    }

    const courseMatch = pathname.match(/\/courses\/(\d+)\/$/)
    if (courseMatch && method === 'GET') {
      const id = Number(courseMatch[1])
      const found = courses.find((c) => c.id === id)
      return route.fulfill({
        status: found ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(found || { detail: 'Not found' }),
      })
    }

    const lessonsMatch = pathname.match(/\/courses\/(\d+)\/lessons\/$/)
    if (lessonsMatch) {
      const courseId = Number(lessonsMatch[1])
      if (method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(lessonsByCourse[courseId] || []),
        })
      }
      if (method === 'POST') {
        const body = request.postDataJSON()
        const lesson = {
          id: nextLessonId++,
          title: body.title,
          duration_seconds: Number(body.duration_seconds || 300),
          order: 1,
          is_completed: false,
        }
        lessonsByCourse[courseId].push(lesson)
        const course = courses.find((c) => c.id === courseId)
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ lesson, course }),
        })
      }
    }

    const lessonPatchMatch = pathname.match(/\/courses\/(\d+)\/lessons\/(\d+)\/$/)
    if (lessonPatchMatch && method === 'PATCH') {
      const courseId = Number(lessonPatchMatch[1])
      const lessonId = Number(lessonPatchMatch[2])
      const body = request.postDataJSON()
      const lesson = (lessonsByCourse[courseId] || []).find((l) => l.id === lessonId)
      if (lesson) {
        lesson.is_completed = Boolean(body.is_completed)
      }
      const course = courses.find((c) => c.id === courseId)
      if (course) {
        course.progress = lesson?.is_completed ? 100 : 0
        course.status = lesson?.is_completed ? 'completed' : 'not_started'
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ lesson, course, logged_minutes: 5 }),
      })
    }

    if (pathname.endsWith('/dashboard/') && method === 'GET') {
      const completed = courses.filter((c) => c.status === 'completed').length
      const overall =
        courses.length > 0
          ? Math.round(courses.reduce((s, c) => s + c.progress, 0) / courses.length)
          : 0
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          total_courses: courses.length,
          completed_courses: completed,
          in_progress_courses: 0,
          not_started_courses: courses.length - completed,
          overall_progress: overall,
          projects: { total_projects: 0, in_progress_projects: 0, completed_projects: 0 },
          internships: { total_applications: 0, interview_scheduled: 0, selected: 0 },
        }),
      })
    }

    if (pathname.endsWith('/dashboard/analytics/') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          distribution: { completed: 1, in_progress: 0, not_started: 0 },
          course_progress: courses,
          history: [],
          overall_progress: 100,
          recent_projects: [],
          recent_internships: [],
        }),
      })
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
    })
  })

  // 1. Register
  await page.goto('/register')
  await page.getByLabel(/username/i).fill('e2e_user')
  await page.getByLabel(/email/i).fill('e2e@example.com')
  await page.locator('#reg-password').fill('StrongPass123!')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /create account/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  // 2. Logout and Log in
  await page.getByRole('button', { name: /logout/i }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel(/username/i).fill('e2e_user')
  await page.locator('#password').fill('StrongPass123!')
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  // 3. Add a course
  await page.getByRole('link', { name: /^courses$/i }).click()
  await expect(page).toHaveURL(/\/courses/)
  await page.getByRole('button', { name: /add course/i }).first().click()
  await page.locator('#course-title').fill('Playwright E2E Course')
  await page.locator('#course-url').fill('https://example.com/pw')
  await page.getByRole('button', { name: /create course/i }).click()
  await expect(page.getByText('Playwright E2E Course')).toBeVisible()

  // 4. Open course, add & complete a lesson
  await page.getByRole('link', { name: 'Playwright E2E Course' }).click()
  await page.getByPlaceholder('Add a lesson manually...').fill('Lesson 1: Basics')
  await page.getByRole('button', { name: /^add$/i }).click()
  await expect(page.getByText('Lesson 1: Basics')).toBeVisible()
  await page.getByRole('checkbox').first().click()
  await expect(page.getByText('100%').first()).toBeVisible()

  // 5. Check dashboard
  await page.getByRole('link', { name: /overview/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByText('Playwright E2E Course')).toBeVisible()

  // 6. Log out
  await page.getByRole('button', { name: /logout/i }).click()
  await expect(page).toHaveURL(/\/login/)
})
