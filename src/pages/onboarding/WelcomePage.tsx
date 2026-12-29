import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Answers } from '@/organisms/landing/Answers'
import { AppSection } from '@/organisms/landing/AppSection'
import { ClaudeSection } from '@/organisms/landing/ClaudeSection'
import { isLaunched } from '@/organisms/landing/facts'
import { Hero } from '@/organisms/landing/Hero'
import { LandingFooter } from '@/organisms/landing/LandingFooter'
import { LaunchBand } from '@/organisms/landing/LaunchBand'
import { TomorrowSlider } from '@/organisms/landing/TomorrowSlider'
import { VideoSection } from '@/organisms/landing/VideoSection'
import { confirmUnsavedLoss, startAsGuest } from '@/shared/services/sync/identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'

/** The landing page: what anyone sees who is neither signed in nor a guest yet. */
export default function WelcomePage() {
  const mode = useAuthStore((s) => s.mode)
  const navigate = useNavigate()
  const [launched] = useState(() => isLaunched())

  // The next screen starts at its top, also after the button at the end of this long page.
  useEffect(() => () => window.scrollTo({ top: 0, behavior: 'instant' }), [])

  if (mode !== 'anonymous') return <Navigate to="/" replace />

  const start = () => {
    if (startAsGuest(confirmUnsavedLoss)) navigate('/setup')
  }

  return (
    <div className="overflow-x-clip">
      <Hero onStart={start} launched={launched} />
      <main>
        <TomorrowSlider />
        <ClaudeSection />
        <VideoSection />
        <AppSection />
        <Answers />
        <LaunchBand launched={launched} />
      </main>
      <LandingFooter onStart={start} />
    </div>
  )
}
