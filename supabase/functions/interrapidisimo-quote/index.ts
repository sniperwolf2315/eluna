/**
 * Cotización envío Inter Rapidísimo vía Skydropx (o estimación desde Facatativá).
 *
 * Secrets en Supabase → Edge Functions → Secrets:
 * - SKYDROPX_API_KEY
 * - INTER_RAPIDISIMO_TEMPLATE_ID  (dirección origen verificada en Facatativá)
 *
 * Activar en frontend: VITE_USE_SHIPPING_API=true
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const ORIGIN = 'Facatativá, Cundinamarca'

interface QuoteBody {
  city: string
  department?: string
  subtotal: number
  itemCount: number
  weightKg?: number
}

function normalizeCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function localQuote(body: QuoteBody) {
  const n = normalizeCity(body.city)
  const itemCount = body.itemCount || 1
  let base = 18500
  let eta = '3-6 días hábiles'
  let label = 'Envío nacional · Inter Rapidísimo'

  if (body.subtotal >= 250000) {
    return {
      cost: 0,
      label: 'Envío gratis (pedido mayor a $250.000)',
      etaDays: '2-4 días hábiles',
      origin: ORIGIN,
      source: 'local',
    }
  }

  if (n.includes('facatativa')) {
    base = 7500
    eta = '1-2 días hábiles'
    label = 'Envío local Facatativá'
  } else if (
    ['bogota', 'soacha', 'chia', 'mosquera', 'funza', 'madrid', 'zipacon', 'cajica'].includes(n)
  ) {
    base = 9500
    eta = '1-3 días hábiles'
    label = 'Envío Sabana / Bogotá'
  } else if (
    ['fusagasuga', 'silvania', 'girardot', 'la mesa', 'pacho'].includes(n)
  ) {
    base = 11000
    eta = '2-4 días hábiles'
    label = 'Envío Cundinamarca'
  } else if (
    ['medellin', 'cali', 'barranquilla', 'bucaramanga', 'cartagena', 'pereira'].includes(n)
  ) {
    base = 14000
    eta = '2-5 días hábiles'
    label = 'Envío ciudad principal'
  }

  const extra = Math.max(0, itemCount - 1) * 2500
  return {
    cost: base + extra,
    label: `${label} (estimado)`,
    etaDays: eta,
    origin: ORIGIN,
    source: 'local',
  }
}

async function skydropxQuote(body: QuoteBody, templateId: string, apiKey: string) {
  const weight = body.weightKg ?? Math.max(1, body.itemCount)
  const res = await fetch('https://api.skydropx.com/v1/quotations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      quotation: {
        address_from: { template_id: templateId },
        address_to: {
          country_code: 'CO',
          postal_code: '',
          area_level1: body.department?.trim() || 'Cundinamarca',
          area_level2: body.city,
          area_level3: body.city,
        },
        parcels: [
          {
            weight,
            length: 20,
            width: 15,
            height: 10,
            weight_unit: 'KG',
            length_unit: 'CM',
          },
        ],
      },
    }),
  })

  if (!res.ok) {
    throw new Error(`Skydropx ${res.status}`)
  }

  const json = await res.json()
  const rates = json?.data?.attributes?.rates ?? json?.rates ?? []
  const interRate = Array.isArray(rates)
    ? rates.find(
        (r: { provider?: string; carrier?: string }) =>
          String(r.provider ?? r.carrier ?? '')
            .toLowerCase()
            .includes('inter') ||
          String(r.provider ?? r.carrier ?? '')
            .toLowerCase()
            .includes('rapid')
      ) ?? rates[0]
    : null

  const cost = Number(interRate?.total ?? interRate?.amount ?? 0)
  if (!cost) throw new Error('Sin tarifa')

  return {
    cost: Math.round(cost),
    label: 'Inter Rapidísimo (cotización API)',
    etaDays: interRate?.days ?? interRate?.delivery_days ?? '3-5 días hábiles',
    origin: ORIGIN,
    source: 'api',
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = (await req.json()) as QuoteBody
    const apiKey = Deno.env.get('SKYDROPX_API_KEY')
    const templateId = Deno.env.get('INTER_RAPIDISIMO_TEMPLATE_ID')

    let result
    if (apiKey && templateId && body.city?.trim()) {
      try {
        result = await skydropxQuote(body, templateId, apiKey)
      } catch {
        result = localQuote(body)
        result.label += ' · respaldo local'
      }
    } else {
      result = localQuote(body)
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
