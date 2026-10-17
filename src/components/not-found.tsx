import { Link } from '@tanstack/react-router'
import { motion } from 'motion/react'
import { ArrowRight, House } from '@phosphor-icons/react'
import { Button } from '#/components/ui/button'
import { SioraMark } from '#/components/siora-mark'

export function NotFoundPage() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-6 py-16 text-center">
      <div className="relative z-10 flex flex-col items-center">
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="text-7xl font-bold tracking-tight text-primary sm:text-8xl"
        >
          404
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.45, ease: 'easeOut' }}
          className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
        >
          Page not found
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.45, ease: 'easeOut' }}
          className="mt-3 max-w-md text-balance text-muted-foreground"
        >
          The page you're looking for doesn't exist or has been moved. Let's get you back on track.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35, duration: 0.45, ease: 'easeOut' }}
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          <Button size="lg" className="gap-2 rounded-xl" render={<Link to="/" />}>
            <House size={16} weight="duotone" />
            Back to home
          </Button>
          <Button variant="outline" size="lg" className="gap-2 rounded-xl" render={<Link to="/c/$id" params={{ id: 'new' }} />}>
            Start a new chat
            <ArrowRight size={16} weight="bold" />
          </Button>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5, duration: 0.4 }}
          className="mt-12 flex items-center gap-2 text-muted-foreground"
        >
          <SioraMark className="h-4 w-4" />
          <span className="text-sm">Siora AI · nothing lost, only routed</span>
        </motion.div>
      </div>
    </div>
  )
}