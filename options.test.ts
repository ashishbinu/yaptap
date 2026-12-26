import { expect, mock, test } from 'claude-code/testing'

const quiet = { exitCode: 0, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
const space = { origin: { kind: 'human' }, text: '', cursor: 0, start: 0, end: 0, inputText: ' ' } as const

test('by default no debug log is written', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  let writes = 0
  on('fs.write', () => {
    writes++
    return { value: { isSet: true, version: 1 } }
  })
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', () => ({ value: { ...quiet, stdout: 'hello there' } }))
  await $.prompt.edit(space)
  await clock.advance(300)
  await $.prompt.edit({ ...space, text: box, cursor: box.length, start: box.length, end: box.length })
  await clock.advance(300)
  expect(writes).toBe(0)
})

test('debugLog writes to the given path', { options: { debugLog: '/tmp/x/yaptap.log' } }, async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  const paths: string[] = []
  on('fs.write', (_, e) => {
    paths.push(e.path)
    return { value: { isSet: true, version: 1 } }
  })
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', () => ({ value: { ...quiet, stdout: 'hello there' } }))
  await $.prompt.edit(space)
  await clock.advance(300)
  await $.prompt.edit({ ...space, text: box, cursor: box.length, start: box.length, end: box.length })
  await clock.advance(300)
  expect(paths.some(p => p === '/tmp/x/yaptap.log')).toBe(true)
})

test('by default a closing "enter" does not send', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  let submits = 0
  on('fs.write', () => ({ value: { isSet: true, version: 1 } }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('prompt.submit', (_, e) => {
    submits++
    return { text: e.text }
  })
  on('process.run', () => ({ value: { ...quiet, stdout: 'run the tests. Enter.' } }))
  await $.prompt.edit(space)
  await clock.advance(3000)
  expect(submits).toBe(0)
  expect(box).toBe('run the tests. Enter.')
})

test('options reach listen.sh', { options: { backendUrl: 'http://127.0.0.1:9999/', backendCommand: 'cat', startCommand: 'true', recorder: 'my-rec' } }, async ($, on) => {
  const clock = mock.clock(on)
  const runs: { env?: Record<string, string>; argv: readonly string[] }[] = []
  on('fs.write', () => ({ value: { isSet: true, version: 1 } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.fill', (_, e) => ({ isFilled: true, text: e.text, cursor: e.text.length }))
  on('process.run', (_, e) => {
    runs.push({ env: e.init?.env, argv: e.argv })
    return { value: { ...quiet, stdout: '' } }
  })
  await $.prompt.edit(space)
  await clock.advance(300)
  expect(runs[0]?.env).toEqual({ YAPTAP_URL: 'http://127.0.0.1:9999/', YAPTAP_COMMAND: 'cat', YAPTAP_START: 'true', YAPTAP_RECORDER: 'my-rec' })
  expect(runs[0]?.argv[1]?.endsWith('/scripts/listen.sh')).toBe(true)
})

test('a failed stop shows the reason', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  const fills: { gray: boolean }[] = []
  const toasts: string[] = []
  on('fs.write', () => ({ value: { isSet: true, version: 1 } }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    fills.push({ gray: !!e.decorations?.length })
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', (_, e) => {
    if (e.argv[2] === 'stop') return { value: { ...quiet, exitCode: 1, stdout: '', stderr: 'speech backend gone' } }
    return { value: { ...quiet, stdout: e.argv[2] === 'start' ? '' : 'hello' } }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.prompt.edit(space)
  await clock.advance(300)
  await $.prompt.edit({ ...space, text: box, cursor: box.length, start: box.length, end: box.length })
  await clock.advance(300)
  expect(toasts.some(t => t.includes('speech backend gone'))).toBe(true)
  expect(fills.at(-1)?.gray).toBe(false)
})

test('micIcon text shows the word mic', { options: { micIcon: 'text' } }, async ($, on) => {
  mock.clock(on)
  const ui = await $.ui.mount({ plugin: 'yaptap', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } })
  expect(await ui.find({ type: 'Text', text: 'mic' })).toBeDefined()
  await ui.unmount()
})

test('text the person types during dictation is never overwritten', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  let heard = 'hello'
  const steps: string[] = []
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', (_, e) => {
    steps.push(e.argv[2] ?? '')
    return { value: { ...quiet, stdout: heard } }
  })
  await $.prompt.edit(space)
  await clock.advance(300)
  expect(box).toBe('hello')
  box = 'hello X' // the person types
  heard = 'hello there'
  await clock.advance(300)
  expect(box).toBe('hello X')
  expect(steps).toContain('stop')
})
