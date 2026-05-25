import { DEPARTMENTS_COLOMBIA } from '@/data/locations-colombia'

/** Ciudades/municipios estandarizados (derivados de departamentos) */
export const CITIES_COLOMBIA = DEPARTMENTS_COLOMBIA.flatMap((d) => d.municipalities)

export type CityColombia = (typeof CITIES_COLOMBIA)[number]
