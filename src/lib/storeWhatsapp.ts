/** WhatsApp publicado en la página (botón de la tienda). En ajustes de empresa es 3022692273. */
export const STORE_WHATSAPP_NUMBER = '573022692273'
export const STORE_WHATSAPP_LABEL = '+57 302 269 2273'
export const STORE_WHATSAPP_URL = `https://wa.me/${STORE_WHATSAPP_NUMBER}`

export function formatStoreWhatsapp(phone: string | null | undefined): string {
  const digits = (phone ?? STORE_WHATSAPP_NUMBER).replace(/\D/g, '')
  const intl = digits.startsWith('57') ? digits : `57${digits}`
  const local = intl.slice(2)
  if (local.length === 10) return `+57 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
  return `+${intl}`
}
