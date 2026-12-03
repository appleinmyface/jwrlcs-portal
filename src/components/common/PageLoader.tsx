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
      className={`grid place-content-center justify-items-center gap-3 ${fullScreen ? "min-h-[100svh]" : "min-h-[clamp(12rem,45svh,28rem)]"}`}
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 rounded-full border-2 border-slate-600/60 border-t-cyan-300 motion-safe:animate-spin"
      />
      <span className="text-sm font-medium text-secondary">{label}</span>
    </div>
  );
}
