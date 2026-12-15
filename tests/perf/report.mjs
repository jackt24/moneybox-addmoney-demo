// Builds the performance report for a Grafana Cloud k6 run: an HTML page (reports/perf-report.html) and a
// Markdown summary for GitHub's job summary page (stdout). A cloud run prints only a progress bar, so the
// numbers come from the Grafana Cloud k6 REST API once the run has finished.
//
//   node tests/perf/report.mjs tests/perf/reports/k6-output.txt >> "$GITHUB_STEP_SUMMARY"
//
// Needs K6_CLOUD_TOKEN and K6_CLOUD_STACK_ID (the same secrets the run uses). Never fails the job: k6's own
// exit code already does that when a threshold breaks. If a number can't be fetched, the report says so.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// Keep in step with options.thresholds in api-load.js.
const LIMITS = { p95Ms: 800, failedRate: 0.01, checksRate: 0.99 }
const API = 'https://api.k6.io/cloud'

export function runFromOutput(text) {
  const url = text.match(/https:\/\/\S+\/runs\/(\d+)/)
  return url ? { url: url[0], id: url[1] } : null
}

async function get(pathname) {
  const res = await fetch(`${API}${pathname}`, {
    headers: {
      Authorization: `Bearer ${process.env.K6_CLOUD_TOKEN}`,
      'X-Stack-Id': process.env.K6_CLOUD_STACK_ID ?? '',
      Accept: 'application/json',
    },
  })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${pathname}`)
  return res.json()
}

// One aggregate query, e.g. ('http_req_duration', 'histogram_quantile(0.95) by (name)').
// Returns [{ labels, value }]. Spaces must be sent as %20.
async function aggregate(id, metric, query) {
  const params = `query='${query}',metric='${metric}'`.replace(/ /g, '%20')
  const body = await get(`/v5/test_runs/${id}/query_aggregate_k6(${params})`)
  return (body?.data?.result ?? []).map((r) => ({ labels: r.metric ?? {}, value: Number(r.values?.[0]?.[1]) }))
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Waits for the run to finish processing its metrics (up to ~3 minutes), then fetches the numbers. */
export async function fetchResults(id) {
  const notes = []
  let run = await get(`/v6/test_runs/${id}`)
  for (let i = 0; i < 18 && !['completed', 'aborted'].includes(run.status); i++) {
    await sleep(10_000)
    run = await get(`/v6/test_runs/${id}`)
  }
  if (!['completed', 'aborted'].includes(run.status)) notes.push(`The run was still "${run.status}" when the report was built, so some numbers may be missing.`)

  const tryQuery = async (label, ...args) => {
    try {
      return await aggregate(id, ...args)
    } catch (e) {
      notes.push(`Couldn't fetch ${label}: ${e.message}`)
      return []
    }
  }
  // Only the API's own calls count (tag api="mbdemo"), as in the thresholds: not the sign-in or the reset.
  const [p50, p95, p99, reqs, failed, overallP95, overallFailed, checks] = await Promise.all([
    tryQuery('p50 per endpoint', 'http_req_duration{api="mbdemo"}', 'histogram_quantile(0.50) by (name)'),
    tryQuery('p95 per endpoint', 'http_req_duration{api="mbdemo"}', 'histogram_quantile(0.95) by (name)'),
    tryQuery('p99 per endpoint', 'http_req_duration{api="mbdemo"}', 'histogram_quantile(0.99) by (name)'),
    tryQuery('requests per endpoint', 'http_reqs{api="mbdemo"}', 'increase by (name)'),
    tryQuery('errors per endpoint', 'http_req_failed{api="mbdemo"}', 'ratio by (name)'),
    tryQuery('overall p95', 'http_req_duration{api="mbdemo"}', 'histogram_quantile(0.95)'),
    tryQuery('overall error rate', 'http_req_failed{api="mbdemo"}', 'ratio'),
    tryQuery('checks', 'checks', 'ratio'),
  ])

  const byName = (series) => Object.fromEntries(series.map((s) => [s.labels.name, s.value]))
  const [m50, m95, m99, mReqs, mFailed] = [p50, p95, p99, reqs, failed].map(byName)
  const endpoints = Object.keys({ ...m95, ...mReqs })
    .filter(Boolean)
    .sort()
    .map((name) => ({ name, p50: m50[name], p95: m95[name], p99: m99[name], requests: mReqs[name], failedRate: mFailed[name] }))

  return {
    id,
    status: run.status,
    result: run.result ?? null,
    resultMessage: run.result_details?.message ?? '',
    started: run.created,
    ended: run.ended,
    maxVus: run.max_vus,
    overall: { p95: overallP95[0]?.value, failedRate: overallFailed[0]?.value, checksRate: checks[0]?.value },
    endpoints,
    notes,
  }
}

// ---- Formatting -------------------------------------------------------------------------------------

const num = (v) => typeof v === 'number' && Number.isFinite(v)
const ms = (v) => (num(v) ? `${Math.round(v)} ms` : 'n/a')
const pct = (v, dp = 2) => (num(v) ? `${(v * 100).toFixed(dp)}%` : 'n/a')
const count = (v) => (num(v) ? Math.round(v).toLocaleString('en-GB') : 'n/a')
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function duration(started, ended) {
  if (!started || !ended) return 'n/a'
  const s = Math.round((new Date(ended) - new Date(started)) / 1000)
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

/** The three thresholds: value, limit, and whether it passed (null when the value is unknown). */
export function thresholds(r) {
  const o = r.overall ?? {}
  return [
    { name: 'Response time p95', value: ms(o.p95), limit: `< ${LIMITS.p95Ms} ms`, ok: num(o.p95) ? o.p95 < LIMITS.p95Ms : null, ratio: num(o.p95) ? o.p95 / LIMITS.p95Ms : null },
    { name: 'Errors', value: pct(o.failedRate), limit: `< ${pct(LIMITS.failedRate, 0)}`, ok: num(o.failedRate) ? o.failedRate < LIMITS.failedRate : null, ratio: num(o.failedRate) ? o.failedRate / LIMITS.failedRate : null },
    { name: 'Checks passed', value: pct(o.checksRate), limit: `> ${pct(LIMITS.checksRate, 0)}`, ok: num(o.checksRate) ? o.checksRate > LIMITS.checksRate : null, ratio: null },
  ]
}

function verdict(r) {
  if (r.result === 'passed') return { ok: true, text: 'Passed: every threshold met' }
  if (r.result === 'failed') return { ok: false, text: 'Failed: a threshold was broken' }
  if (r.result === 'error') return { ok: false, text: `Error: the run didn't complete${r.resultMessage ? ` (${r.resultMessage})` : ''}` }
  const t = thresholds(r).map((x) => x.ok)
  if (t.includes(false)) return { ok: false, text: 'A threshold was broken' }
  return { ok: null, text: 'Result not available yet' }
}

export function markdown(r, link) {
  const v = verdict(r)
  const mark = (ok) => (ok === true ? '✅' : ok === false ? '❌' : '➖')
  const lines = [
    '## Performance tests: E1',
    '',
    `${mark(v.ok)} **${v.text}** · ${duration(r.started, r.ended)} · up to ${r.maxVus ?? 'n/a'} virtual users · London`,
    '',
    '| | Threshold | Result | Limit |',
    '| --- | --- | --- | --- |',
    ...thresholds(r).map((t) => `| ${mark(t.ok)} | ${t.name} | ${t.value} | ${t.limit} |`),
  ]
  if (r.endpoints?.length) {
    lines.push(
      '',
      '| Endpoint | Requests | p50 | p95 | p99 | Errors |',
      '| --- | --- | --- | --- | --- | --- |',
      ...r.endpoints.map((e) => `| \`${e.name}\` | ${count(e.requests)} | ${ms(e.p50)} | ${num(e.p95) && e.p95 >= LIMITS.p95Ms ? `**${ms(e.p95)}** ⚠️` : ms(e.p95)} | ${ms(e.p99)} | ${pct(e.failedRate)} |`),
    )
  }
  for (const n of r.notes ?? []) lines.push('', `> ${n}`)
  lines.push('', `Graphs per endpoint in [Grafana Cloud](${link}). HTML report: the **perf-test-report** artifact → \`perf-report.html\`.`, '')
  return lines.join('\n')
}

export function html(r, link) {
  const v = verdict(r)
  const tone = v.ok === true ? 'pass' : v.ok === false ? 'fail' : 'unknown'
  const maxP95 = Math.max(LIMITS.p95Ms * 1.1, ...(r.endpoints ?? []).flatMap((e) => [e.p95, e.p99].filter(num)))
  const bar = (e) => {
    if (!num(e.p95)) return ''
    const w = (x) => `${Math.min(100, (x / maxP95) * 100).toFixed(1)}%`
    return `<div class="bar" title="p50 ${ms(e.p50)} · p95 ${ms(e.p95)} · p99 ${ms(e.p99)}">
      ${num(e.p99) ? `<span class="p99" style="width:${w(e.p99)}"></span>` : ''}
      <span class="p95 ${e.p95 >= LIMITS.p95Ms ? 'over' : ''}" style="width:${w(e.p95)}"></span>
      ${num(e.p50) ? `<span class="p50" style="width:${w(e.p50)}"></span>` : ''}
      <span class="limit" style="left:${w(LIMITS.p95Ms)}"></span></div>`
  }
  const card = (t) => `<div class="card ${t.ok === true ? 'pass' : t.ok === false ? 'fail' : 'unknown'}">
      <div class="card-name">${esc(t.name)}</div>
      <div class="card-value">${esc(t.value)}</div>
      <div class="card-limit">limit ${esc(t.limit)} · ${t.ok === true ? 'met' : t.ok === false ? 'broken' : 'unknown'}</div>
      ${num(t.ratio) ? `<div class="meter"><span style="width:${Math.min(100, t.ratio * 100).toFixed(1)}%"></span></div>` : ''}
    </div>`
  const rows = (r.endpoints ?? [])
    .map((e) => `<tr><td><code>${esc(e.name)}</code></td><td class="n">${count(e.requests)}</td><td class="n">${ms(e.p50)}</td><td class="n ${num(e.p95) && e.p95 >= LIMITS.p95Ms ? 'bad' : ''}">${ms(e.p95)}</td><td class="n">${ms(e.p99)}</td><td class="n ${num(e.failedRate) && e.failedRate > 0 ? 'bad' : ''}">${pct(e.failedRate)}</td><td class="bar-cell">${bar(e)}</td></tr>`)
    .join('')
  const when = r.started ? new Date(r.started).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' }) : 'n/a'

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Performance report · E1 · run ${esc(r.id)}</title>
<style>
  :root { --ink:#16232a; --muted:#5b6b72; --line:#dde5e8; --bg:#f5f8f9; --pass:#137a4b; --pass-bg:#e3f4ea; --fail:#b42318; --fail-bg:#fdecea; --unk:#6b7280; --unk-bg:#eef0f2; --accent:#0b5f63; }
  * { box-sizing:border-box } body { margin:0; font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; color:var(--ink); background:var(--bg) }
  main { max-width:1040px; margin:0 auto; padding:28px 20px 48px }
  h1 { font-size:22px; margin:0 } h2 { font-size:16px; margin:28px 0 10px }
  .meta { color:var(--muted); margin:4px 0 18px; font-size:14px }
  .banner { display:flex; align-items:center; gap:12px; padding:14px 18px; border-radius:10px; font-weight:600; font-size:17px }
  .banner.pass { background:var(--pass-bg); color:var(--pass) } .banner.fail { background:var(--fail-bg); color:var(--fail) } .banner.unknown { background:var(--unk-bg); color:var(--unk) }
  .banner .dot { width:12px; height:12px; border-radius:50%; background:currentColor }
  .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px }
  .card { background:#fff; border:1px solid var(--line); border-left:5px solid var(--unk); border-radius:10px; padding:14px 16px }
  .card.pass { border-left-color:var(--pass) } .card.fail { border-left-color:var(--fail) }
  .card-name { color:var(--muted); font-size:13px; text-transform:uppercase; letter-spacing:.04em }
  .card-value { font-size:28px; font-weight:700; margin:2px 0 } .card-limit { color:var(--muted); font-size:13px }
  .meter { height:6px; background:var(--line); border-radius:3px; margin-top:10px; overflow:hidden } .meter span { display:block; height:100%; background:var(--accent) }
  .card.fail .meter span { background:var(--fail) }
  table { width:100%; border-collapse:collapse; background:#fff; border:1px solid var(--line); border-radius:10px; overflow:hidden }
  th, td { padding:9px 12px; border-bottom:1px solid var(--line); text-align:left; vertical-align:middle } th { background:#eef4f5; font-size:13px; color:var(--muted); font-weight:600 }
  tr:last-child td { border-bottom:0 } td.n { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap } td.bad { color:var(--fail); font-weight:700 }
  code { font:13px ui-monospace,Consolas,monospace }
  .bar-cell { width:30% } .bar { position:relative; height:14px; background:#f0f4f5; border-radius:7px }
  .bar span { position:absolute; left:0; top:0; height:100%; border-radius:7px } .bar .p99 { background:#cfe3e4 } .bar .p95 { background:#5fa3a6 } .bar .p95.over { background:var(--fail) } .bar .p50 { background:var(--accent) }
  .bar .limit { width:2px; background:var(--fail); border-radius:0; top:-3px; height:20px }
  .legend { color:var(--muted); font-size:13px; margin-top:8px } .legend i { display:inline-block; width:10px; height:10px; border-radius:2px; margin:0 4px 0 12px; vertical-align:-1px }
  .notes { background:#fff8e1; border:1px solid #f1d68b; border-radius:10px; padding:10px 16px; margin-top:20px; font-size:14px }
  a { color:var(--accent) } footer { color:var(--muted); font-size:13px; margin-top:28px }
</style></head>
<body><main>
  <h1>Performance report · MB-Demo API on E1</h1>
  <p class="meta">Run ${esc(r.id)} · ${esc(when)} · ${duration(r.started, r.ended)} · up to ${esc(r.maxVus ?? 'n/a')} virtual users · Grafana Cloud k6, London load zone</p>
  <div class="banner ${tone}"><span class="dot"></span>${esc(v.text)}</div>

  <h2>Thresholds</h2>
  <div class="cards">${thresholds(r).map(card).join('')}</div>

  <h2>Endpoints</h2>
  ${rows ? `<table><thead><tr><th>Endpoint</th><th class="n">Requests</th><th class="n">p50</th><th class="n">p95</th><th class="n">p99</th><th class="n">Errors</th><th>Response time</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="legend">Bars: <i style="background:var(--accent)"></i>p50 <i style="background:#5fa3a6"></i>p95 <i style="background:#cfe3e4"></i>p99 <i style="background:var(--fail);width:2px"></i>${LIMITS.p95Ms} ms limit</p>` : '<p>No per-endpoint numbers were available for this run.</p>'}

  ${r.notes?.length ? `<div class="notes">${r.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
  <footer>Only the API's own calls are measured (tag <code>api:mbdemo</code>), not the sign-in or the reset. Graphs over time, per endpoint: <a href="${esc(link)}">this run in Grafana Cloud</a>.</footer>
</main></body></html>
`
}

// ---- CLI --------------------------------------------------------------------------------------------

async function main() {
  const outputFile = process.argv[2] ?? 'tests/perf/reports/k6-output.txt'
  const outDir = path.dirname(outputFile)
  let text = ''
  try {
    text = readFileSync(outputFile, 'utf8')
  } catch {
    console.log(`## Performance tests: E1\n\nNo k6 output at \`${outputFile}\`: the run didn't start. See the job log.\n`)
    return
  }
  const run = runFromOutput(text)
  if (!run) {
    console.log('## Performance tests: E1\n\nk6 printed no Grafana Cloud run link, so there are no results to report. See the job log.\n')
    return
  }

  let results
  try {
    results = await fetchResults(run.id)
  } catch (e) {
    results = { id: run.id, endpoints: [], overall: {}, notes: [`Couldn't read the run from Grafana Cloud: ${e.message}`] }
  }
  mkdirSync(outDir, { recursive: true })
  writeFileSync(path.join(outDir, 'perf-report.html'), html(results, run.url))
  writeFileSync(path.join(outDir, 'perf-results.json'), JSON.stringify(results, null, 2))
  console.log(markdown(results, run.url))
}

if (process.argv[1]?.endsWith('report.mjs')) {
  main().catch((e) => console.log(`## Performance tests: E1\n\nThe report couldn't be built: ${e.message}\n`))
}
