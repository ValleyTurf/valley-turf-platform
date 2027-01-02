// Shown in either half of Messages while it loads.
export default function PaneSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse space-y-4 p-4">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-1/3 rounded-lg bg-[#e7e2d5]" />
          <div className="h-3 w-4/5 rounded-lg bg-[#efebdf]" />
        </div>
      ))}
    </div>
  );
}
