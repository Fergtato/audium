/** The Audium mark: Cortex's modules stacked into level bars, one lifted in the accent. */
export const Mark = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="au-mark">
    <g fill="var(--ink-100)"><rect x="4" y="17" width="6.5" height="10" rx="1" /><rect x="12.75" y="11" width="6.5" height="16" rx="1" /><rect x="21.5" y="20.5" width="6.5" height="6.5" rx="1" /></g>
    <rect x="21.5" y="8" width="6.5" height="10" rx="1" fill="var(--accent)" />
  </svg>
);
