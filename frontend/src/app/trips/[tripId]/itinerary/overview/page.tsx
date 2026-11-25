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

function formatShortDate(date: string) {
  const [, month, day] = date.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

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

  const rowCount = Math.max(
    0,
    ...(overview?.schedule.map(({ items }) => items.length) ?? []),
  );

  return (
    <>
      <SiteHeader tripTitle={overview?.trip.title} />

      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href={`/trips/${tripId}/itinerary`}
          className="text-sm font-semibold text-teal-800 hover:underline"
        >
          ← 일정 편집
        </Link>

        <h1 className="mt-4 text-3xl font-bold">전체 일정</h1>

        {overview && (
          <p className="mt-2 text-sm text-slate-600">
            {overview.trip.title} · {formatShortDate(overview.trip.start_date)}
            {overview.trip.start_date !== overview.trip.end_date &&
              ` ~ ${formatShortDate(overview.trip.end_date)}`}
          </p>
        )}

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

        {overview && overview.schedule.length > 0 && (
          <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {overview.trip.title} 날짜별 방문 일정
              </caption>

              <thead className="border-b border-slate-200 bg-teal-50 text-slate-900">
                <tr>
                  <th scope="col" className="w-20 whitespace-nowrap px-4 py-3 font-semibold">
                    순서
                  </th>
                  {overview.schedule.map(({ day }) => (
                    <th
                      key={day.id}
                      scope="col"
                      className="min-w-44 whitespace-nowrap px-4 py-3 font-semibold"
                    >
                      {day.day_number}일차 · {formatShortDate(day.date)}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 bg-white">
                {rowCount === 0 ? (
                  <tr>
                    <td
                      colSpan={overview.schedule.length + 1}
                      className="px-4 py-6 text-slate-600"
                    >
                      예정된 방문 장소가 없어요.
                    </td>
                  </tr>
                ) : (
                  Array.from({ length: rowCount }, (_, index) => (
                    <tr key={index}>
                      <th scope="row" className="px-4 py-4 align-top font-medium text-slate-600">
                        {index + 1}
                      </th>

                      {overview.schedule.map(({ day, items, routes }) => {
                        const item = items[index];
                        const nextItem = items[index + 1];
                        const route = item && nextItem
                          ? routes.find(
                              (segment) =>
                                segment.from_item === item.id &&
                                segment.to_item === nextItem.id,
                            )
                          : undefined;

                        return (
                          <td key={day.id} className="px-4 py-4 align-top">
                            {item && (
                              <>
                                <p className="font-medium text-slate-900">{item.place_name}</p>
                                {nextItem && (
                                  <p className="mt-1 text-xs text-slate-600">
                                    <span aria-hidden="true">↓ </span>
                                    <span className="sr-only">다음 장소까지 </span>
                                    {route?.transport_mode_label ?? "이동수단 미정"}
                                  </p>
                                )}
                              </>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
