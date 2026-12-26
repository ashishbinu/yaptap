// Spoken "slash code review" becomes "/code-review". Names are the session's commands.
export function slashes(said: string, names: readonly string[]): string {
  const text = said.replace(/\bslash\b[\s,.:-]*([a-z0-9]+)/gi, (_, word: string) => `/${word.toLowerCase()}`)
  if (!text.startsWith('/')) return text
  // At the start it is a command: join spoken words into a known name, longest first.
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const spoken = name.split(/[-:_]/).join('[\\s,.:_-]*')
    const hit = text.match(new RegExp(`^/${spoken}(?![a-z0-9])`, 'i'))
    if (hit) return `/${name}${text.slice(hit[0].length).replace(/^[.,!?]+\s*$/, '')}`
  }
  return text.replace(/^(\/[a-z0-9]+)[.,!?]+$/, '$1')
}
