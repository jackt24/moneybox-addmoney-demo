// Adds the Datadog sidecar (serverless-init) to the `api` Cloud Run service of a Firebase project, so the
// API's traces and logs reach Datadog. Run it after every `firebase deploy`: a deploy makes a new revision
// from the function's own spec, which may drop the sidecar again. The E1 pipeline does this for you.
//
//   DD_API_KEY=<key> npm run datadog:instrument            # E1
//   DD_API_KEY=<key> npm run datadog:instrument -- e1 --dry-run
//
// Needs: DD_API_KEY (DD_SITE defaults to uk1.datadoghq.com, our org's site), and Google Cloud credentials
// that may update Cloud Run services in the project (`gcloud auth application-default login`). See devblog 16.
import { execFileSync } from 'node:child_process'

const DATADOG_CI = '@datadog/datadog-ci@6.0.0'
// Our Datadog org is on UK1. datadog-ci itself defaults to US1 (datadoghq.com), where our key is rejected.
const site = process.env.DD_SITE ?? 'uk1.datadoghq.com'
const projects = { e1: 'mbdemo-e1', e2: 'mbdemo-e2', prod: 'mbdemo-prod' }

const [envArg = 'e1', ...extra] = process.argv.slice(2)
const project = projects[envArg]
if (!project) {
  console.error(`Unknown environment "${envArg}". Use one of: ${Object.keys(projects).join(', ')}`)
  process.exit(1)
}
if (!process.env.DD_API_KEY) {
  console.error('Set DD_API_KEY (Datadog → Organization Settings → API Keys) first.')
  process.exit(1)
}

const version =
  process.env.DD_VERSION ??
  (() => {
    try {
      return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim()
    } catch {
      return undefined
    }
  })()

const args = [
  '-y',
  DATADOG_CI,
  'cloud-run',
  'instrument',
  '--project', project,
  '--region', 'europe-west2',
  '--service', 'api',
  '--service-tag', 'mbdemo-api',
  '--env', envArg,
  ...(version ? ['--version', version] : []),
  // dd-trace is already in the app (backend/functions/src/observability/tracer.ts); the sidecar only
  // receives its traces and tails its logs. nodejs sets the log source so Datadog parses the JSON lines.
  '--tracing', 'manual',
  '--language', 'nodejs',
  ...extra,
]

console.log(`Instrumenting ${project}/api for Datadog (${site}), version ${version ?? '?'}`)
execFileSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, DD_SITE: site } })
