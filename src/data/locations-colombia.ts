import divipola from '@/data/colombia-divipola.json'

export interface DepartmentColombia {
  name: string
  municipalities: string[]
}

/** 32 departamentos y ~1100 municipios (DIVIPOLA / fuente pública) */
export const DEPARTMENTS_COLOMBIA: readonly DepartmentColombia[] = divipola as DepartmentColombia[]

export const DEFAULT_DEPARTMENT =
  DEPARTMENTS_COLOMBIA.find((d) => d.name === 'Cundinamarca')?.name ??
  DEPARTMENTS_COLOMBIA[0]?.name ??
  ''

export function getMunicipalities(department: string): string[] {
  const dept = DEPARTMENTS_COLOMBIA.find((d) => d.name === department)
  return dept ? [...dept.municipalities] : []
}

/** Lista plana única de municipios (proveedores, envío) */
export function getAllMunicipalities(): string[] {
  const set = new Set<string>()
  for (const d of DEPARTMENTS_COLOMBIA) {
    for (const m of d.municipalities) set.add(m)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}

export function findDepartmentByMunicipality(municipality: string): string | null {
  const matches = DEPARTMENTS_COLOMBIA.filter((d) =>
    d.municipalities.includes(municipality)
  )
  if (matches.length === 1) return matches[0].name
  return matches[0]?.name ?? null
}
