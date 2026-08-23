import { escapeHtml } from './resendMail.ts'

export const ELUNA_TAGLINE = 'Sueña bonito, vive bonito.'

export type CustomerWelcome = {
  name: string
  phone?: string | null
  email?: string | null
}

function firstName(name: string): string {
  const part = name.trim().split(/\s+/).filter(Boolean)[0]
  return part || ''
}

function customerLines(customer: CustomerWelcome): string[] {
  const lines: string[] = []
  const name = customer.name.trim()
  if (name) lines.push(`Nombre: ${name}`)
  const phone = String(customer.phone ?? '').trim()
  if (phone) lines.push(`Teléfono: ${phone}`)
  const email = String(customer.email ?? '').trim()
  if (email) lines.push(`Correo: ${email}`)
  return lines
}

/** Saludo personalizado: eslogan + datos de quien compró, al inicio del correo. */
export function buildCustomerWelcome(customer: CustomerWelcome): { html: string; text: string } {
  const name = customer.name.trim() || 'tú'
  const first = firstName(name) || name
  const lines = customerLines({ ...customer, name })
  const thanks = `Gracias por hacer parte de ELUNA. Este comprobante es para ti, ${first}.`
  const sloganBody = `En cada prenda hay un pedacito de calma y de casa. Gracias por elegirnos, ${first}: tu visita hace más bonito este rincón. Cuando quieras soñar otra vez, aquí te esperamos.`

  const detailsHtml = lines
    .map((line) => {
      const [label, ...rest] = line.split(': ')
      return `<p style="margin:0 0 4px;"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(rest.join(': '))}</p>`
    })
    .join('')

  const html = `
    <div style="background:#faf6f0; border:1px solid #eadfce; border-radius:14px; padding:18px 18px 16px; margin:0 0 22px;">
      <p style="margin:0 0 10px; font-size:18px; color:#2c241c;">Hola, <strong>${escapeHtml(first)}</strong>,</p>
      <p style="margin:0 0 12px; font-size:15px; line-height:1.55; color:#3d342a;"><strong>Gracias por hacer parte de ELUNA.</strong> Este comprobante es para ti, ${escapeHtml(first)}.</p>
      ${
        detailsHtml
          ? `<div style="background:#fff; border-radius:10px; padding:12px 14px; margin:0 0 12px;">
              <p style="margin:0 0 8px; font-size:11px; letter-spacing:0.08em; text-transform:uppercase; color:#8a7a68;">Quien realizó la compra</p>
              ${detailsHtml}
            </div>`
          : ''
      }
      <p style="margin:0 0 10px; font-size:15px; line-height:1.65; color:#3d342a;">${escapeHtml(sloganBody)}</p>
      <p style="margin:0; font-family:Georgia, 'Times New Roman', serif; font-size:16px; font-style:italic; color:#6b5e52;">${escapeHtml(ELUNA_TAGLINE)}</p>
    </div>`

  const text = `Hola, ${first},

${thanks}

${lines.length ? `Quien realizó la compra\n${lines.join('\n')}\n` : ''}
${sloganBody}

${ELUNA_TAGLINE}
`

  return { html, text }
}
