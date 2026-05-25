/** Departamentos y municipios para envío (lista estandarizada) */
export interface DepartmentColombia {
  name: string
  municipalities: readonly string[]
}

export const DEPARTMENTS_COLOMBIA: readonly DepartmentColombia[] = [
  {
    name: 'Cundinamarca',
    municipalities: [
      'Bogotá',
      'Soacha',
      'Chía',
      'Cajicá',
      'Zipaquirá',
      'Mosquera',
      'Funza',
      'Madrid',
      'Facatativá',
      'Fusagasugá',
      'Girardot',
      'La Mesa',
      'Silvania',
      'Pacho',
    ],
  },
  {
    name: 'Antioquia',
    municipalities: ['Medellín', 'Bello', 'Envigado', 'Itagüí'],
  },
  {
    name: 'Valle del Cauca',
    municipalities: ['Cali', 'Palmira', 'Yumbo'],
  },
  {
    name: 'Atlántico',
    municipalities: ['Barranquilla', 'Soledad'],
  },
  {
    name: 'Bolívar',
    municipalities: ['Cartagena'],
  },
  {
    name: 'Santander',
    municipalities: ['Bucaramanga'],
  },
  {
    name: 'Risaralda',
    municipalities: ['Pereira', 'Dosquebradas'],
  },
  {
    name: 'Caldas',
    municipalities: ['Manizales'],
  },
  {
    name: 'Quindío',
    municipalities: ['Armenia'],
  },
  {
    name: 'Tolima',
    municipalities: ['Ibagué'],
  },
  {
    name: 'Meta',
    municipalities: ['Villavicencio'],
  },
  {
    name: 'Norte de Santander',
    municipalities: ['Cúcuta'],
  },
  {
    name: 'Magdalena',
    municipalities: ['Santa Marta'],
  },
  {
    name: 'Córdoba',
    municipalities: ['Montería'],
  },
  {
    name: 'Huila',
    municipalities: ['Neiva'],
  },
  {
    name: 'Nariño',
    municipalities: ['Pasto'],
  },
  {
    name: 'Cauca',
    municipalities: ['Popayán'],
  },
  {
    name: 'Boyacá',
    municipalities: ['Tunja', 'Duitama', 'Sogamoso'],
  },
  {
    name: 'Cesar',
    municipalities: ['Valledupar'],
  },
  {
    name: 'La Guajira',
    municipalities: ['Riohacha'],
  },
  {
    name: 'Sucre',
    municipalities: ['Sincelejo'],
  },
  {
    name: 'Caquetá',
    municipalities: ['Florencia'],
  },
] as const

export const DEFAULT_DEPARTMENT = DEPARTMENTS_COLOMBIA[0].name

export function getMunicipalities(department: string): string[] {
  const dept = DEPARTMENTS_COLOMBIA.find((d) => d.name === department)
  return dept ? [...dept.municipalities] : []
}

export function findDepartmentByMunicipality(municipality: string): string | null {
  for (const dept of DEPARTMENTS_COLOMBIA) {
    if (dept.municipalities.includes(municipality)) return dept.name
  }
  return null
}
