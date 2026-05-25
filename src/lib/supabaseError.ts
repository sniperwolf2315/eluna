/** Mensaje legible desde errores de Supabase / PostgREST */
export function formatSupabaseError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Error desconocido'

  const e = err as { message?: string; code?: string; details?: string; hint?: string }
  const parts = [e.message, e.details, e.hint].filter(Boolean)
  if (parts.length) return parts.join(' — ')

  if (err instanceof Error) return err.message
  return 'Error desconocido'
}
