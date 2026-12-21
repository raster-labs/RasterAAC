export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 192 192" aria-hidden="true" focusable="false">
      <path d="M24 40c0-8.8 7.2-16 16-16h82c8.8 0 16 7.2 16 16v74c0 8.8-7.2 16-16 16H74l-30 28v-28H40c-8.8 0-16-7.2-16-16V40z" fill="currentColor" />
      <rect x="44" y="44" width="30" height="27" rx="7" fill="var(--brand-mark-cutout, #174b43)" />
      <rect x="84" y="44" width="30" height="27" rx="7" fill="var(--brand-mark-cutout, #174b43)" fillOpacity="0.82" />
      <rect x="44" y="80" width="30" height="27" rx="7" fill="var(--brand-mark-cutout, #174b43)" fillOpacity="0.82" />
      <rect x="84" y="80" width="30" height="27" rx="7" fill="var(--brand-mark-cutout, #174b43)" />
      <path d="M150 56c8 7.5 12.5 17.8 12.5 29S158 106.5 150 114" fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" />
      <path d="M167 39c12.5 11.8 19.5 28 19.5 46s-7 34.2-19.5 46" fill="none" stroke="currentColor" strokeOpacity="0.58" strokeWidth="10" strokeLinecap="round" />
    </svg>
  );
}
