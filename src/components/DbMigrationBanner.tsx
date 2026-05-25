interface DbMigrationBannerProps {
  title?: string
}

export function DbMigrationBanner({
  title = 'Falta ejecutar migraciones en Supabase',
}: DbMigrationBannerProps) {
  return (
    <div className="admin-alert" role="alert">
      <strong>{title}</strong>
      <p className="small" style={{ marginTop: '0.5rem' }}>
        Abre tu proyecto en Supabase → <strong>SQL Editor</strong> → pega y ejecuta el archivo{' '}
        <code>supabase/schema.sql</code> (o <code>reset.sql</code> + <code>schema.sql</code> en desarrollo).
        Ver <code>supabase/README.md</code>. Luego recarga esta página.
      </p>
    </div>
  )
}
