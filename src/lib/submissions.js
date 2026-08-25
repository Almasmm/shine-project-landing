const STORAGE_KEY = 'shine-project-submissions'

function localCopy(submission) {
  const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...current, submission].slice(-100)))
}

export async function submitSubmission(type, payload) {
  const submission = {
    id: crypto.randomUUID(),
    type,
    submitted_at: new Date().toISOString(),
    payload,
  }

  localCopy(submission)

  try {
    const response = await fetch('/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
    })
    if (!response.ok) throw new Error(`Submission endpoint returned ${response.status}`)
    return await response.json()
  } catch {
    return { data: { public_id: submission.id }, saved_locally: true, email_sent: false }
  }
}
