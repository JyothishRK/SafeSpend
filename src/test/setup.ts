import '@testing-library/jest-dom/vitest'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

// Tests read rupees, wherever they run.
useSettingsStore.setState({ currency: 'INR' })

// jsdom has no matchMedia — motion/react's useReducedMotion() (and any
// future prefers-color-scheme/media-query code) calls it unconditionally.
// Defaults to "no preference" (matches: false); override per-test with
// `vi.spyOn(window, 'matchMedia')` when a test needs a specific query to match.
// jsdom also has no ResizeObserver — several Radix primitives (Switch's
// internal sizing, among others) call it unconditionally on mount.
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}
