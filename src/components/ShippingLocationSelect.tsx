import { useMemo, useState } from 'react'
import {
  DEFAULT_DEPARTMENT,
  DEPARTMENTS_COLOMBIA,
  getMunicipalities,
} from '@/data/locations-colombia'

interface ShippingLocationSelectProps {
  department: string
  municipality: string
  onDepartmentChange: (department: string) => void
  onMunicipalityChange: (municipality: string) => void
  required?: boolean
}

export function ShippingLocationSelect({
  department,
  municipality,
  onDepartmentChange,
  onMunicipalityChange,
  required = true,
}: ShippingLocationSelectProps) {
  const [municipalityFilter, setMunicipalityFilter] = useState('')

  const dept = department || DEFAULT_DEPARTMENT
  const municipalities = getMunicipalities(dept)

  const filteredMunicipalities = useMemo(() => {
    const q = municipalityFilter.trim().toLowerCase()
    if (!q) return municipalities
    return municipalities.filter((m) => m.toLowerCase().includes(q))
  }, [municipalities, municipalityFilter])

  const municipalityValue =
    municipality && municipalities.includes(municipality)
      ? municipality
      : filteredMunicipalities[0] ?? municipalities[0] ?? ''

  function handleMunicipalityChange(value: string) {
    setMunicipalityFilter('')
    onMunicipalityChange(value)
  }

  return (
    <div className="shipping-location">
      <div className="form-row">
        <label>
          Departamento{required ? ' *' : ''}
          <select
            required={required}
            value={dept}
            onChange={(e) => {
              const nextDept = e.target.value
              const firstMunicipality = getMunicipalities(nextDept)[0] ?? ''
              setMunicipalityFilter('')
              onDepartmentChange(nextDept)
              onMunicipalityChange(firstMunicipality)
            }}
          >
            {DEPARTMENTS_COLOMBIA.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Municipio{required ? ' *' : ''}
          <input
            type="search"
            className="municipality-filter"
            placeholder="Buscar municipio…"
            value={municipalityFilter}
            onChange={(e) => setMunicipalityFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredMunicipalities.length > 0) {
                e.preventDefault()
                handleMunicipalityChange(filteredMunicipalities[0])
              }
            }}
            aria-label="Filtrar municipio"
          />
          <select
            required={required}
            value={
              filteredMunicipalities.includes(municipalityValue)
                ? municipalityValue
                : filteredMunicipalities[0] ?? ''
            }
            onChange={(e) => handleMunicipalityChange(e.target.value)}
          >
            {filteredMunicipalities.length === 0 ? (
              <option value="">Sin coincidencias — ajusta la búsqueda</option>
            ) : (
              filteredMunicipalities.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))
            )}
          </select>
          <span className="muted small">
            {municipality ? (
              <>
                Seleccionado: <strong>{municipality}</strong> · {municipalities.length}{' '}
                municipios en {dept}
              </>
            ) : (
              <>
                {municipalities.length} municipios en {dept}
              </>
            )}
          </span>
        </label>
      </div>
    </div>
  )
}
