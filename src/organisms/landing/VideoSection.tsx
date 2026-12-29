import { useRef, useState } from 'react'
import { Band, Heading } from './parts'

/** The video is our own file, not an embed: the page promises no trackers. Nothing loads until it is played. */
export function VideoSection() {
  const video = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(false)
  return (
    <Band>
      <Heading>See it in 45 seconds</Heading>
      <div className="relative mt-[clamp(28px,3.4vw,48px)] overflow-hidden rounded-[clamp(18px,2.4vw,32px)] border">
        <video
          ref={video}
          src="/landing/safespend.mp4"
          poster="/landing/video-poster.webp"
          preload="none"
          playsInline
          controls={started}
          tabIndex={started ? 0 : -1}
          aria-label="SafeSpend in 45 seconds"
          className="block aspect-video w-full bg-[#eff3f4]"
        />
        {!started && (
          <button
            type="button"
            aria-label="Play the video, 45 seconds, with sound"
            onClick={() => {
              setStarted(true)
              video.current?.focus()
              // A refused start leaves the player's own controls to press.
              video.current?.play()?.catch(() => {})
            }}
            className="absolute inset-0 grid place-items-center rounded-[inherit] outline-none focus-visible:ring-4 focus-visible:ring-[#0b7468] focus-visible:ring-inset"
          >
            <span className="grid size-[clamp(64px,8vw,112px)] place-items-center rounded-full bg-[#0b7468] shadow-[0_12px_40px_#0a201c4d]">
              <svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true" className="ml-[6%] w-[44%]">
                <path d="M6 3.8v16.4a1 1 0 0 0 1.5.86l13.6-8.2a1 1 0 0 0 0-1.72L7.5 2.94A1 1 0 0 0 6 3.8z" />
              </svg>
            </span>
          </button>
        )}
      </div>
    </Band>
  )
}
