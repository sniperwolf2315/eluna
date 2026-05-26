import { useEffect } from 'react'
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
  const dept = department || DEFAULT_DEPARTMENT
  const municipalities = getMunicipalities(dept)

  const municipalityValue =
    municipality && municipalities.includes(municipality)
      ? municipality
      : municipalities[0] ?? ''

  useEffect(() => {
    if (!municipalityValue) return
    if (!municipality || !municipalities.includes(municipality)) {
      onMunicipalityChange(municipalityValue)
    }
  }, [municipality, municipalities, municipalityValue, onMunicipalityChange])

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
          <select
            required={required}
            value={municipalityValue}
            onChange={(e) => onMunicipalityChange(e.target.value)}
          >
            {municipalities.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {municipalityValue && (
            <span className="muted small">
              Envío a: <strong>{municipalityValue}</strong>, {dept}
            </span>
          )}
        </label>
      </div>
    </div>
  )
}
