/**
 * Verifica que tu secreto de integridad coincide con Wompi.
 *
 * Uso (PowerShell):
 *   $env:WOMPI_INTEGRITY_SECRET="test_integrity_xxxx"
 *   node scripts/verify-wompi-signature.mjs eluna-ORDER_ID 12100000
 *
 * El ORDER_ID y monto deben ser los mismos del pedido que pagas.
 */
import { createHash } from 'crypto'

const secret = process.env.WOMPI_INTEGRITY_SECRET?.trim().replace(/^['"]|['"]$/g, '')
const reference = process.argv[2]
const amountInCents = process.argv[3]

if (!secret || !reference || !amountInCents) {
  console.error('Uso: WOMPI_INTEGRITY_SECRET=... node scripts/verify-wompi-signature.mjs REFERENCIA MONTO_CENTAVOS')
  console.error('Ejemplo: node scripts/verify-wompi-signature.mjs eluna-de7050ed-... 12100000')
  process.exit(1)
}

const payload = `${reference}${amountInCents}COP${secret}`
const hash = createHash('sha256').update(payload).digest('hex')

console.log('Referencia:', reference)
console.log('Monto centavos:', amountInCents)
console.log('Secreto empieza por:', secret.slice(0, 20) + '...')
console.log('Firma SHA256:', hash)
console.log('')
console.log('Compara esta firma con signature:integrity en la URL de Wompi.')
console.log('Si no coinciden, el secret en Supabase no es el del panel Wompi.')
