import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from '@/app/App'
import '@/index.css'

// iOS Safari only applies the `:active` pseudo-class when a touchstart
// listener exists somewhere in the document. Without this, every
// `active:scale-*` press-feedback class in the app is silently dead on
// iOS touch. Do not remove — it looks like dead code but isn't.
document.addEventListener('touchstart', () => {}, { passive: true })

registerSW({ immediate: true })
// Earlier versions kept API answers here, whoever was signed in.
if ('caches' in window) void caches.delete('api-cache')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
