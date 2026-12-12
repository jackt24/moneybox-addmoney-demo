/**
 * Which environment the suite runs against. CI sets MBDEMO_ENV; everything else follows from it.
 *   e1  main build, Firebase project mbdemo-e1
 *   e2  release candidate, Firebase project mbdemo-e2
 */
export const ENV = process.env.MBDEMO_ENV ?? 'e1'
if (!['e1', 'e2'].includes(ENV)) throw new Error(`MBDEMO_ENV must be e1 or e2, not "${ENV}"`)

/** Each flavor installs as its own app id (android/app/build.gradle.kts). */
export const APP_PACKAGE = `com.mbdemo.app.${ENV}`
