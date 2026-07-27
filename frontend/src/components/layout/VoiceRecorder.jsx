import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2, CheckCircle2 } from 'lucide-react'

export function VoiceRecorder({ onRecorded, recordedFile, onClear }) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const mediaRecorderRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)

  useEffect(() => () => clearInterval(timerRef.current), [])

  const start = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (e) => chunksRef.current.push(e.data)
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        onRecorded(blob)
        stream.getTracks().forEach((t) => t.stop())
      }
      recorder.start()
      mediaRecorderRef.current = recorder
      setRecording(true)
      setSeconds(0)
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch (err) {
      setError('Microphone access denied or unavailable.')
    }
  }

  const stop = () => {
    mediaRecorderRef.current?.stop()
    setRecording(false)
    clearInterval(timerRef.current)
  }

  if (recordedFile) {
    return (
      <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[rgba(0,212,170,0.08)] border border-[rgba(0,212,170,0.3)]">
        <CheckCircle2 size={14} className="text-[var(--teal-glow)] flex-none" />
        <span className="text-[11.5px] text-[var(--ink-soft)] flex-1">Voice complaint recorded — will be transcribed by real Whisper on submit.</span>
        <button type="button" onClick={onClear} className="p-1 rounded hover:bg-black/[0.06] text-[var(--ink-faint)]"><Trash2 size={13} /></button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={recording ? stop : start}
        className="flex items-center gap-2 px-3 py-2 rounded-lg text-[11.5px] font-medium transition-colors"
        style={
          recording
            ? { background: 'rgba(219,74,97,0.14)', color: 'var(--crimson-glow)', border: '1px solid rgba(219,74,97,0.4)' }
            : { background: 'rgba(24,26,30,0.025)', color: 'var(--ink-soft)', border: '1px solid var(--line)' }
        }
      >
        {recording ? <Square size={13} /> : <Mic size={13} />}
        {recording ? `Stop recording — ${seconds}s` : 'Or record your complaint by voice'}
      </button>
      {recording && <span className="w-2 h-2 rounded-full bg-[var(--crimson-glow)] animate-breathe" />}
      {error && <span className="text-[10.5px] text-[var(--crimson-glow)]">{error}</span>}
    </div>
  )
}
