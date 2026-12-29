import { API_URL } from '@/shared/services/api/client'

export const CLAUDE_DIRECTORY = 'https://claude.ai/directory/safespend'
export const PRODUCT_HUNT = 'https://www.producthunt.com/products/safespend-2'
export const SOURCE_CODE = 'https://github.com/JyothishRK/SafeSpend'
export const CONNECTOR = `${(API_URL || 'https://safespend-3f05.onrender.com').replace(/\/+$/, '')}/mcp`

/** Product Hunt opens the launch at 12:01 am Pacific on 7 January 2027. Before that, the page only names the day. */
const LAUNCH = Date.parse('2027-01-07T08:01:00Z')
export const isLaunched = (now = Date.now()) => now >= LAUNCH

/** The month in the page's example: 510 left with 6 days to go, today included. */
export const EXAMPLE = { left: 510, days: 6, today: 85 }
/** What is safe to spend tomorrow, if `spend` goes out today. */
export const tomorrowAfter = (spend: number) => Math.max(0, EXAMPLE.left - spend) / (EXAMPLE.days - 1)
