export default function MemuatKatalog() {
  return (
    <main aria-busy="true" className="mx-auto max-w-6xl p-4 space-y-6">
      <span className="sr-only">Memuat katalog…</span>
      <div className="border-b pb-4 space-y-2 animate-pulse">
        <div className="h-9 w-72 rounded bg-gray-200" />
        <div className="h-4 w-96 max-w-full rounded bg-gray-200" />
        <div className="h-3 w-44 rounded bg-gray-200" />
        <div className="h-9 w-full max-w-md rounded bg-gray-200" />
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 animate-pulse">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="h-48 rounded-lg border bg-gray-100 p-6" />
        ))}
      </ul>
    </main>
  );
}
