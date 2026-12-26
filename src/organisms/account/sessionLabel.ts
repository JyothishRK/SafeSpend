/** "Chrome on Android" from a user agent, for telling sign-ins apart. Order matters: Edge also says Chrome. */
export function sessionLabel({ deviceName, userAgent }: { deviceName?: string | null; userAgent?: string | null }): string {
  if (deviceName === 'Claude connector') return 'Claude'
  if (!deviceName && !userAgent) return 'Earlier sign-in'
  const ua = userAgent ?? ''
  const pick = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(ua))?.[1]
  const browser = pick([
    [/Scriptable/, 'Scriptable widget'],
    [/Edg/, 'Edge'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari|AppleWebKit/, 'Safari'],
  ])
  const system = pick([
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Mac OS X/, 'Mac'],
    [/Linux/, 'Linux'],
  ])
  if (browser && system) return `${browser} on ${system}`
  return browser ?? system ?? 'Unknown device'
}
