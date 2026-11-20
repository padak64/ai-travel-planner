"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getMyTrips, type TripSummary, deleteTrip } from "@/lib/api";

export default function MyTrips() {
  const [trips, setTrips] = useState<TripSummary[] | null>();
  const [error, setError] = useState(false);

  const [deletingTripId, setDeletingTripId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");

  async function handleDeleteTrip(trip: TripSummary) {
    if (
      deletingTripId !== null ||
      !window.confirm(`‘${trip.title}’ 여행과 일정을 삭제할까요?`)
    ) {
      return;
    }

    setDeletingTripId(trip.id);
    setDeleteError("");

    try {
      await deleteTrip(trip.id);
      setTrips((current) => current?.filter((item) => item.id !== trip.id));
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "여행을 삭제하지 못했어요.",
      );
    } finally {
      setDeletingTripId(null);
    }
  }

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

      {deleteError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {deleteError}
        </p>
      )}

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
            <li
              key={trip.id}
              className="flex items-center gap-3 rounded-xl border border-slate-200"
            >
              <Link
                href={`/trips/${trip.id}/places`}
                className="min-w-0 flex-1 rounded-l-xl px-4 py-3 hover:bg-slate-50"
              >
                <span className="block font-semibold">{trip.title}</span>
                <span className="mt-1 block text-sm text-slate-600">
                  {trip.start_date} ~ {trip.end_date}
                </span>
              </Link>

              <button
                type="button"
                onClick={() => void handleDeleteTrip(trip)}
                disabled={deletingTripId !== null}
                aria-label={`${trip.title} 삭제`}
                className="mr-3 shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {deletingTripId === trip.id ? "삭제 중…" : "삭제"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}