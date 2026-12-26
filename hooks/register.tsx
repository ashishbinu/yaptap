import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginOptions, Register, Timer } from 'claude-code'


import { slashes } from './slash'

// With autoSubmit on, a closing "enter" followed by a second of no new words sends the prompt.
const SEND = /[\s,]*\benter\b[.!?,]*$/i
const QUIET_MS = 1000

const isRecording = atom({ plugin: 'yaptap', key: 'isRecording' } as const, false)

// Set from the plugin's userConfig each time register runs.
let env: Record<string, string> = {}
let isAutoSubmit = false
let logPath = '' // empty: no log; a log holds the dictated words
let micIcon = '\uf130' // Nerd Font microphone: one color

function configure(o: PluginOptions) {
  const text = (key: string) => (typeof o[key] === 'string' ? (o[key] as string).trim() : '')
  env = {
    YAPTAP_URL: text('backendUrl'),
    YAPTAP_COMMAND: text('backendCommand'),
    YAPTAP_START: text('startCommand'),
    YAPTAP_RECORDER: text('recorder'),
  }
  isAutoSubmit = o.autoSubmit === true
  logPath = text('debugLog')
  micIcon = o.micIcon === 'text' ? 'mic' : '\uf130'
}

const id = Math.random().toString(36).slice(2, 10)
let phase: 'idle' | 'starting' | 'recording' | 'stopping' = 'idle'
let isStopWanted = false
let isPeeking = false
let timer: Timer | undefined
let base = '' // the draft before dictation
let typed = '' // what dictation added after it
let lastHeard = ''
let heardAt = 0 // when the words last changed
let names: string[] = [] // slash commands, so "slash code review" can be joined

const FAILED = { exitCode: 1, stdout: '', stderr: 'listen.sh did not finish', isStdoutTruncated: false, isStderrTruncated: false }
// A peek waits for the backend; start may wait for it to boot. A rejected run must not stop the timer loop.
const listen = ($: EngineInterface, step: 'start' | 'peek' | 'stop' | 'cancel') =>
  $.process
    .run(['bash', `${$.plugin.root}/scripts/listen.sh`, step, id], { env, timeoutMs: step === 'peek' ? 40_000 : 60_000 })
    .catch(() => FAILED)

let trail: string[] = []
const note = async ($: EngineInterface, line: string) => {
  if (!logPath) return
  trail = [...trail.slice(-40), line]
  await $.fs.write(logPath, trail.join('\n') + '\n').catch(() => {}) // the log must never stop dictation
}

let queue: Promise<unknown> = Promise.resolve()

// One write at a time: a live update and the final one must not compare against each other's half-done text.
function show($: EngineInterface, said: string, isLive: boolean): Promise<boolean> {
  const next = queue.then(() => write($, said, isLive))
  queue = next.catch(() => {})
  return next
}

// Writes the words after the draft, gray while still live. False when the box did not take them.
async function write($: EngineInterface, said: string, isLive: boolean) {
  said = slashes(said, names)
  const box = await $.prompt.read()
  if (box.text !== base + typed) {
    await note($, `changed: box=${JSON.stringify(box.text)} want=${JSON.stringify(base + typed)}`)
    return false
  }
  const text = base + said
  const decorations = isLive ? [{ start: base.length, end: text.length, color: 'inactive' as const }] : []
  const filled = await $.prompt.fill({ text, cursor: text.length, decorations })
  await note($, `fill live=${isLive} ok=${filled.isFilled} refusal=${filled.refusal ?? '-'} text=${JSON.stringify(text)}`)
  if (filled.isFilled) typed = said
  return filled.isFilled
}

async function stop($: EngineInterface) {
  if (phase === 'starting') isStopWanted = true
  if (phase !== 'recording') return
  phase = 'stopping'
  timer?.cancel()
  const done = await listen($, 'stop')
  const said = done.stdout.trim()
  if (done.exitCode !== 0) {
    $.ui.toast(`Dictation: ${done.stderr.trim().split('\n').pop() || 'transcription failed'}`)
    if (typed) await show($, typed, false) // the live text stays, no longer gray
  }
  else if (!said) {
    if (!typed) $.ui.toast('Dictation: no words heard') // an empty final read keeps the live text
  }
  else await show($, said, false) // silent: a changed box keeps what the person typed
  await update($, isRecording, () => false)
  phase = 'idle'
}

// Stops the recording, drops the word "enter" and sends the prompt through Claude itself.
async function send($: EngineInterface, heard: string) {
  phase = 'stopping'
  timer?.cancel()
  const said = heard.replace(SEND, '')
  const isShown = await show($, said, false)
  await update($, isRecording, () => false)
  await listen($, 'cancel')
  phase = 'idle'
  const text = (await $.prompt.read()).text
  if (!isShown || !text.trim()) return
  await $.prompt.fill({ text: '' })
  const command = text.match(/^\/(\S+)\s*([\s\S]*)$/)
  if (command) await $.command.run({ command: command[1]!, args: command[2]!.trim() })
  else await $.prompt.submit({ text })
}

async function tick($: EngineInterface) {
  if (phase !== 'recording' || isPeeking) return
  if (typed && (await $.prompt.read()).text === '') return discard($)
  isPeeking = true
  const peek = await listen($, 'peek')
  isPeeking = false
  if (phase !== 'recording') return
  const heard = peek.stdout.trim()
  const now = await $.clock.now()
  if (heard !== lastHeard) {
    lastHeard = heard
    heardAt = now
  } else if (isAutoSubmit && SEND.test(heard) && now - heardAt >= QUIET_MS) return send($, heard)
  if (heard && !(await show($, heard, true))) await stop($)
  else if (peek.exitCode === 3) await stop($)
}

// draft: what the box held before the Space. Reading the box here can still see that Space.
async function start($: EngineInterface, draft?: string) {
  phase = 'starting'
  isStopWanted = false
  base = draft ?? (await $.prompt.read()).text
  typed = ''
  lastHeard = ''
  names = await $.command.list().then(list => list.map(c => c.name), () => [])
  await note($, `start base=${JSON.stringify(base)}`)
  const started = await listen($, 'start')
  if (started.exitCode !== 0) {
    phase = 'idle'
    $.ui.toast(`Dictation: ${started.stderr.trim() || 'could not record'}`)
    return
  }
  phase = 'recording'
  await update($, isRecording, () => true)
  timer = $.clock.every(150, () => void tick($))
  if (isStopWanted) await stop($)
}

async function discard($: EngineInterface) {
  if (phase !== 'recording') return
  phase = 'stopping'
  timer?.cancel()
  await update($, isRecording, () => false)
  await listen($, 'cancel')
  phase = 'idle'
}

const toggle = ($: EngineInterface, draft?: string) => (phase === 'idle' ? start($, draft) : stop($))

export const register: Register = (on, options) => {
  configure(options)
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'dictate', description: 'Start or stop local voice dictation' })
    return next(e)
  })

  on('command.run', { command: 'dictate' }, async $ => {
    void toggle($)
    return { text: '' }
  })

  // Space on an empty prompt starts; Space while recording stops. The space is not typed.
  on('prompt.edit', async ($, e, next) => {
    const isSpace = e.inputText === ' ' && e.start === e.end
    if (!isSpace || (phase === 'idle' && e.text !== '')) return next(e)
    void toggle($, e.text)
    return { text: e.text, cursor: e.cursor }
  })

  on('prompt.submit', ($, e, next) => {
    void discard($)
    return next(e)
  })

  // Claude exits: free the microphone.
  on('session.end', async ($, e, next) => {
    await discard($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const isOn = await read($, isRecording)
    return (
      <Box gap={1}>
        {isOn ? <Text color="error" bold>● REC</Text> : null}
        <Button key="mic" plain onPress={() => toggle($)}>
          <Text color={isOn ? 'error' : 'inactive'}>{isOn ? '■' : micIcon}</Text>
        </Button>
      </Box>
    )
  })
}
