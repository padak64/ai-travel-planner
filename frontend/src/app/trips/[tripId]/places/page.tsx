"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";

import {
  getTrip,
  getTripPlaces,
  type TripPlace,
  searchPlaces,
  type PlaceSearchResult,
  saveTripPlace,
  removeTripPlace,
  generateItineraryDraft,
} from "@/lib/api";
import DayItineraryMap from "@/components/DayItineraryMap";
import SiteHeader from "@/components/SiteHeader";
import Link from "next/link";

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

  const router = useRouter();
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [draftError, setDraftError] = useState("");

  const [reservedPlaceId, setReservedPlaceId] = useState("");
  const [reservationDate, setReservationDate] = useState("");
  const [reservationTime, setReservationTime] = useState("");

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

      setQuery("");
      setSearchResults(null);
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

  async function handleGenerateDraft() {
    if (reservedPlaceId) {
      if (!places?.some((place) => place.id === reservedPlaceId)) {
        setDraftError("예약한 장소를 다시 선택해 주세요.");
        return;
      }

      if (
        !trip ||
        !reservationDate ||
        reservationDate < trip.start_date ||
        reservationDate > trip.end_date ||
        !reservationTime
      ) {
        setDraftError("여행 기간 안의 날짜와 예약 시간을 입력해 주세요.");
        return;
      }
    }
    setGeneratingDraft(true);
    setDraftError("");

    try {
      await generateItineraryDraft(
        tripId,
        reservedPlaceId
          ? {
              trip_place_id: reservedPlaceId,
              date: reservationDate,
              start_time: reservationTime,
            }
          : undefined,
      );
      router.push(`/trips/${tripId}/itinerary`);
    } catch (error) {
      setDraftError(
        error instanceof Error ? error.message : "일정 초안을 만들지 못했어요.",
      );
      setGeneratingDraft(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <SiteHeader tripTitle={trip?.title} />
      <main className="mx-auto grid w-full flex-1 gap-6 px-5 py-5 lg:min-h-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[minmax(0,1fr)] lg:px-8">
        <section className="flex min-w-0 flex-col lg:min-h-0">
          <div className="min-w-0 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-3 lg:flex-1">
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
              <p className="mt-2 text-sm text-slate-600">
                {trip.title} · {trip.start_date} ~ {trip.end_date}
              </p>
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
              <section aria-labelledby="saved-places-title" className="mt-8 border-t border-slate-200 pt-5">
                <h2 id="saved-places-title" className="text-xl font-semibold">
                  담아둔 장소{places !== null ? ` ${places.length}곳` : ""}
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
                {trip && !trip.has_itinerary && places && places.length > 0 && (
                  <fieldset
                    disabled={generatingDraft}
                    className="mt-4 grid gap-3 rounded-xl border border-slate-200 p-4 text-sm"
                  >
                    <legend className="px-1 font-semibold">예약 시간 추가 · 선택</legend>

                    <label className="grid gap-1">
                      예약한 장소
                      <select
                        value={reservedPlaceId}
                        onChange={(event) => setReservedPlaceId(event.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2"
                      >
                        <option value="">선택 안 함</option>
                        {places.map((place) => (
                          <option key={place.id} value={place.id}>
                            {place.place_name}
                          </option>
                        ))}
                      </select>
                    </label>

                    {reservedPlaceId && (
                      <div className="flex flex-wrap gap-3">
                        <label className="grid gap-1">
                          방문 날짜
                          <input
                            type="date"
                            min={trip.start_date}
                            max={trip.end_date}
                            value={reservationDate}
                            onChange={(event) => setReservationDate(event.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2"
                          />
                        </label>
                        <label className="grid gap-1">
                          예약 시간
                          <input
                            type="time"
                            value={reservationTime}
                            onChange={(event) => setReservationTime(event.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2"
                          />
                        </label>
                      </div>
                    )}
                  </fieldset>
                )}
              </section>
            )}
          </div>
          <footer className="shrink-0 border-t border-slate-200 bg-white pt-4">
            {trip && (
              <>
                {draftError && (
                  <p role="alert" className="mb-2 text-sm text-red-700">
                    {draftError}
                  </p>
                )}

                {trip.has_itinerary ? (
                  <Link
                    href={`/trips/${tripId}/itinerary`}
                    className="block rounded-xl bg-teal-800 px-4 py-3 text-center font-semibold text-white hover:bg-teal-900"
                  >
                    일정 편집으로 이동
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={handleGenerateDraft}
                    disabled={
                      generatingDraft ||
                      !places?.length ||
                      savingPlaceId !== null ||
                      removingPlaceId !== null
                    }
                    className="w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white hover:bg-teal-900 disabled:opacity-50"
                  >
                    {generatingDraft ? "일정 만드는 중…" : "일정 초안 만들기"}
                  </button>
                )}
              </>
            )}
          </footer>
        </section>
        <aside className="h-80 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 lg:h-full lg:min-h-0">
          {places?.some(
            (place) => place.latitude != null && place.longitude != null,
          ) ? (
            <DayItineraryMap items={places} label="담아둔 장소 지도" />
          ) : (
            <p className="p-5 text-sm text-slate-600">
              담아둔 장소가 지도에 표시돼요.
            </p>
          )}
        </aside>
      </main>
    </div>
  );
}

