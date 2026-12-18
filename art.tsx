import { useId } from 'react'
const palettes = [
  ['#341471', '#ce84ff', '#ffd6bc'],
  ['#852e3e', '#fa8454', '#ffe7bc'],
  ['#163143', '#50a3a4', '#c6edda'],
  ['#221542', '#715cc9', '#fcb6e0'],
  ['#844220', '#d99956', '#ffe192'],
  ['#163774', '#418ae3', '#fee1b9'],
  ['#5d1640', '#dd5784', '#ffbea2'],
  ['#22252d', '#9d9298', '#f6d8c6'],
]
export function Art({ id, hero = false }: { id: number; hero?: boolean }) {
  const key = useId()
  const [a, b, c] = palettes[(id - 1) % 8]
  const link = (s: string) => 'url(#' + key + s + ')'
  let seed = id * 128
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const x = hero ? 657 : 170 + rand() * 100
  return (
    <svg
      aria-hidden="true"
      viewBox={hero ? '0 0 900 300' : '0 0 300 300'}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={key + 'sky'} x2="0" y2="1">
          <stop stopColor={a} />
          <stop offset=".61" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={key + 'sun'} x2="0" y2="1">
          <stop stopColor={c} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <filter id={key + 'grain'}>
          <feTurbulence baseFrequency=".62" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>
      <path fill={link('sky')} d="M0 0H900V300H0Z" />
      {Array.from({ length: 190 }, (_, i) => (
        <circle key={i} cx={rand() * 900} cy={rand() * 165} r={rand() * 0.98} fill="#fff9" />
      ))}
      <circle cx={x} cy={122} r={hero ? 86 : 45 + rand() * 42} fill={link('sun')} />
      {Array.from({ length: 5 }, (_, i) => (
        <circle key={i} cx={x} cy="122" r={100 + i * 13} stroke="#fff4" strokeWidth=".6" fill="none" />
      ))}
      {Array.from({ length: 6 }, (_, j) => {
        let noise = 0
        const pts = Array.from({ length: 451 }, (_, i) => {
          noise = noise * 0.86 + (rand() - 0.5) * 9
          const y =
            157 + j * 25 + Math.sin(i / 32 + j * 2 + id) * 22 + Math.sin(i / 12 + j + id) * 8 + noise
          return i * 2 + ',' + y.toFixed(1)
        })
        return (
          <polygon
            key={j}
            points={pts.join(' ') + ' 900,330 0,330'}
            fill={j > 3 ? '#0c091a' : a}
            opacity={0.37 + j * 0.12}
          />
        )
      })}
      {id % 3 === 2 && (
        <g fill="#16101c">
          {Array.from({ length: 25 }, (_, i) => {
            const y = 164 + rand() * 92
            return <rect key={i} x={i * 13} y={y} width="14" height="150" />
          })}
        </g>
      )}
      {id % 3 === 0 && (
        <g fill="none" stroke={c} opacity=".7">
          {Array.from({ length: 18 }, (_, i) => (
            <path key={i} d={'M-20 ' + (130 + i * 6) + 'q110 -130 170 0t170 0'} />
          ))}
        </g>
      )}
      <path
        d="M0 0H900V300H0Z"
        filter={link('grain')}
        opacity=".19"
        style={{ mixBlendMode: 'soft-light' }}
      />
    </svg>
  )
}
