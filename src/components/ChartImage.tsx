export function ChartImage({ base64 }: { base64: string }) {
  return (
    <div className="my-3 rounded-lg overflow-hidden border border-zinc-700 shadow-lg shadow-e2b/5">
      <img
        src={`data:image/png;base64,${base64}`}
        alt="Chart"
        className="w-full max-w-2xl"
      />
    </div>
  );
}
