import { env } from '../env.js'
import { prisma } from './prisma.js'

/** The currency and calendar of an account. */
export async function settingsOf(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { currency: true, timeZone: true } })
  return { currency: user?.currency ?? 'INR', timeZone: user?.timeZone ?? env.timeZone }
}
