"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";

import {
  getTrip,
  getTripPlaces,
  type TripPlace,
  searchPlaces,
  type PlaceSearchResult,
  saveTripPlace,
  removeTripPlace,
  getTripDays,
  getItineraryItems,
  type TripDay,
  type ItineraryItem,
  addItineraryItem,
  removeItineraryItem,
  reorderItineraryItems,
  moveItineraryItem,
} from "@/lib/api";
import DayItineraryMap from "@/components/DayItineraryMap";
import { createPortal } from "react-dom";

type TripDetail = Awaited<ReturnType<typeof getTrip>>;

export default function TripPlacesPage() {
  const { tripId } = useParams<{ tripId: string }>();

  return <TripPlacesContent key={tripId} tripId={tripId} />;
}

function TripPlacesContent({ tripId }: { tripId: string }) {
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [error, setError] = useState("");

  const [selectedDestinationId, setSelectedDestinationId] = useState("");

  const [query, setQuery] = useState("");

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResults, setSearchResults] = useState<
    PlaceSearchResult[] | null
  >(null);

  const [savingPlaceId, setSavingPlaceId] = useState<string | null>(null);
  const [savePlaceError, setSavePlaceError] = useState("");

  const [removingPlaceId, setRemovingPlaceId] = useState<string | null>(null);
  const [removePlaceError, setRemovePlaceError] = useState("");

  const [mapContainer, setMapContainer] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getTrip(tripId, controller.signal)
      .then(setTrip)
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;

        setError(
          err instanceof Error ? err.message : "여행 정보를 불러오지 못했어요.",
        );
      });

    return () => controller.abort();
  }, [tripId]);

  const [places, setPlaces] = useState<TripPlace[] | null>(null);
  const [placesError, setPlacesError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    getTripPlaces(tripId, controller.signal)
      .then(setPlaces)
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;

        setPlacesError(
          err instanceof Error
            ? err.message
            : "담아둔 장소를 불러오지 못했어요.",
        );
      });

    return () => controller.abort();
  }, [tripId]);

  const destinations = trip?.destinations ?? [];

  const activeDestination =
    destinations.find(
      (destination) => destination.id === selectedDestinationId,
    ) ?? destinations[0];

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const keyword = query.trim();
    if (!activeDestination || !keyword || searching) return;

    setSearching(true);
    setSearchError("");
    setSearchResults(null);

    try {
      const results = await searchPlaces(tripId, activeDestination.id, keyword);
      setSearchResults(results);
    } catch (error) {
      setSearchError(
        error instanceof Error ? error.message : "장소 검색에 실패했어요.",
      );
    } finally {
      setSearching(false);
    }
  }

  async function handleSavePlace(place: PlaceSearchResult) {
    if (savingPlaceId !== null || places === null || removingPlaceId !== null)
      return;

    setSavingPlaceId(place.id);
    setSavePlaceError("");

    try {
      const savedPlace = await saveTripPlace(tripId, place.save_token);

      setPlaces((current) => {
        const list = current ?? [];
        return list.some((item) => item.id === savedPlace.id)
          ? list
          : [...list, savedPlace];
      });
    } catch (error) {
      setSavePlaceError(
        error instanceof Error ? error.message : "장소를 담지 못했어요.",
      );
    } finally {
      setSavingPlaceId(null);
    }
  }

  const savedKakaoPlaceIds = new Set(
    (places ?? []).map((place) => place.kakao_place_id),
  );

  async function handleRemovePlace(tripPlaceId: string) {
    if (removingPlaceId !== null || savingPlaceId !== null) return;

    setRemovingPlaceId(tripPlaceId);
    setRemovePlaceError("");

    try {
      await removeTripPlace(tripId, tripPlaceId);
      setPlaces(
        (current) =>
          current?.filter((place) => place.id !== tripPlaceId) ?? null,
      );
    } catch (error) {
      setRemovePlaceError(
        error instanceof Error ? error.message : "장소를 빼지 못했어요.",
      );
    } finally {
      setRemovingPlaceId(null);
    }
  }

  return (
    <main className="mx-auto grid max-w-7xl items-start gap-8 px-6 py-10 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold tracking-tight">장소 선택</h1>

        {error && (
          <p role="alert" className="mt-4">
            {error}
          </p>
        )}
        {!trip && !error && (
          <p role="status" className="mt-4">
            여행 정보 불러오는 중…
          </p>
        )}

        {trip && (
          <section
            aria-labelledby="trip-title"
            className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-slate-900"
          >
            <h2 id="trip-title" className="text-xl font-semibold">
              {trip.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {trip.start_date} ~ {trip.end_date}
            </p>
          </section>
        )}

        {activeDestination && (
          <section aria-labelledby="place-search-title" className="mt-8">
            <h2 id="place-search-title" className="text-xl font-semibold">
              {activeDestination.name_ko}에서 장소 찾기
            </h2>

            {destinations.length > 1 && (
              <label className="mt-3 block text-sm font-medium">
                검색할 도시
                <select
                  className="mt-1 block w-full rounded-xl border bg-background px-3 py-2"
                  value={activeDestination.id}
                  disabled={searching}
                  onChange={(event) => {
                    setSelectedDestinationId(event.target.value);
                    setSearchResults(null);
                    setSearchError("");
                  }}
                >
                  {destinations.map((destination) => (
                    <option key={destination.id} value={destination.id}>
                      {destination.name_ko}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <form onSubmit={handleSearch} className="mt-4">
              <label htmlFor="place-query" className="block text-sm font-medium">
                장소 이름
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="place-query"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="예: 경복궁"
                  className="min-w-0 flex-1 rounded-xl border border-slate-400 bg-background px-4 py-3"
                />
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  className="shrink-0 rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {searching ? "검색 중…" : "검색"}
                </button>
              </div>
            </form>

            {searchError && (
              <p role="alert" className="mt-3">
                {searchError}
              </p>
            )}
            {savePlaceError && (
              <p role="alert" className="mt-3">
                {savePlaceError}
              </p>
            )}

            {searchResults?.length === 0 && (
              <p role="status" className="mt-3">
                검색 결과가 없어요.
              </p>
            )}

            {searchResults && searchResults.length > 0 && (
              <ul className="mt-4 space-y-2">
                {searchResults.map((place) => (
                  <li key={place.id} className="rounded-xl border px-4 py-3">
                    <p className="font-semibold">{place.name}</p>
                    <p className="mt-1 text-sm">{place.address}</p>
                    {savedKakaoPlaceIds.has(place.id) ? (
                      <span className="mt-3 inline-block text-sm font-semibold text-teal-700 dark:text-teal-300">
                        담았어요
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSavePlace(place)}
                        disabled={
                          savingPlaceId !== null ||
                          places === null ||
                          removingPlaceId !== null
                        }
                        className="mt-3 rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {savingPlaceId === place.id ? "담는 중…" : "담기"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {trip && (
          <section aria-labelledby="saved-places-title" className="mt-8">
            <h2 id="saved-places-title" className="text-xl font-semibold">
              담아둔 장소
            </h2>

            {placesError && (
              <p role="alert" className="mt-3">
                {placesError}
              </p>
            )}
            {removePlaceError && (
              <p role="alert" className="mt-3">
                {removePlaceError}
              </p>
            )}

            {places === null && !placesError && (
              <p role="status" className="mt-3">
                장소 목록을 불러오는 중…
              </p>
            )}

            {places?.length === 0 && (
              <p className="mt-3 text-sm">아직 담은 장소가 없어요.</p>
            )}

            {places && places.length > 0 && (
              <ul className="mt-3 space-y-2">
                {places.map((place) => (
                  <li
                    key={place.id}
                    className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3"
                  >
                    <span>{place.place_name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePlace(place.id)}
                      disabled={
                        removingPlaceId !== null || savingPlaceId !== null
                      }
                      className="shrink-0 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
                    >
                      {removingPlaceId === place.id ? "빼는 중…" : "빼기"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {trip && (
          <TripItinerary key={tripId} tripId={tripId} places={places ?? []} mapContainer={mapContainer} />
        )}
      </div>
      <div ref={setMapContainer} className="min-w-0 md:sticky md:top-6" />
    </main>
  );
}

function TripItinerary({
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
}: {
  tripId: string;
  dayId: string;
  places: TripPlace[];
  mapContainer: HTMLDivElement | null;
  days: TripDay[];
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
      setItems((current) => current?.filter((item) => item.id !== itemId) ?? null);
    } catch (error) {
      setRemoveError(
        error instanceof Error ? error.message : "방문 일정을 빼지 못했어요.",
      );
    } finally {
      setRemovingItemId(null);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (items === null) return <p role="status">일정을 불러오는 중…</p>;

  const isEditing =
    addingPlaceId !== null ||
    removingItemId !== null ||
    reordering ||
    movingItemId !== null;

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
      const warning = await moveItineraryItem(tripId, dayId, itemId, targetDayId);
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
      setItems((current) =>
        current?.filter((item) => item.id !== itemId) ?? null,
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
      {items.length === 0 ? (
        <p>아직 방문 일정이 없어요.</p>
      ) : (
        <ol className="list-decimal space-y-2 pl-6">
          {items.map((item, index) => (
            <li key={item.id}>
              {item.place_name}
              <button
                type="button"
                onClick={() => handleMoveItem(index, -1)}
                disabled={isEditing || index === 0}
                className="ml-2 rounded-lg border px-2 py-1 text-sm disabled:opacity-50"
              >
                위로
              </button>
              <button
                type="button"
                onClick={() => handleMoveItem(index, 1)}
                disabled={isEditing || index === items.length - 1}
                className="ml-2 rounded-lg border px-2 py-1 text-sm disabled:opacity-50"
              >
                아래로
              </button>
              <button
                type="button"
                onClick={() => handleRemoveItem(item.id)}
                disabled={isEditing}
                className="ml-3 rounded-lg border px-3 py-1 text-sm disabled:opacity-50"
              >
                {removingItemId === item.id ? "빼는 중…" : "일정에서 빼기"}
              </button>
              {targetDays.length > 0 && (
                <form
                  className="mt-2 flex flex-wrap gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const targetDayId = new FormData(event.currentTarget).get("targetDayId");
                    if (typeof targetDayId === "string") {
                      void handleChangeVisitDay(item.id, targetDayId);
                    }
                  }}
                >
                  <select
                    name="targetDayId"
                    aria-label={`${item.place_name}을 옮길 날짜`}
                    defaultValue=""
                    required
                    disabled={isEditing}
                    className="rounded-lg border bg-background px-2 py-1 text-sm"
                  >
                    <option value="" disabled>옮길 날짜</option>
                    {targetDays.map((day) => (
                      <option key={day.id} value={day.id}>
                        {day.day_number}일차 · {day.date}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={isEditing}
                    className="rounded-lg border px-2 py-1 text-sm disabled:opacity-50"
                  >
                    {movingItemId === item.id ? "옮기는 중…" : "옮기기"}
                  </button>
                </form>
              )}
            </li>
          ))}
          {mapContainer &&
            createPortal(<DayItineraryMap items={items} />, mapContainer)}
        </ol>
      )}

      {addError && <p role="alert">{addError}</p>}
      {removeError && <p role="alert">{removeError}</p>}
      {reorderError && <p role="alert">{reorderError}</p>}
      {moveError && <p role="alert">{moveError}</p>}

      {places.map((place) => (
        <div key={place.id} className="flex items-center gap-3">
          <span>{place.place_name}</span>
          <button
            type="button"
            onClick={() => handleAddPlace(place.id)}
            disabled={isEditing}
            className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
          >
            {addingPlaceId === place.id ? "추가 중…" : "이날 일정에 추가"}
          </button>
        </div>
      ))}
    </div>
  );
}