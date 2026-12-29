import { letterR, letters } from '../../assets/logoPaths.js'

/* The ROWX logo takes the text colour around it. mark: only the R, for narrow places. */
export function Logo({ mark, className = '' }) {
  return (
    <svg viewBox={mark ? '0 10 142 92' : '0 0 513 140'} role="img" aria-label="ROWX" fill="currentColor" fillRule="evenodd" className={`shrink-0 ${className}`}>
      <path d={letterR} />
      {!mark && <path d={letters} />}
    </svg>
  )
}
