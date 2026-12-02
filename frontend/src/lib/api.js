const j = async (r) => {
  if (!r.ok) {
    // Surface the backend's own {"error": "..."} message when there is one.
    let detail = ''
    try { detail = (await r.json())?.error || '' } catch { /* non-JSON body */ }
    throw new Error(detail || `${r.status} ${r.statusText}`)
  }
  return r.json()
}

export const api = {
  patients: () => fetch('/api/patients').then(j),
  agents: () => fetch('/api/agents').then(j),
  beds: () => fetch('/api/beds').then(j),
  cases: () => fetch('/api/cases').then(j),
  audit: (limit = 500) => fetch(`/api/audit?limit=${limit}`).then(j),
  memory: (patientId) => fetch(`/api/memory/${patientId}`).then(j),

  // The only way a case starts: a real patient-intake submission. Multipart
  // so an image (wound photo or X-ray/CT/MRI scan), a recorded voice
  // complaint (real Whisper STT), and/or an uploaded report (PDF/image,
  // really read server-side) can ride along.
  newCase: (fields, files = {}) => {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, v ?? '')
    if (files.image) form.append('image', files.image)
    if (files.reportFile) form.append('report_file', files.reportFile)
    if (files.voiceComplaint) form.append('voice_complaint', files.voiceComplaint, 'voice.webm')
    return fetch('/api/cases/new', { method: 'POST', body: form }).then(j)
  },

  pauseCase: (caseId) => fetch(`/api/cases/${caseId}/pause`, { method: 'POST' }).then(j),
  resumeCase: (caseId) => fetch(`/api/cases/${caseId}/resume`, { method: 'POST' }).then(j),

  approve: (caseId, checkpoint, action, note = '') =>
    fetch(`/api/cases/${caseId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpoint, action, note }),
    }).then(j),
}

export function wsUrl() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws`
}
