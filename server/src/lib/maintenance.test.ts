import { expect, it } from 'vitest'
import { isMaintenance } from './maintenance.js'

it.each(['on', 'ON', ' on ', 'true', 'yes', '1'])('%j switches it on', (value) => expect(isMaintenance(value)).toBe(true))
it.each([undefined, '', 'off', 'false', 'no', '0', 'one'])('%j leaves it off', (value) => expect(isMaintenance(value)).toBe(false))
