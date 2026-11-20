"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getMyTrips, type TripSummary } from "@/lib/api";

export default function MyTrips() {
  const [trips, setTrips] = useState<TripSummary[] | null>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    getMyTrips(controller.signal)
      .then(setTrips)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });

    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="my-trips-title" className="mt-10">
      <h2 id="my-trips-title" className="text-xl font-semibold">
        내 여행
      </h2>

      {error ? (
        <p role="alert" className="mt-3">내 여행을 불러오지 못했어요.</p>
      ) : trips === undefined ? (
        <p role="status" className="mt-3">여행을 불러오는 중…</p>
      ) : trips === null ? (
        <Link href="/login" className="mt-3 inline-block underline">
          로그인하고 내 여행 보기
        </Link>
      ) : trips.length === 0 ? (
        <p className="mt-3">아직 만든 여행이 없어요.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {trips.map((trip) => (
            <li key={trip.id}>
              <Link
                href={`/trips/${trip.id}/places`}
                className="block rounded-xl border border-slate-200 px-4 py-3 hover:bg-slate-50 hover:text-slate-900"
              >
                <span className="block font-semibold">{trip.title}</span>
                <span className="mt-1 block text-sm">
                  {trip.start_date} ~ {trip.end_date}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}