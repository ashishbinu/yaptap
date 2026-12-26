import { expect, mock, test } from 'claude-code/testing'

// Space starts, words appear gray, locked words stay, Space stops; the space itself is never typed.
test('space toggles dictation and fills the prompt', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  let heard = 'I want to'
  const fills: { text: string; gray: boolean }[] = []
  const steps: string[] = []
  on('fs.write', () => ({ value: { version: 1 } }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    fills.push({ text: e.text, gray: !!e.decorations?.length })
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', (_, e) => {
    const step = e.argv[2] ?? ''
    steps.push(step)
    return { value: { exitCode: 0, stdout: step === 'start' ? '' : heard, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  const space = { origin: { kind: 'human' }, text: '', cursor: 0, start: 0, end: 0, inputText: ' ' } as const
  box = ' ' // the real box can still hold the Space while the hook runs
  const first = await $.prompt.edit(space)
  box = first.text
  expect(first.text).toBe('')
  await clock.advance(300)
  expect(box).toBe('I want to')
  expect(fills.at(-1)?.gray).toBe(true)

  heard = 'I want to see it.'
  await $.prompt.edit({ ...space, text: box, cursor: box.length, start: box.length, end: box.length })
  await clock.advance(100)
  expect(box).toBe('I want to see it.')
  expect(fills.at(-1)?.gray).toBe(false)
  expect(steps).toContain('stop')
})

test('space in a non-empty prompt is a normal space', async ($, on) => {
  on('prompt.edit', (_, e) => ({ text: e.text + e.inputText, cursor: e.cursor + 1 }))
  const r = await $.prompt.edit({ origin: { kind: 'human' }, text: 'hi', cursor: 2, start: 2, end: 2, inputText: ' ' })
  expect(r.text).toBe('hi ')
})

test('Enter while recording ends it quietly, with the red dot gone', async ($, on) => {
  mock.clock(on)
  const steps: string[] = []
  on('fs.write', () => ({ value: { version: 1 } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('process.run', (_, e) => {
    steps.push(e.argv[2] ?? '')
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const ui = await $.ui.mount({ plugin: 'yaptap', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } })
  await ui.press({ key: 'mic' })
  expect(await ui.find({ type: 'Text', text: /REC/ })).toBeDefined()
  await $.prompt.submit({ text: 'hello' })
  expect(steps).toEqual(['start', 'cancel'])
  expect(await ui.find({ type: 'Text', text: /REC/ })).toBeUndefined()
  await ui.unmount()
})

test('an emptied prompt ends the recording even with no submit event', async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  const steps: string[] = []
  on('fs.write', () => ({ value: { version: 1 } }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', (_, e) => {
    steps.push(e.argv[2] ?? '')
    return { value: { exitCode: 0, stdout: 'hello there', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.prompt.edit({ origin: { kind: 'human' }, text: '', cursor: 0, start: 0, end: 0, inputText: ' ' })
  await clock.advance(300)
  expect(box).toBe('hello there')
  box = '' // Enter
  await clock.advance(300)
  expect(steps.filter(s => s === 'cancel').length).toBe(1)
  const peeks = steps.length
  await clock.advance(1000)
  expect(steps.length).toBe(peeks)
  expect(box).toBe('')
})

test('with autoSubmit, a closing "enter" plus a second of quiet sends the prompt', { options: { autoSubmit: true } }, async ($, on) => {
  const clock = mock.clock(on)
  let box = ''
  const runs: string[][] = []
  on('fs.write', () => ({ value: { version: 1 } }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    box = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('process.run', (_, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: 'run the tests. Enter.', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  await $.prompt.edit({ origin: { kind: 'human' }, text: '', cursor: 0, start: 0, end: 0, inputText: ' ' })
  await clock.advance(1000)
  expect(sent).toEqual([])
  await clock.advance(600)
  expect(sent).toEqual(['run the tests.'])
  expect(box).toBe('')
  await clock.advance(2000)
  expect(sent.length).toBe(1)
  expect(runs.some(a => a.join(' ').includes('tmux'))).toBe(false)
})
