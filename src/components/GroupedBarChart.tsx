interface ChartSeries {
  label: string
  values: number[]
  color: string
}

interface GroupedBarChartProps {
  labels: string[]
  series: ChartSeries[]
  height?: number
}

export function GroupedBarChart({ labels, series, height = 180 }: GroupedBarChartProps) {
  const width = 640
  const padL = 8
  const padR = 8
  const padT = 16
  const padB = 32
  const innerW = width - padL - padR
  const innerH = height - padT - padB
  const values = series.flatMap((s) => s.values)
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)))
  const hasNeg = values.some((v) => v < 0)
  const zeroY = hasNeg ? padT + innerH / 2 : padT + innerH
  const scaleH = hasNeg ? innerH / 2 : innerH
  const groupW = innerW / Math.max(labels.length, 1)
  const barW = Math.max(4, (groupW * 0.7) / Math.max(series.length, 1))
  const labelStep = labels.length > 10 ? 2 : 1

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="dashboard-chart" role="img">
      <line
        x1={padL}
        y1={zeroY}
        x2={width - padR}
        y2={zeroY}
        stroke="currentColor"
        strokeOpacity="0.2"
      />
      {series.map((s, si) =>
        s.values.map((value, i) => {
          const h = (Math.abs(value) / maxAbs) * scaleH
          const x = padL + i * groupW + (groupW - series.length * barW) / 2 + si * barW
          const y = value >= 0 ? zeroY - h : zeroY
          return (
            <rect
              key={`${s.label}-${i}`}
              x={x}
              y={y}
              width={barW}
              height={Math.max(h, value !== 0 ? 2 : 0)}
              fill={s.color}
              rx="2"
            >
              <title>
                {labels[i]} · {s.label}: {value}
              </title>
            </rect>
          )
        }),
      )}
      {labels.map((label, i) =>
        i % labelStep === 0 ? (
          <text
            key={`${label}-${i}`}
            x={padL + i * groupW + groupW / 2}
            y={height - 8}
            textAnchor="middle"
            fontSize="10"
            fill="currentColor"
            opacity="0.7"
          >
            {label}
          </text>
        ) : null,
      )}
    </svg>
  )
}
