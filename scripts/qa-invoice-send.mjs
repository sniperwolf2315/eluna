/**
 * QA del envío de factura física: contacto, mayorista, stock y WhatsApp +57.
 * No crea ventas ni descuenta inventario.
 */
import {
  filledSaleLines,
  invoiceSendBlock,
  invoiceUnitPrice,
  invoiceWhatsappNumber,
  physicalStockKey,
  retailSaleErrorMessage,
} from '../src/lib/invoiceSend.ts'

const failures = []

function check(name, condition) {
  if (condition) {
    console.log(`ok  ${name}`)
    return
  }
  failures.push(name)
  console.error(`FAIL ${name}`)
}

check(
  'bloquea factura sin correo ni WhatsApp',
  invoiceSendBlock({ hasParty: true, name: 'Ana', phone: '', email: '' })?.includes('correo')
)
check(
  'permite solo correo',
  invoiceSendBlock({ hasParty: false, name: 'Ana', phone: '', email: 'ana@eluna.com' }) === null
)
check(
  'permite solo WhatsApp',
  invoiceSendBlock({ hasParty: false, name: 'Ana', phone: '324 361 9920', email: '' }) === null
)
check(
  'rechaza correo inválido que el navegador antes frenaba en silencio',
  Boolean(invoiceSendBlock({ hasParty: true, name: 'Ana', phone: '', email: 'ana' }))
)
check(
  'rechaza teléfono corto',
  Boolean(invoiceSendBlock({ hasParty: true, name: 'Ana', phone: '12345', email: '' }))
)
check(
  'acepta teléfono con +57',
  invoiceSendBlock({ hasParty: true, name: 'Ana', phone: '+57 324 361 9920', email: '' }) === null
)
check(
  'exige nombre si no hay cliente ni vendedor',
  Boolean(invoiceSendBlock({ hasParty: false, name: '  ', phone: '3001234567', email: '' }))
)

check('precio detal usa oferta', invoiceUnitPrice({ price: 150000, sale_price: 120000, vendor_price: 100000 }, false) === 120000)
check('precio detal sin oferta usa público', invoiceUnitPrice({ price: 150000, sale_price: null, vendor_price: 100000 }, false) === 150000)
check(
  'vendedor se liquida a mayorista',
  invoiceUnitPrice({ price: 150000, sale_price: 120000, vendor_price: 100000 }, true) === 100000
)
check(
  'mayorista sin vendor_price usa el público',
  invoiceUnitPrice({ price: 150000, vendor_price: null }, true) === 150000
)

check(
  'ignora líneas vacías que bloqueaban el botón',
  filledSaleLines([{ productId: 'abc' }, { productId: '' }, { productId: '  ' }]).length === 1
)

check('clave de stock físico', physicalStockKey('prod', null) === 'prod:' && physicalStockKey('prod', 'var') === 'prod:var')
check(
  'mensaje de stock',
  retailSaleErrorMessage('insufficient_stock').includes('bodega física')
)
check('whatsapp local recibe +57', invoiceWhatsappNumber('3243619920') === '573243619920')
check('whatsapp ya internacional no duplica 57', invoiceWhatsappNumber('+57 324 361 9920') === '573243619920')

if (failures.length) {
  console.error(`\n${failures.length} prueba(s) fallaron`)
  process.exit(1)
}
console.log('\nQA de envío de factura: todas pasaron')
