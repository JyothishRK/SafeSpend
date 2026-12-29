import { z } from 'zod'

// zod compiles schemas with `new Function`, which the page's Content Security Policy blocks and reports.
z.config({ jitless: true })

export { z }
