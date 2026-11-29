export const isDesktop = () => Boolean(window.protrackerDesktop?.isDesktop)

export async function runDesktop(promise) {
  try {
    return await promise
  } catch (err) {
    const msg = err?.message || ''
    const jsonStart = msg.indexOf('{')
    if (jsonStart !== -1) {
      try {
        const parsed = JSON.parse(msg.slice(jsonStart))
        if (parsed?.type === 'validation' && parsed.errors) {
          const mapped = new Error('Validation failed')
          mapped.response = { data: parsed.errors }
          throw mapped
        }
      } catch (parseErr) {
        if (parseErr?.response) throw parseErr
      }
    }
    const cleaned = msg.replace(
      /^Error invoking remote method '[^']+':\s*(Error:\s*)?/,
      ''
    )
    throw new Error(cleaned || msg, { cause: err })
  }
}
