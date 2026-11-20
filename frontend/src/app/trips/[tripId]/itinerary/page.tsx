"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import TripItinerary from "@/components/TripItinerary";
import { getTrip, getTripPlaces, type TripPlace } from "@/lib/api";

type TripDetail = Awaited<ReturnType<typeof getTrip>>;

export default function TripItineraryPage() {
  const { tripId } = useParams<{ tripId: string }>();

  return <TripItineraryContent key={tripId} tripId={tripId} />;
}

function TripItineraryContent({ tripId }: { tripId: string }) {
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [places, setPlaces] = useState<TripPlace[] | null>(null);
  const [mapContainer, setMapContainer] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getTrip(tripId, controller.signal),
      getTripPlaces(tripId, controller.signal),
    ])
      .then(([trip, places]) => {
        if (controller.signal.aborted) return;
        setTrip(trip);
        setPlaces(places);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("여행 정보를 불러오지 못했어요.");
        }
      });

    return () => controller.abort();
  }, [tripId]);

  return (
    <div className="flex min-h-dvh flex-col bg-white lg:h-dvh lg:overflow-hidden">
      <SiteHeader tripTitle={trip?.title} />
      <main className="mx-auto grid w-full flex-1 gap-6 px-5 py-5 lg:min-h-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[minmax(0,1fr)] lg:px-8">
        <section className="flex min-w-0 flex-col lg:min-h-0">
          <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-3">
            <Link
              href={`/trips/${tripId}/places`}
              className="text-sm font-semibold text-teal-800 hover:underline"
            >
              ← 장소 선택
            </Link>

            <h1 className="mt-4 text-3xl font-bold">일정 초안</h1>
            {trip && (
              <p className="mt-2 text-sm text-slate-600">
                {trip.title} · {trip.start_date} ~ {trip.end_date}
              </p>
            )}

            {error ? (
              <p role="alert" className="mt-4">{error}</p>
            ) : trip && places ? (
              <TripItinerary
                tripId={tripId}
                places={places}
                mapContainer={mapContainer}
              />
            ) : (
              <p role="status" className="mt-4">여행 정보를 불러오는 중…</p>
            )}
            </div>
          {trip && places && (
            <footer className="grid shrink-0 grid-cols-2 gap-3 border-t border-slate-200 bg-white pt-4">
              <Link
                href={`/trips/${tripId}/places`}
                className="rounded-xl border border-teal-800 px-3 py-3 text-center text-sm font-semibold text-teal-800 hover:bg-teal-50"
              >
                + 장소 추가
              </Link>

              <Link
                href={`/trips/${tripId}/itinerary/overview`}
                className="rounded-xl bg-teal-800 px-3 py-3 text-center text-sm font-semibold text-white hover:bg-teal-900"
              >
                일정 확인하기
              </Link>
            </footer>
          )}
        </section>
        <aside className="h-80 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 lg:h-full lg:min-h-0">
          <div ref={setMapContainer} className="h-full" />
        </aside>
      </main>
    </div>
  );
}