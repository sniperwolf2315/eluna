import { requireAdmin, requireStaff, corsHeaders, jsonResponse } from '../_shared/adminAuth.ts'
import { fetchCompanyNotifyEmails } from '../_shared/resendMail.ts'
import { sendAppEmail, sendTestEmail } from '../_shared/mailer.ts'
import {
  buildInventoryNoticeEmail,
  buildSaleInvoiceEmail,
  buildVendorStatementEmail,
  fetchInventoryNotice,
  fetchSaleInvoice,
  fetchVendorStatement,
  type InventoryNoticeKind,
  type SaleSource,
} from '../_shared/accountEmail.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'Metodo no permitido' }, 405)

  try {
    const body = (await req.json()) as {
      type?: 'sale_invoice' | 'vendor_statement' | 'inventory_notice' | 'test'
      source?: SaleSource
      saleId?: string
      vendorId?: string
      paymentAmount?: number
      paymentNotes?: string | null
      kind?: InventoryNoticeKind
      productId?: string
      variantId?: string | null
      quantity?: number
      notes?: string | null
      to?: string
    }

    if (body.type === 'test') {
      const { adminClient } = await requireAdmin(req)
      const result = await sendTestEmail(adminClient, String(body.to ?? ''))
      return jsonResponse({ ok: true, via: result.via })
    }

    const { adminClient } = await requireStaff(req)
    const notify = await fetchCompanyNotifyEmails(adminClient)

    if (body.type === 'sale_invoice') {
      if (!body.source || !body.saleId) {
        return jsonResponse({ error: 'source y saleId son requeridos' }, 400)
      }
      const invoice = await fetchSaleInvoice(adminClient, body.source, body.saleId)
      const payload = buildSaleInvoiceEmail(invoice)
      const to = invoice.extraRecipients.length ? invoice.extraRecipients : notify
      if (to.length === 0) {
        return jsonResponse(
          { error: 'No hay destinatario: configura el correo de la empresa o el del cliente.' },
          400
        )
      }
      await sendAppEmail(adminClient, {
        to,
        cc: notify,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      })
      return jsonResponse({ ok: true })
    }

    if (body.type === 'vendor_statement') {
      if (!body.vendorId || body.paymentAmount == null) {
        return jsonResponse({ error: 'vendorId y paymentAmount son requeridos' }, 400)
      }
      const statement = await fetchVendorStatement(
        adminClient,
        body.vendorId,
        Number(body.paymentAmount),
        body.paymentNotes ?? null
      )
      const payload = buildVendorStatementEmail(statement)
      await sendAppEmail(adminClient, {
        to: [statement.vendorEmail],
        cc: notify,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      })
      return jsonResponse({ ok: true })
    }

    if (body.type === 'inventory_notice') {
      if (!body.vendorId || !body.productId || !body.kind || !body.quantity) {
        return jsonResponse({ error: 'vendorId, productId, kind y quantity son requeridos' }, 400)
      }
      const notice = await fetchInventoryNotice(adminClient, {
        kind: body.kind,
        vendorId: body.vendorId,
        productId: body.productId,
        variantId: body.variantId ?? null,
        quantity: Number(body.quantity),
        notes: body.notes ?? null,
      })
      const payload = buildInventoryNoticeEmail(notice)
      await sendAppEmail(adminClient, {
        to: [notice.vendorEmail],
        cc: notify,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      })
      return jsonResponse({ ok: true })
    }

    return jsonResponse({ error: 'Tipo invalido' }, 400)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('send-account-email:', msg)
    return jsonResponse({ error: msg }, 400)
  }
})
