/** Mensaje legible desde errores de Supabase / PostgREST */
export function formatSupabaseError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Error desconocido'

  const e = err as { message?: string; code?: string; details?: string; hint?: string }
  const parts = [e.message, e.details, e.hint].filter(Boolean)
  if (parts.length) return parts.join(' — ')

  if (err instanceof Error) return err.message
  return 'Error desconocido'
}

/** Extrae el JSON de error de una Edge Function (evita el genérico "non-2xx"). */
export async function formatEdgeFunctionError(err: unknown): Promise<string> {
  if (!err || typeof err !== 'object') return formatSupabaseError(err)

  const ctx = (err as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await ctx.json()) as { error?: string; message?: string }
      if (body?.error) return body.error
      if (body?.message) return body.message
    } catch {
      // ignore parse errors
    }
  }

  const msg = formatSupabaseError(err)
  if (msg.includes('non-2xx')) {
    return 'La función del servidor falló. Revisa los Secrets de Wompi en Supabase (WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET, WOMPI_EVENTS_SECRET).'
  }
  return msg
}
