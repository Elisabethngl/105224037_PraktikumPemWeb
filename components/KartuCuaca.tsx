import { ambilCuaca } from "@/lib/eksternal/cuaca";

export default async function KartuCuaca() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
      >
        Data suhu kampus belum tersedia. Katalog tetap dapat digunakan.
      </p>
    );
  }

  const jamWib = cuaca.waktu.includes("T")
    ? cuaca.waktu.split("T")[1].slice(0, 5)
    : cuaca.waktu;

  return (
    <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2 text-sm text-emerald-950">
      Suhu di sekitar kampus: <strong>{cuaca.suhuC} °C</strong> (data pukul{" "}
      {jamWib} WIB, sumber Open-Meteo)
    </p>
  );
}
