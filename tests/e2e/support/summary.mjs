// Writes a Markdown summary of a UI run (one row per scenario) from the JUnit XML files in
// artifacts/reports, for GitHub's job summary page. A retried feature writes a second file; the later
// attempt wins, and the row says it was retried.
//   node support/summary.mjs "Pixel 6, Android 15" >> "$GITHUB_STEP_SUMMARY"
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../artifacts/reports')
const device = process.argv[2] ?? 'device'

const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const attr = (tag, name) => decode(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '')

let files = []
try {
  files = readdirSync(dir).filter((f) => /^e2e-.*\.xml$/.test(f)).sort()
} catch {
  // No reports folder: the run failed before any test started.
}

const scenarios = new Map()
for (const file of files) {
  const xml = readFileSync(path.join(dir, file), 'utf8')
  for (const suite of xml.matchAll(/<testsuite\b([^>]*)>([\s\S]*?)<\/testsuite>/g)) {
    const feature = attr(suite[1], 'name')
    for (const tc of suite[2].matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const body = tc[3] ?? ''
      const key = `${feature}|${attr(tc[1], 'name')}`
      const status = /<(failure|error)\b/.test(body) ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed'
      const message = body.match(/<(?:failure|error)\b[^>]*message="([^"]*)"/)?.[1]
      scenarios.set(key, {
        feature,
        name: attr(tc[1], 'name'),
        seconds: Number(attr(tc[1], 'time')) || 0,
        status,
        message: message ? decode(message).split('\n')[0].slice(0, 140) : '',
        retried: scenarios.has(key),
      })
    }
  }
}

const rows = [...scenarios.values()]
const count = (s) => rows.filter((r) => r.status === s).length
const icon = { passed: '✅', failed: '❌', skipped: '⏭️' }
const cell = (s) => String(s).replace(/\|/g, '\\|')
const secs = rows.reduce((t, r) => t + r.seconds, 0)

const out = [`### UI tests: ${device}`]
if (!rows.length) {
  out.push('', 'No scenario results: the run stopped before any test finished. See the job log and the Appium log in the report artifact.')
} else {
  out.push(
    '',
    `${count('failed') ? '❌' : '✅'} **${count('passed')} passed**, ${count('failed')} failed, ${count('skipped')} skipped · ${Math.round(secs)}s`,
    '',
    '| | Feature | Scenario | Time |',
    '| --- | --- | --- | --- |',
    ...rows.map((r) => `| ${icon[r.status]} | ${cell(r.feature)} | ${cell(r.name)}${r.retried ? ' _(retried)_' : ''}${r.message ? `<br><sub>${cell(r.message)}</sub>` : ''} | ${r.seconds.toFixed(0)}s |`),
  )
}
out.push('', 'Full report, with steps and failure screenshots: the run\'s **ui-test-report** artifact → `allure-report/index.html`.', '')
console.log(out.join('\n'))
