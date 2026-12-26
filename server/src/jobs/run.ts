/** A job that fails is logged. Without this, one database error in a job would end the whole server. */
export function runSafely(name: string, job: () => Promise<unknown>) {
  job().catch((err: unknown) => console.error(`[${name}]`, err instanceof Error ? err.message : err))
}
