import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mic, Square, Trash2 } from 'lucide-react'

export function VoiceRecorder({ onRecorded, recorded, onClear }) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const rec = useRef(null)
  const chunks = useRef([])
  const timer = useRef(null)

  useEffect(() => () => {
    clearInterval(timer.current)
    rec.current?.stream?.getTracks().forEach((t) => t.stop())
  }, [])

  const start = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunks.current = []
      recorder.ondataavailable = (e) => chunks.current.push(e.data)
      recorder.onstop = () => {
        // Safari records audio/mp4, not webm — keep the browser's real type.
        onRecorded(new Blob(chunks.current, { type: recorder.mimeType || 'audio/webm' }))
        stream.getTracks().forEach((t) => t.stop())
      }
      recorder.start()
      rec.current = recorder
      setRecording(true)
      setSeconds(0)
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch {
      setError('Microphone access was denied or is unavailable.')
    }
  }

  const stop = () => {
    rec.current?.stop()
    setRecording(false)
    clearInterval(timer.current)
  }

  if (recorded) {
    return (
      <div className="flex items-center gap-2.5 px-3 h-10 rounded-[4px] border border-vein/30 bg-vein-wash text-[12.5px] text-ink">
        <CheckCircle2 size={15} className="text-vein flex-none" />
        <span className="flex-1">Voice complaint recorded. Whisper transcribes it locally on submit.</span>
        <button type="button" onClick={onClear} className="p-1 rounded text-ink-3 hover:text-artery" aria-label="Discard recording"><Trash2 size={14} /></button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={recording ? stop : start}
        className={`inline-flex items-center gap-2 h-10 px-3.5 rounded-[4px] border text-[12.5px] font-medium transition-colors ${recording ? 'border-artery/50 bg-artery-wash text-artery' : 'border-rule-2 bg-white text-ink-2 hover:border-ink/40 hover:text-ink'}`}
      >
        {recording ? <Square size={13} /> : <Mic size={14} />}
        {recording ? <>Stop recording <span className="num">{seconds}s</span></> : 'Or record the complaint by voice'}
      </button>
      {recording && <span className="w-2 h-2 rounded-full bg-artery blink" aria-hidden="true" />}
      {error && <span className="text-[12px] text-artery">{error}</span>}
    </div>
  )
}
