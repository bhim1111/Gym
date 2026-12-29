import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import athlete from '../../assets/athlete.webp'
import { useDashboard } from '../../data/DashboardData.jsx'
import { useSession } from '../../data/Session.jsx'
import { heroSlides } from '../../data/mockData.js'
import { Button, IconButton } from '../ui/Button.jsx'

export function HeroBanner({ navigate }) {
  const { today, renewalsDue } = useDashboard()
  const { user } = useSession()
  const slides = heroSlides(renewalsDue)
  const [index, setIndex] = useState(0)
  const slide = slides[index]
  const move = (step) => setIndex((i) => (i + step + slides.length) % slides.length)

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Announcements"
      className="relative flex min-h-90 min-w-0 flex-col overflow-hidden rounded-card bg-card p-6 md:p-8"
    >
      <div className="relative sm:max-w-[48%]">
        <p className="text-sm text-muted">{today}</p>
        <h1 className="mt-1 text-lg font-semibold">Welcome back, {user.name.split(' ')[0]}</h1>
        <div key={index} aria-live="polite" className="fade-up mt-6">
          <h2 className="text-balance text-3xl font-extrabold leading-tight">{slide.headline}</h2>
          <p className="mt-3 max-w-sm text-muted">{slide.body}</p>
          <Button className="mt-6" onClick={() => navigate(slide.page, slide.params)}>{slide.cta}</Button>
        </div>
      </div>

      <div className="relative -ml-3 flex items-center pt-6 sm:mt-auto">
        <IconButton label="Previous announcement" onClick={() => move(-1)}>
          <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
        {slides.map((s, i) => (
          <button
            key={s.cta}
            type="button"
            aria-label={`Show announcement ${i + 1} of ${slides.length}`}
            aria-current={i === index || undefined}
            onClick={() => setIndex(i)}
            className="group grid h-8 min-w-7 place-items-center rounded"
          >
            <span className={`block h-2 rounded-full transition-all ${i === index ? 'w-7 bg-accent' : 'w-2 bg-muted group-hover:bg-white'}`} />
          </button>
        ))}
        <IconButton label="Next announcement" onClick={() => move(1)}>
          <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>

      {/* Orange field and athlete: decorative, so hidden from assistive tech. */}
      <div aria-hidden="true" className="pointer-events-none relative -mx-6 -mb-6 mt-4 h-60 overflow-hidden sm:absolute sm:inset-y-0 sm:right-0 sm:m-0 sm:h-auto sm:w-[52%]">
        <div className="absolute inset-0 bg-accent sm:[clip-path:polygon(38%_0,100%_0,100%_100%,16%_100%)]" />
        <img src={athlete} alt="" className="absolute bottom-0 left-1/2 h-[94%] w-auto max-w-none -translate-x-1/2 sm:left-0 sm:h-auto sm:w-[122%] sm:translate-x-0" />
      </div>
    </section>
  )
}
