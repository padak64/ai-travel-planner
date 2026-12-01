"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import DayItineraryMap from "@/components/DayItineraryMap";
import {
  getTripDays,
  getItineraryItems,
  addItineraryItem,
  removeItineraryItem,
  reorderItineraryItems,
  moveItineraryItem,
  type TripDay,
  type TripPlace,
  type ItineraryItem,
  syncItineraryRoutes,
  type ItineraryRoute,
  updateRouteTransport,
  getTimelinePreview,
  type TimelinePreview,
  updateItineraryItemTime,
  TimelineConflictError,
  type TimelineSuggestion,
  type ItineraryItemTimeUpdate,
} from "@/lib/api";

type PlaceFilter = "all" | "selected-day" | "whole-trip";

const transportOptions = [
  { value: "walking", label: "도보" },
  { value: "transit", label: "대중교통" },
  { value: "driving", label: "자동차" },
  { value: "cycling", label: "자전거" },
];

export default function TripItinerary({
  tripId,
  places,
  mapContainer,
}: {
  tripId: string;
  places: TripPlace[];
  mapContainer: HTMLDivElement | null;
}) {
  const [days, setDays] = useState<TripDay[] | null>(null);
  const [selectedDayId, setSelectedDayId] = useState("");
  const [error, setError] = useState("");
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter>("all");

  useEffect(() => {
    const controller = new AbortController();

    getTripDays(tripId, controller.signal)
      .then(setDays)
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("여행 날짜를 불러오지 못했어요.");
        }
      });

    return () => controller.abort();
  }, [tripId]);

  const activeDay = days?.find((day) => day.id === selectedDayId) ?? days?.[0];

  return (
    <section aria-labelledby="itinerary-title" className="mt-8">
      <h2 id="itinerary-title" className="text-xl font-semibold">
        날짜별 일정
      </h2>

      {error && (
        <p role="alert" className="mt-3">
          {error}
        </p>
      )}
      {days === null && !error && (
        <p role="status" className="mt-3">
          여행 날짜를 불러오는 중…
        </p>
      )}
      {days?.length === 0 && <p className="mt-3">등록된 여행 날짜가 없어요.</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {days?.map((day) => (
          <button
            key={day.id}
            type="button"
            aria-pressed={day.id === activeDay?.id}
            onClick={() => setSelectedDayId(day.id)}
            className="rounded-lg border px-3 py-2 text-sm aria-pressed:bg-teal-800 aria-pressed:text-white"
          >
            {day.day_number}일차 · {day.date}
          </button>
        ))}
      </div>

      {activeDay && (
        <DayItinerary
          key={activeDay.id}
          tripId={tripId}
          dayId={activeDay.id}
          places={places}
          mapContainer={mapContainer}
          days={days ?? []}
          placeFilter={placeFilter}
          onPlaceFilterChange={setPlaceFilter}
        />
      )}
    </section>
  );
}

function DayItinerary({
  tripId,
  dayId,
  places,
  mapContainer,
  days,
  placeFilter,
  onPlaceFilterChange,
}: {
  tripId: string;
  dayId: string;
  places: TripPlace[];
  mapContainer: HTMLDivElement | null;
  days: TripDay[];
  placeFilter: PlaceFilter;
  onPlaceFilterChange: (filter: PlaceFilter) => void;
}) {
  const [items, setItems] = useState<ItineraryItem[] | null>(null);
  const [error, setError] = useState("");
  const [addError, setAddError] = useState("");
  const [addingPlaceId, setAddingPlaceId] = useState<string | null>(null);

  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");

  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState("");

  const [movingItemId, setMovingItemId] = useState<string | null>(null);
  const [moveError, setMoveError] = useState("");

  const [savingTimeItemId, setSavingTimeItemId] = useState<string | null>(null);
  const [timeError, setTimeError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    getItineraryItems(tripId, dayId, controller.signal)
      .then(setItems)
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("방문 일정을 불러오지 못했어요.");
        }
      });

    return () => controller.abort();
  }, [tripId, dayId]);

  async function handleAddPlace(tripPlaceId: string) {
    if (items === null || isEditing) return;

    const nextOrder = Math.max(0, ...items.map((item) => item.order)) + 1;
    setAddingPlaceId(tripPlaceId);
    setAddError("");

    try {
      const newItem = await addItineraryItem(
        tripId,
        dayId,
        tripPlaceId,
        nextOrder,
      );
      setItems((current) => [...(current ?? []), newItem]);
    } catch (error) {
      setAddError(
        error instanceof Error ? error.message : "일정에 추가하지 못했어요.",
      );
    } finally {
      setAddingPlaceId(null);
    }
  }

  async function handleRemoveItem(itemId: string) {
    if (isEditing) return;

    setRemovingItemId(itemId);
    setRemoveError("");

    try {
      await removeItineraryItem(tripId, dayId, itemId);
      setItems(
        (current) => current?.filter((item) => item.id !== itemId) ?? null,
      );
    } catch (error) {
      setRemoveError(
        error instanceof Error ? error.message : "방문 일정을 빼지 못했어요.",
      );
    } finally {
      setRemovingItemId(null);
    }
  }

  const [otherDaysResult, setOtherDaysResult] = useState<{
    forItems: ItineraryItem[];
    placeIds: Set<string> | null;
  } | null>(null);

  useEffect(() => {
    if (placeFilter !== "whole-trip" || items === null) return;

    const controller = new AbortController();

    Promise.all(
      days
        .filter((day) => day.id !== dayId)
        .map((day) => getItineraryItems(tripId, day.id, controller.signal)),
    )
      .then((lists) => {
        if (controller.signal.aborted) return;
        setOtherDaysResult({
          forItems: items,
          placeIds: new Set(lists.flat().map((item) => item.trip_place)),
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setOtherDaysResult({ forItems: items, placeIds: null });
      });

    return () => controller.abort();
  }, [placeFilter, items, days, dayId, tripId]);

  const selectedDayPlaceIds = new Set(
    (items ?? []).map((item) => item.trip_place),
  );
  const wholeTripResult =
    otherDaysResult?.forItems === items ? otherDaysResult : null;

  const visiblePlaces = places.filter((place) => {
    if (placeFilter === "all") return true;
    if (selectedDayPlaceIds.has(place.id)) return false;
    if (placeFilter === "selected-day") return true;

    return wholeTripResult?.placeIds?.has(place.id) === false;
  });

  const [routeResult, setRouteResult] = useState<{
    forItems: ItineraryItem[];
    routes: ItineraryRoute[];
    error: boolean;
  } | null>(null);
  const [cardPreview, setCardPreview] = useState<{
    result: TimelinePreview;
    forItems: typeof items;
    forRoutes: typeof routeResult;
  } | null>(null);
  const [savingRouteId, setSavingRouteId] = useState<string | null>(null);
  const [transportErrorRouteId, setTransportErrorRouteId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (!items || items.length < 2) return;

    const controller = new AbortController();

    syncItineraryRoutes(tripId, dayId, controller.signal)
      .then((routes) => {
        if (!controller.signal.aborted) {
          setRouteResult({ forItems: items, routes, error: false });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRouteResult({ forItems: items, routes: [], error: true });
        }
      });

    return () => controller.abort();
  }, [tripId, dayId, items]);

  useEffect(() => {
    function closeEditMenusOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;

      document
        .querySelectorAll<HTMLDetailsElement>(
          "details[data-itinerary-edit-menu][open]",
        )
        .forEach((menu) => {
          if (!menu.contains(target)) menu.open = false;
        });
    }

    document.addEventListener("pointerdown", closeEditMenusOnOutsideClick);
    return () => {
      document.removeEventListener("pointerdown", closeEditMenusOnOutsideClick);
    };
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (items === null) return <p role="status">일정을 불러오는 중…</p>;

  const isEditing =
    addingPlaceId !== null ||
    removingItemId !== null ||
    reordering ||
    movingItemId !== null ||
    savingRouteId !== null ||
    savingTimeItemId !== null;

  async function handleSaveVisitTime(
    itemId: string,
    update: ItineraryItemTimeUpdate,
    menu: HTMLDetailsElement | null,
  ) {
    if (isEditing) return;

    setSavingTimeItemId(itemId);
    setTimeError("");

    try {
      const updated = await updateItineraryItemTime(
        tripId,
        dayId,
        itemId,
        update,
      );

      setItems(
        (current) =>
          current?.map((item) => (item.id === updated.id ? updated : item)) ??
          null,
      );

      if (menu) {
        const stayTimeMenu = menu.querySelector<HTMLDetailsElement>(
          "details[data-stay-time]",
        );

        if (stayTimeMenu) stayTimeMenu.open = false;
        menu.open = false;
      }
    } catch (error) {
      setTimeError(
        error instanceof Error
          ? error.message
          : "예약 시간을 저장하지 못했어요.",
      );
    } finally {
      setSavingTimeItemId(null);
    }
  }

  async function handleChangeTransport(
    route: ItineraryRoute,
    transportMode: string,
  ) {
    const option = transportOptions.find(
      ({ value }) => value === transportMode,
    );
    if (isEditing || !option || route.transport_mode === transportMode) return;

    setSavingRouteId(route.id);
    setTransportErrorRouteId(null);

    try {
      const updated = await updateRouteTransport(
        tripId,
        dayId,
        route.id,
        transportMode,
      );

      setRouteResult((current) => {
        if (!current || current.forItems !== items) return current;

        return {
          ...current,
          routes: current.routes.map((segment) =>
            segment.id === route.id
              ? { ...segment, ...updated, transport_mode_label: option.label }
              : segment,
          ),
        };
      });
    } catch {
      setTransportErrorRouteId(route.id);
    } finally {
      setSavingRouteId(null);
    }
  }

  async function handleMoveItem(index: number, direction: -1 | 1) {
    if (items === null || isEditing) return;

    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;

    const itemIds = items.map((item) => item.id);
    [itemIds[index], itemIds[nextIndex]] = [itemIds[nextIndex], itemIds[index]];

    setReordering(true);
    setReorderError("");

    try {
      const updatedItems = await reorderItineraryItems(tripId, dayId, itemIds);
      setItems(updatedItems);
    } catch (error) {
      setReorderError(
        error instanceof Error ? error.message : "방문 순서를 바꾸지 못했어요.",
      );
    } finally {
      setReordering(false);
    }
  }

  const targetDays = days.filter((day) => day.id !== dayId);

  async function handleChangeVisitDay(itemId: string, targetDayId: string) {
    if (isEditing || !targetDayId) return;

    setMovingItemId(itemId);
    setMoveError("");

    try {
      const warning = await moveItineraryItem(
        tripId,
        dayId,
        itemId,
        targetDayId,
      );
      if (warning !== null) {
        if (!window.confirm(warning)) return;

        const retryWarning = await moveItineraryItem(
          tripId,
          dayId,
          itemId,
          targetDayId,
          true,
        );

        if (retryWarning !== null) throw new Error(retryWarning);
      }
      setItems(
        (current) => current?.filter((item) => item.id !== itemId) ?? null,
      );
    } catch (error) {
      setMoveError(
        error instanceof Error ? error.message : "방문 날짜를 옮기지 못했어요.",
      );
    } finally {
      setMovingItemId(null);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      {items.length > 0 && (
        <DayTimelinePreview
          key={JSON.stringify([
            items.map((item) => [item.id, item.time_mode, item.start_time, item.duration_minutes]),
            routeResult?.forItems === items
              ? routeResult.routes.map((route) => [
                  route.id,
                  route.transport_mode,
                ])
              : [],
          ])}
          onPreviewChange={(result) =>
            setCardPreview(
              result
                ? { result, forItems: items, forRoutes: routeResult }
                : null,
            )
          }
          onApplySuggestion={async (itemIds) => {
            const reorderedItems = await reorderItineraryItems(
              tripId,
              dayId,
              itemIds,
            );
            setItems(reorderedItems);
          }}
          tripId={tripId}
          dayId={dayId}
          isEditing={isEditing}
        />
      )}
      {timeError && (
        <p role="alert" className="text-sm text-red-700">
          {timeError}
        </p>
      )}
      {routeResult?.forItems === items && routeResult?.error && (
        <p role="status" className="mt-3 text-sm text-slate-600">
          이동 구간을 불러오지 못했어요.
        </p>
      )}
      {items.length === 0 ? (
        <p>아직 방문 일정이 없어요.</p>
      ) : (
        <ol className="mt-4 list-none space-y-2 p-0">
          {items.map((item, index) => {
            const estimatedVisit =
              cardPreview &&
              cardPreview.forItems === items &&
              cardPreview.forRoutes === routeResult
                ? cardPreview.result.visits.find(
                    (visit) => visit.item_id === item.id,
                  )
                : undefined;
            const nextItem = items[index + 1];
            const route =
              nextItem && routeResult?.forItems === items
                ? routeResult.routes.find(
                    (segment) =>
                      segment.from_item === item.id &&
                      segment.to_item === nextItem.id,
                  )
                : undefined;

            return (
              <li
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white px-3 py-3"
              >
                <details
                  data-itinerary-edit-menu
                  className="group relative"
                  onToggle={(event) => {
                    const editMenu = event.currentTarget;
                    if (event.target !== editMenu || editMenu.open) return;

                    editMenu
                      .querySelectorAll<HTMLDetailsElement>(
                        "details[data-move-day], details[data-visit-time]",
                      )
                      .forEach((submenu) => {
                        submenu.open = false;
                      });
                  }}
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-16 shrink-0 text-sm tabular-nums">
                      {item.time_mode === "fixed" && item.start_time ? (
                        <>
                          <span className="block font-semibold text-teal-800">
                            {item.start_time.slice(0, 5)}
                          </span>
                          <span className="block text-xs text-slate-600">
                            예약 고정
                          </span>
                        </>
                      ) : estimatedVisit ? (
                        <>
                          <span className="block font-semibold text-slate-800">
                            {formatTimelineMinute(estimatedVisit.start_minute)}
                          </span>
                          <span className="block text-xs text-slate-600">
                            예상
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-500">시간 미정</span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 font-semibold">
                      {item.place_name}
                    </span>
                    <span className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-sm">
                      편집{" "}
                      <span
                        aria-hidden="true"
                        className="inline-block group-open:rotate-180"
                      >
                        ▾
                      </span>
                    </span>
                  </summary>

                  <div className="absolute right-0 top-full z-20 mt-2 w-48 max-w-full rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                    <div className="grid gap-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          const menu =
                            event.currentTarget.closest<HTMLDetailsElement>(
                              "details[data-itinerary-edit-menu]",
                            );
                          if (menu) menu.open = false;

                          void handleMoveItem(index, -1);
                        }}
                        disabled={isEditing || index === 0}
                        className="w-full px-3 py-2 text-left text-sm"
                      >
                        위로
                      </button>
                      <button
                        type="button"
                        onClick={(event) => {
                          const menu =
                            event.currentTarget.closest<HTMLDetailsElement>(
                              "details[data-itinerary-edit-menu]",
                            );
                          if (menu) menu.open = false;

                          void handleMoveItem(index, 1);
                        }}
                        disabled={isEditing || index === items.length - 1}
                        className="w-full px-3 py-2 text-left text-sm"
                      >
                        아래로
                      </button>
                      <details
                        data-visit-time
                        className="group/visit-time relative"
                      >
                        <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                          <span>
                            {savingTimeItemId === item.id
                              ? "저장 중…"
                              : "예약 시간 설정"}
                          </span>
                          <span
                            aria-hidden="true"
                            className="inline-block transition-transform group-open/visit-time:rotate-180"
                          >
                            ▾
                          </span>
                        </summary>

                        <form
                          className="mt-1 grid gap-1 border-t border-slate-200 pt-1 pl-2"
                          onSubmit={(event) => {
                            event.preventDefault();

                            const form = event.currentTarget;
                            const startTime = new FormData(form).get(
                              "startTime",
                            );
                            if (typeof startTime !== "string" || !startTime)
                              return;

                            const menu = form.closest<HTMLDetailsElement>(
                              "details[data-itinerary-edit-menu]",
                            );
                            void handleSaveVisitTime(item.id, { start_time: startTime }, menu);
                          }}
                        >
                          <label className="grid gap-1 px-3 py-2 text-sm">
                            예약 시간
                            <input
                              key={item.start_time ?? "auto"}
                              type="time"
                              name="startTime"
                              defaultValue={item.start_time?.slice(0, 5) ?? ""}
                              required
                              disabled={isEditing}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-50"
                            />
                          </label>

                          <button
                            type="submit"
                            disabled={isEditing}
                            className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-teal-50 disabled:opacity-50"
                          >
                            저장
                          </button>

                          {item.time_mode === "fixed" && (
                            <button
                              type="button"
                              disabled={isEditing}
                              onClick={(event) => {
                                const menu =
                                  event.currentTarget.closest<HTMLDetailsElement>(
                                    "details[data-itinerary-edit-menu]",
                                  );
                                void handleSaveVisitTime(item.id, { start_time: null }, menu);
                              }}
                              className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                            >
                              고정 해제
                            </button>
                          )}
                        </form>
                      </details>
                      <details data-stay-time className="group/stay-time relative">
                        <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                          <span>체류시간 설정</span>
                          <span
                            aria-hidden="true"
                            className="inline-block transition-transform group-open/stay-time:rotate-180"
                          >
                            ▾
                          </span>
                        </summary>

                        <form
                          className="mt-1 grid gap-1 border-t border-slate-200 pt-1 pl-2"
                          onSubmit={(event) => {
                            event.preventDefault();

                            const form = event.currentTarget;
                            const minutes = Number(new FormData(form).get("durationMinutes"));
                            if (!Number.isInteger(minutes) || minutes < 1) return;

                            const menu = form.closest<HTMLDetailsElement>(
                              "details[data-itinerary-edit-menu]",
                            );
                            void handleSaveVisitTime(item.id, { duration_minutes: minutes }, menu);
                          }}
                        >
                          <label className="grid gap-1 px-3 py-2 text-sm">
                            체류시간 (분)
                            <input
                              key={item.duration_minutes ?? "estimated"}
                              type="number"
                              name="durationMinutes"
                              min={1}
                              step={1}
                              required
                              defaultValue={item.duration_minutes ?? ""}
                              placeholder="기본 60분"
                              disabled={isEditing}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-50"
                            />
                          </label>

                          <button
                            type="submit"
                            disabled={isEditing}
                            className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-teal-50 disabled:opacity-50"
                          >
                            {savingTimeItemId === item.id ? "저장 중…" : "저장"}
                          </button>

                          {item.duration_minutes != null && (
                            <button
                              type="button"
                              disabled={isEditing}
                              onClick={(event) => {
                                const menu = event.currentTarget.closest<HTMLDetailsElement>(
                                  "details[data-itinerary-edit-menu]",
                                );
                                void handleSaveVisitTime(item.id, { duration_minutes: null }, menu);
                              }}
                              className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-600 hover:bg-teal-50 disabled:opacity-50"
                            >
                              기본값으로
                            </button>
                          )}
                        </form>
                      </details>
                      {targetDays.length > 0 && (
                        <details
                          data-move-day
                          className="group/move-day relative"
                        >
                          <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                            <span>
                              {movingItemId === item.id
                                ? "옮기는 중…"
                                : "날짜 옮기기"}
                            </span>
                            <span
                              aria-hidden="true"
                              className="inline-block transition-transform group-open/move-day:rotate-180"
                            >
                              ▾
                            </span>
                          </summary>

                          <div className="mt-1 max-h-52 overflow-y-auto border-t border-slate-200 pt-1 pl-2">
                            {targetDays.map((day) => (
                              <button
                                key={day.id}
                                type="button"
                                disabled={isEditing}
                                onClick={() =>
                                  void handleChangeVisitDay(item.id, day.id)
                                }
                                className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-teal-50 disabled:opacity-50"
                              >
                                {day.day_number}일차 · {day.date}
                              </button>
                            ))}
                          </div>
                        </details>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        disabled={isEditing}
                        className="w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50"
                      >
                        {removingItemId === item.id
                          ? "빼는 중…"
                          : "일정에서 빼기"}
                      </button>
                    </div>
                  </div>
                </details>
                {route && (
                  <div className="mt-3">
                    <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                      <span>↓ 다음 장소까지</span>
                      <select
                        aria-label={`${item.place_name}에서 다음 장소까지 이동수단`}
                        value={route.transport_mode}
                        disabled={isEditing}
                        onChange={(event) =>
                          void handleChangeTransport(route, event.target.value)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-50"
                      >
                        {transportOptions.map(({ value, label }) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {savingRouteId === route.id && (
                        <span role="status">저장 중…</span>
                      )}
                    </label>

                    {transportErrorRouteId === route.id && (
                      <p role="alert" className="mt-1 text-sm text-red-700">
                        이동수단을 바꾸지 못했어요. 다시 시도해 주세요.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {mapContainer &&
            createPortal(<DayItineraryMap items={items} />, mapContainer)}
        </ol>
      )}

      {addError && <p role="alert">{addError}</p>}
      {removeError && <p role="alert">{removeError}</p>}
      {reorderError && <p role="alert">{reorderError}</p>}
      {moveError && <p role="alert">{moveError}</p>}

      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">담아둔 장소</h3>

        <select
          aria-label="담아둔 장소 필터"
          value={placeFilter}
          onChange={(event) =>
            onPlaceFilterChange(event.target.value as PlaceFilter)
          }
          className="max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">모든 장소</option>
          <option value="selected-day">이날 일정에 없는 장소</option>
          <option value="whole-trip">어느 날에도 배치되지 않은 장소</option>
        </select>
      </div>

      {placeFilter === "whole-trip" && !wholeTripResult && (
        <p role="status" className="text-sm text-slate-600">
          전체 일정을 불러오는 중…
        </p>
      )}
      {placeFilter === "whole-trip" && wholeTripResult?.placeIds === null && (
        <p role="alert" className="text-sm text-red-700">
          전체 일정을 불러오지 못했어요. 다른 필터를 선택한 뒤 다시 시도해
          주세요.
        </p>
      )}
      {visiblePlaces.length === 0 &&
        (placeFilter !== "whole-trip" || wholeTripResult?.placeIds) && (
          <p className="text-sm text-slate-600">표시할 장소가 없어요.</p>
        )}

      {visiblePlaces.map((place) => (
        <div
          key={place.id}
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3"
        >
          <span className="min-w-0 flex-1 font-medium">{place.place_name}</span>

          <button
            type="button"
            onClick={() => handleAddPlace(place.id)}
            disabled={isEditing}
            className="shrink-0 rounded-lg border border-teal-700 px-3 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
          >
            {addingPlaceId === place.id
              ? "추가 중…"
              : selectedDayPlaceIds.has(place.id)
                ? "한 번 더 추가"
                : "이날 추가"}
          </button>
        </div>
      ))}
    </div>
  );
}

function formatTimelineMinute(minute: number) {
  const dayOffset = Math.floor(minute / 1440);
  const hour = String(Math.floor((minute % 1440) / 60)).padStart(2, "0");
  const minutes = String(minute % 60).padStart(2, "0");
  const clock = `${hour}:${minutes}`;

  return dayOffset > 0 ? `+${dayOffset}일 ${clock}` : clock;
}

function formatTravelToNext(visit: TimelinePreview["visits"][number]) {
  const minutes = visit.travel_minutes_to_next;
  if (minutes === null) return null;

  switch (visit.travel_to_next_source) {
    case "no_travel":
      return "이동 없음";
    case "tmap":
      return `↓ 다음 장소까지 약 ${minutes}분 · TMAP 경로 기준`;
    case "straight_line":
      return `↓ 다음 장소까지 약 ${minutes}분 · 직선거리 기준`;
    case "fallback":
      return `↓ 다음 장소까지 ${minutes}분 · 임시값`;
    default:
      return `↓ 다음 장소까지 ${minutes}분`;
  }
}

function DayTimelinePreview({
  tripId,
  dayId,
  isEditing,
  onPreviewChange,
  onApplySuggestion,
}: {
  tripId: string;
  dayId: string;
  isEditing: boolean;
  onPreviewChange: (result: TimelinePreview | null) => void;
  onApplySuggestion: (itemIds: string[]) => Promise<void>;
}) {
  const [startTime, setStartTime] = useState("10:00");
  const [preview, setPreview] = useState<TimelinePreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [suggestion, setSuggestion] = useState<TimelineSuggestion | null>(null);
  const [applyingSuggestion, setApplyingSuggestion] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || isEditing || !startTime) return;

    setLoading(true);
    setPreview(null);
    setSuggestion(null);
    onPreviewChange(null);
    setError("");

    try {
      const result = await getTimelinePreview(tripId, dayId, startTime);
      setPreview(result);
      onPreviewChange(result);
    } catch (error) {
      if (error instanceof TimelineConflictError) {
        setSuggestion(error.suggestion);
      }
      setError(
        error instanceof Error ? error.message : "시간표를 계산하지 못했어요.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">하루 시간표 미리보기</h3>

      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm text-slate-700">
          일정 시작
          <input
            type="time"
            required
            value={startTime}
            disabled={loading}
            onChange={(event) => {
              setStartTime(event.target.value);
              setPreview(null);
              setSuggestion(null);
              onPreviewChange(null);
              setError("");
            }}
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>

        <button
          type="submit"
          disabled={loading || isEditing || !startTime}
          className="rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {loading ? "계산 중…" : "미리보기"}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {suggestion && (
        <div className="mt-2 space-y-2 rounded-md border border-amber-200 p-3 text-sm">
          <p>제안 순서</p>
          <p>{suggestion.place_names.join(" → ")}</p>
          <p className="text-xs text-slate-600">예상 이동시간 기준</p>

          <button
            type="button"
            disabled={applyingSuggestion}
            onClick={async () => {
              setApplyingSuggestion(true);

              try {
                await onApplySuggestion(suggestion.item_ids);
                setSuggestion(null);
                setError("");
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "제안 순서를 적용하지 못했어요.",
                );
              } finally {
                setApplyingSuggestion(false);
              }
            }}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-white disabled:opacity-50"
          >
            {applyingSuggestion ? "적용 중…" : "이 순서 적용"}
          </button>
        </div>
      )}

      {preview && (
        <div className="space-y-2 text-sm">
          {preview.end_minute === null ? (
            <p>이날 배치된 방문이 없어요.</p>
          ) : (
            <p className="font-semibold">
              예상 종료 {formatTimelineMinute(preview.end_minute)}
            </p>
          )}

          <ol className="divide-y divide-slate-100">
            {preview.visits.map((visit) => (
              <li key={visit.item_id} className="space-y-1 py-2">
                <p className="font-medium">
                  {formatTimelineMinute(visit.start_minute)}–
                  {formatTimelineMinute(visit.end_minute)}
                  {" · "}
                  {visit.place_name}
                  {visit.is_fixed && " · 예약 고정"}
                </p>

                <p className="text-slate-600">
                  체류 {visit.end_minute - visit.start_minute}분
                  {visit.stay_is_estimated ? " 추정" : ""}
                </p>

                {visit.travel_minutes_to_next !== null && (
                  <p>{formatTravelToNext(visit)}</p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
