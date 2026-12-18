// Copies the UI run's JUnit XML files (artifacts/reports) for Datadog Test Optimization, adding to every
// scenario what WebdriverIO's JUnit reporter leaves out:
//   - its Cucumber tags (feature + scenario + Examples), as cucumber.tags:"@ibt @smoke" for reading and
//     cucumber.tag.<name>:true for filtering (e.g. @cucumber.tag.regression:true in Datadog)
//   - its feature file, as test.source.file (tests/e2e/features/...), for code owners and links
// Datadog's JUnit upload reads these from <property name="dd_tags[key]" value="..."/> inside a <testcase>.
// The originals are left alone (the summary table and the artifact use them).
//   node support/datadog-tags.mjs <output dir>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const reportsDir = path.join(here, 'artifacts/reports')
const outDir = path.resolve(process.argv[2] ?? path.join(here, 'artifacts/datadog'))

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const decodeXml = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
/** WebdriverIO strips punctuation from names ("Scenario 1 - £200" -> "Scenario 1 200"): compare letters and digits only. */
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Scenarios of one feature file: a name matcher and the tags that apply to it. */
function parseFeature(file) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim())
  let pending = []
  let featureTags = []
  const scenarios = []
  for (const line of lines) {
    if (line.startsWith('@')) {
      pending.push(...line.split(/\s+/).filter((t) => t.startsWith('@')))
      continue
    }
    const m = line.match(/^(Feature|Scenario Outline|Scenario Template|Scenario|Example|Examples|Scenarios):\s*(.*)$/)
    if (!m) continue
    const [, keyword, name] = m
    if (keyword === 'Feature') featureTags = pending
    else if (keyword === 'Examples' || keyword === 'Scenarios') scenarios.at(-1)?.exampleTags.push(...pending)
    else {
      // An outline's name has <placeholders>: match any text in their place.
      const pattern = name.split(/<[^>]+>/).map((part) => squash(part)).join('.*')
      scenarios.push({ match: new RegExp(`^${pattern}$`), ownTags: pending, exampleTags: [] })
    }
    pending = []
  }
  return { featureTags, scenarios }
}

const features = new Map()
let files = []
try {
  files = readdirSync(reportsDir).filter((f) => /^e2e-.*\.xml$/.test(f))
} catch {
  // No reports: the run failed before any test started.
}
mkdirSync(outDir, { recursive: true })

let tagged = 0
let untagged = 0
for (const file of files) {
  let xml = readFileSync(path.join(reportsDir, file), 'utf8')
  // <property name="featureFile" value="file://./features/add-money-ibt.feature"/>
  const featureRef = xml.match(/<property name="featureFile" value="([^"]*)"/)?.[1]
  const featurePath = featureRef ? path.resolve(here, decodeXml(featureRef).replace(/^file:\/\//, '')) : null
  let feature = null
  if (featurePath) {
    if (!features.has(featurePath)) {
      try {
        features.set(featurePath, parseFeature(featurePath))
      } catch {
        features.set(featurePath, null)
      }
    }
    feature = features.get(featurePath)
  }
  const sourceFile = featurePath ? path.relative(path.resolve(here, '../..'), featurePath).split(path.sep).join('/') : null

  xml = xml.replace(/<testcase\b([^>]*?)(\/?)>/g, (open, attrs, selfClosing) => {
    const name = decodeXml(attrs.match(/\bname="([^"]*)"/)?.[1] ?? '')
    const scenario = feature?.scenarios.find((s) => s.match.test(squash(name)))
    const tags = [...new Set([...(feature?.featureTags ?? []), ...(scenario?.ownTags ?? []), ...(scenario?.exampleTags ?? [])])]
    if (scenario) tagged++
    else untagged++
    const props = []
    if (sourceFile) props.push(['test.source.file', sourceFile])
    if (tags.length) props.push(['cucumber.tags', tags.join(' ')])
    for (const t of tags) props.push([`cucumber.tag.${t.slice(1)}`, 'true'])
    if (!props.length) return open
    const block = `<properties>${props.map(([k, v]) => `<property name="dd_tags[${escapeXml(k)}]" value="${escapeXml(v)}"/>`).join('')}</properties>`
    return selfClosing ? `<testcase${attrs}>${block}</testcase>` : `${open}${block}`
  })
  writeFileSync(path.join(outDir, file), xml)
}

console.log(`Datadog: ${files.length} JUnit file(s) -> ${outDir}; ${tagged} scenario(s) tagged${untagged ? `, ${untagged} without a matching scenario (feature tags only)` : ''}`)
