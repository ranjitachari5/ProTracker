export function parseApiError(err, fallback = 'An unexpected error occurred.') {
  const data = err?.response?.data
  if (!data) {
    return { message: err?.message || fallback, fieldErrors: {} }
  }

  if (typeof data === 'string') {
    return { message: data, fieldErrors: {} }
  }

  const fieldErrors = {}
  const messages = []

  if (data.detail) {
    messages.push(Array.isArray(data.detail) ? data.detail.join(' ') : String(data.detail))
  }

  if (data.non_field_errors) {
    const text = Array.isArray(data.non_field_errors)
      ? data.non_field_errors.join(' ')
      : String(data.non_field_errors)
    messages.push(text)
  }

  Object.entries(data).forEach(([key, value]) => {
    if (key === 'detail' || key === 'non_field_errors') return
    const text = Array.isArray(value) ? value.join(' ') : String(value)
    fieldErrors[key] = text
  })

  if (messages.length === 0 && Object.keys(fieldErrors).length > 0) {
    messages.push('Please fix the highlighted fields.')
  }

  return {
    message: messages.join(' ') || fallback,
    fieldErrors,
  }
}
