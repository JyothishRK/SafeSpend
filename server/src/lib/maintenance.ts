/**
 * The maintenance switch (docs/08-MAINTENANCE.md): MAINTENANCE=on, read when the API starts and when the
 * web app is built. Anything else is off, so a typing mistake never closes the app.
 */
export const isMaintenance = (value: string | undefined) => /^(on|true|yes|1)$/i.test(value?.trim() ?? '')

export const MAINTENANCE_MESSAGE =
  'SafeSpend is down for maintenance and will be back soon. The web app still keeps new expenses on your device.'
/** Seconds after which a client may ask again. */
export const RETRY_AFTER = '120'
