"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import {
  getItineraryItems,
  getTrip,
  getTripDays,
  type ItineraryItem,
  type TripDay,
  getItineraryRoutes,
  type ItineraryRoute,
} from "@/lib/api";

type Overview = {
  trip: Awaited<ReturnType<typeof getTrip>>;
  schedule: {
    day: TripDay;
    items: ItineraryItem[];
    routes: ItineraryRoute[];
  }[];
};

export default function ItineraryOverviewPage() {
  const { tripId } = useParams<{ tripId: string }>();

  return <ItineraryOverview key={tripId} tripId={tripId} />;
}

function ItineraryOverview({ tripId }: { tripId: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadOverview() {
      try {
        const [trip, days] = await Promise.all([
          getTrip(tripId, signal),
          getTripDays(tripId, signal),
        ]);

        const schedule = await Promise.all(
          [...days]
            .sort((a, b) => a.day_number - b.day_number)
            .map(async (day) => {
              const [items, routes] = await Promise.all([
                getItineraryItems(tripId, day.id, signal),
                getItineraryRoutes(tripId, day.id, signal),
              ]);

              return {
                day,
                items: [...items].sort((a, b) => a.order - b.order),
                routes,
              };
            }),
        );

        if (!signal.aborted) setOverview({ trip, schedule });
      } catch {
        if (!signal.aborted) setError("전체 일정을 불러오지 못했어요.");
      }
    }

    void loadOverview();
    return () => controller.abort();
  }, [tripId]);

  return (
    <>
      <SiteHeader tripTitle={overview?.trip.title} />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <Link
          href={`/trips/${tripId}/itinerary`}
          className="text-sm font-semibold text-teal-800 hover:underline"
        >
          ← 일정 편집
        </Link>

        <h1 className="mt-4 text-3xl font-bold">전체 일정</h1>

        {error && (
          <p role="alert" className="mt-4">
            {error}
          </p>
        )}
        {!overview && !error && (
          <p role="status" className="mt-4">
            전체 일정을 불러오는 중…
          </p>
        )}
        {overview?.schedule.length === 0 && (
          <p className="mt-4">등록된 여행 날짜가 없어요.</p>
        )}

        <div className="mt-6 space-y-4">
          {overview?.schedule.map(({ day, items, routes }) => (
            <section
              key={day.id}
              className="rounded-2xl border border-slate-200 p-5"
            >
              <h2 className="text-lg font-semibold">
                {day.day_number}일차 · {day.date}
              </h2>

              {items.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">
                  예정된 방문 장소가 없어요.
                </p>
              ) : (
                <ol className="mt-3 list-decimal space-y-2 pl-5">
                  {items.map((item, index) => {
                    const nextItem = items[index + 1];
                    const route = nextItem
                      ? routes.find(
                          (segment) =>
                            segment.from_item === item.id && segment.to_item === nextItem.id,
                        )
                      : undefined;

                    return (
                      <li key={item.id}>
                        <span>{item.place_name}</span>
                        {nextItem && (
                          <p className="mb-2 mt-1 text-sm text-slate-600">
                            ↓ {route?.transport_mode_label ?? "이동수단 미정"}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
