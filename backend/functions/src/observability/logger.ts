/**
 * Structured JSON logs, one line per event.
 *
 * - Always to stdout, where Cloud Logging picks them up (it reads `severity` and `message`).
 * - Also to the Datadog sidecar's log file when the sidecar's shared volume is mounted, so Datadog gets
 *   the logs directly, with the trace and span ids that link each log to its APM trace.
 *
 * Locally (emulators, tests) it is plain JSON on stdout/stderr, without trace ids.
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { DATADOG_SHARED_VOLUME, tracer, tracingEnabled } from './tracer'

type Level = 'debug' | 'info' | 'warn' | 'error'
const SEVERITY: Record<Level, string> = { debug: 'DEBUG', info: 'INFO', warn: 'WARNING', error: 'ERROR' }

/** The sidecar tails /shared-volume/logs/*.log (datadog-ci's default --logs-path). */
const LOG_DIR = `${DATADOG_SHARED_VOLUME}/logs`
const LOG_FILE = `${LOG_DIR}/app.log`
let logFile: string | null = null
if (tracingEnabled) {
  try {
    mkdirSync(LOG_DIR, { recursive: true })
    logFile = LOG_FILE
  } catch {
    logFile = null
  }
}

function errorFields(err: unknown) {
  if (err instanceof Error) return { error: { kind: err.name, message: err.message, stack: err.stack } }
  return err === undefined ? {} : { error: { message: String(err) } }
}

function write(level: Level, message: string, fields: Record<string, unknown> = {}, err?: unknown) {
  const record: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    severity: SEVERITY[level],
    level,
    message,
    ...fields,
    ...errorFields(err),
  }
  if (tracingEnabled) {
    // Adds dd.trace_id, dd.span_id, dd.service, dd.env and dd.version.
    const span = tracer.scope().active()
    if (span) tracer.inject(span.context(), 'log', record)
  }
  const line = JSON.stringify(record)
  if (level === 'error' || level === 'warn') process.stderr.write(line + '\n')
  else process.stdout.write(line + '\n')
  if (logFile) {
    try {
      appendFileSync(logFile, line + '\n')
    } catch {
      // Never fail a request because a log line couldn't be written.
    }
  }
}

export const logger = {
  debug: (message: string, fields?: Record<string, unknown>) => write('debug', message, fields),
  info: (message: string, fields?: Record<string, unknown>) => write('info', message, fields),
  warn: (message: string, fields?: Record<string, unknown>) => write('warn', message, fields),
  error: (message: string, err?: unknown, fields?: Record<string, unknown>) => write('error', message, fields, err),
}
