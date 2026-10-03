export function LegalSection({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="space-y-3 scroll-mt-20">
      <h2 className="text-lg font-bold text-foreground">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  )
}

export function LegalBullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function LegalCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <p className="mb-1 text-sm font-semibold text-foreground">{label}</p>
      <div className="text-sm text-muted-foreground">{children}</div>
    </div>
  )
}

export function LegalToc({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <nav className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <p className="mb-3 text-xs font-semibold tracking-widest uppercase text-muted-foreground">On this page</p>
      <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
        {items.map(([label, href]) => (
          <li key={href}>
            <a href={href} className="text-muted-foreground transition-colors hover:text-[var(--lagoon)]">
              {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
