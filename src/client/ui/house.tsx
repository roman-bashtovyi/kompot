// The little house in the header: "our place", at dusk with both windows lit.
// Flat shapes, one light source from the left. Colors come from CSS variables
// and are a touch deeper in the dark theme.

export function House({ size = 116 }: { size?: number }) {
  return (
    <svg class="house" width={size} height={size * 0.82} viewBox="0 0 140 115" aria-hidden="true">
      {/* smoke */}
      <path class="house-smoke" d="M100 22c-6-4 4-9-2-14M106 20c-5-5 5-8 0-13" fill="none" stroke-width="2.5" stroke-linecap="round" />
      {/* chimney */}
      <rect class="house-roof" x="94" y="26" width="12" height="24" />
      {/* roof: lit plane and shadow plane */}
      <path class="house-roof" d="M10 60 70 16l60 44z" />
      <path class="house-roof-shade" d="M70 16l60 44H70z" />
      {/* walls */}
      <rect class="house-wall" x="24" y="56" width="92" height="50" />
      <rect class="house-wall-shade" x="70" y="56" width="46" height="50" />
      {/* windows: one each */}
      <g class="house-window">
        <rect x="34" y="68" width="20" height="18" rx="2" />
        <rect x="86" y="68" width="20" height="18" rx="2" />
      </g>
      {/* curtains */}
      <g class="house-curtain">
        <path d="M34 70a2 2 0 0 1 2-2h5c-1 6-3 11-7 15z" />
        <path d="M54 70a2 2 0 0 0-2-2h-5c1 6 3 11 7 15z" />
        <path d="M86 70a2 2 0 0 1 2-2h5c-1 6-3 11-7 15z" />
        <path d="M106 70a2 2 0 0 0-2-2h-5c1 6 3 11 7 15z" />
      </g>
      <g class="house-frame" stroke-width="2">
        <path d="M44 68v18M34 77h20M96 68v18M86 77h20" />
      </g>
      {/* door */}
      <rect class="house-door" x="61" y="78" width="18" height="28" rx="2" />
      <circle class="house-knob" cx="74.5" cy="93" r="1.6" />
      {/* bush and ground */}
      <circle class="house-bush" cx="20" cy="100" r="9" />
      <circle class="house-bush" cx="31" cy="103" r="6" />
      <rect class="house-ground" x="0" y="106" width="140" height="3" rx="1.5" />
    </svg>
  );
}
