import { expect, test } from 'claude-code/testing'

import { slashes } from './hooks/slash'

const names = ['clear', 'code-review', 'voice']

test('spoken slash becomes a command', () => {
  expect(slashes('Slash clear.', names)).toBe('/clear')
  expect(slashes('slash, Code Review the diff.', names)).toBe('/code-review the diff.')
  expect(slashes('Slash voice off', names)).toBe('/voice off')
  expect(slashes('type slash help please', names)).toBe('type /help please')
  expect(slashes('the slashed price', names)).toBe('the slashed price')
})
