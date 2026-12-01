const STORAGE_KEY = 'shine-project-submissions'
const pending = new Map()

function localCopy(submission) {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...current, submission].slice(-100)))
    return true
  } catch {
    return false
  }
}

async function send(type, payload) {
  const submission = {
    id: crypto.randomUUID(),
    type,
    submitted_at: new Date().toISOString(),
    payload,
  }

  try {
    const response = await fetch('/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) throw new Error(`Submission endpoint returned ${response.status}`)
    const result = await response.json()
    if (!result.saved || result.data?.public_id !== submission.id) throw new Error('Invalid receipt')
    return result
  } catch (error) {
    if (!localCopy(submission)) throw error
    return { data: { public_id: submission.id }, saved_locally: true }
  }
}

export function submitSubmission(type, payload) {
  const key = JSON.stringify([type, payload])
  if (pending.has(key)) return pending.get(key)
  const request = send(type, payload).finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}
