import { useEffect, useRef } from 'react'
import type { ForwardRefExoticComponent, RefAttributes, MouseEventHandler } from 'react'

export type AnimateIconHandle = { startAnimation: () => void; stopAnimation: () => void }

export type AnimateIconComponent = ForwardRefExoticComponent<
  RefAttributes<AnimateIconHandle> & {
    size?: number
    duration?: number
    className?: string
    isAnimated?: boolean
    color?: string
    onClick?: MouseEventHandler<HTMLDivElement>
  }
>

/** Plays the icon's one-shot animation on click. Wraps @animateicons/react icons. */
export function ClickIcon({
  icon: Icon,
  size,
  duration = 1,
  className,
}: {
  icon: AnimateIconComponent
  size?: number
  duration?: number
  className?: string
}) {
  const iconRef = useRef<AnimateIconHandle>(null)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current)
    }
  }, [])

  return (
    <Icon
      ref={iconRef}
      isAnimated={false}
      size={size}
      duration={duration}
      className={className ? `shrink-0 ${className}` : 'shrink-0'}
      onClick={() => {
        iconRef.current?.startAnimation()
        if (stopTimer.current) clearTimeout(stopTimer.current)
        stopTimer.current = setTimeout(() => {
          iconRef.current?.stopAnimation()
          stopTimer.current = null
        }, duration * 1200)
      }}
    />
  )
}
