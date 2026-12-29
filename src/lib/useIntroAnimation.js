import { useEffect, useState } from 'react'

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// True only while the first draw plays. Recharts restarts its animation on every
// resize, which would blank the charts each time the window changes size.
export function useIntroAnimation(duration) {
  const [active, setActive] = useState(!reduceMotion)
  useEffect(() => {
    const timer = setTimeout(() => setActive(false), duration + 300)
    return () => clearTimeout(timer)
  }, [duration])
  return { isAnimationActive: active, animationDuration: duration }
}
