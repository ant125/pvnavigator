export function Arrow({ dir = "out" }: { dir?: "out" | "down" | "right" }) {
  const d = { out: "M4 14 14 4M6 4h8v8", down: "M9 3v12m-5-5 5 5 5-5", right: "M3 9h12m-5-5 5 5-5 5" }[dir];
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" className="shrink-0">
      <path d={d} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
