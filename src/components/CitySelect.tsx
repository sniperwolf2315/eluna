import { CITIES_COLOMBIA } from '@/data/cities-colombia'

interface CitySelectProps {
  id?: string
  value: string
  onChange: (city: string) => void
  required?: boolean
  disabled?: boolean
  placeholder?: string
  label?: string
  /** Sin opción vacía; útil cuando la ciudad debe venir preseleccionada */
  hideEmptyOption?: boolean
}

export function CitySelect({
  id = 'city-select',
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder = 'Selecciona ciudad',
  label = 'Ciudad',
  hideEmptyOption = false,
}: CitySelectProps) {
  const selectValue = value || (hideEmptyOption ? CITIES_COLOMBIA[0] : '')

  return (
    <label>
      {label}
      {required && ' *'}
      <select
        id={id}
        required={required && !hideEmptyOption}
        disabled={disabled}
        value={selectValue}
        onChange={(e) => onChange(e.target.value)}
      >
        {!hideEmptyOption && <option value="">{placeholder}</option>}
        {CITIES_COLOMBIA.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
    </label>
  )
}
