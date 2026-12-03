import "./page-loader.css";

export default function PageLoader({
  label = "Loading…",
  fullScreen = false,
}: {
  label?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      role="status"
      className={`grid place-content-center justify-items-center gap-4 ${fullScreen ? "min-h-[100svh]" : "min-h-[clamp(12rem,45svh,28rem)]"}`}
    >
      <div aria-hidden="true" className="kickoff-loader">
        <div className="kickoff-wordmark">JWRLCS</div>
        <svg viewBox="0 0 240 96" fill="none" focusable="false">
          <path d="M34 15H206L219 28V68L206 81H34L21 68V28Z" fill="#0a1827" stroke="#456077" />
          <g stroke="#30495e">
            <path d="M120 15V81M21 31H42L49 38V58L42 65H21M219 31H198L191 38V58L198 65H219" />
            <circle cx="120" cy="48" r="16" />
            <circle cx="120" cy="48" r="2" fill="#7394a7" stroke="none" />
          </g>
          <path d="M21 36H14V60H21M219 36H226V60H219" stroke="#76e8f5" />
          <path d="M34 12H62M178 84H206" stroke="#6ad2df" strokeWidth="2" />
          <g className="kickoff-goal" stroke="#9ff5ff" strokeLinecap="round">
            <path d="m228 34 4-3m-2 17h6m-8 14 4 3" />
          </g>
          <g className="kickoff-shot">
            <path d="M-37 0 -5 -3V3Z" fill="#2ad8ed" opacity=".58" />
            <path d="M-25 1 -6 -1" stroke="#bdffff" strokeLinecap="round" />
            <circle r="6.8" fill="#c0f9ff" stroke="#66e1f4" strokeWidth="1.5" />
            <g className="kickoff-panels" stroke="#21425a" strokeWidth=".85">
              <path d="m0-2.8 2.7 1.9-1 3.1h-3.4l-1-3.1Z" fill="#1d4058" />
              <path d="M0-2.8v-3.7m2.7 5.6L6.2-2m-4.5 4.2 2 3.1m-5.4-3.1-2 3.1m1-6.2L-6.2-2" />
            </g>
          </g>
        </svg>
      </div>
      <span className="text-sm font-medium text-secondary">{label}</span>
    </div>
  );
}
