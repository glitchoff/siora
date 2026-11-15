import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  // Resolve synchronously on the first render. Initialising to `undefined` and
  // correcting in an effect meant the first render reported "not mobile", so
  // anything that acts on that value during mount (an `autoFocus` textarea, for
  // one) fired on phones before the effect could correct it.
  const [isMobile, setIsMobile] = React.useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT,
  )

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql.addEventListener("change", onChange)
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
