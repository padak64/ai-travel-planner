"use client";

import { useEffect, useState } from "react";
import {
  getCountries,
  getDestinations,
  createTrip,
  type Country,
  type Destination,
} from "@/lib/api";
import { useRouter } from "next/navigation";
import DestinationCombobox from "@/components/DestinationCombobox";
import SiteHeader from "@/components/SiteHeader";

export default function NewTripPage() {
  const router = useRouter();

  const [countries, setCountries] = useState<Country[]>([]);
  const [selectedCountry, setSelectedCountry] = useState("");
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [selectedDestinations, setSelectedDestinations] = useState<
    Destination[]
  >([]);
  const [search, setSearch] = useState("");

  const [countriesLoading, setCountriesLoading] = useState(true);
  const [destinationsLoading, setDestinationsLoading] = useState(false);
  const [error, setError] = useState("");
  const [destinationError, setDestinationError] = useState("");

  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const isDateRangeValid =
    Boolean(startDate && endDate) && startDate <= endDate;

  const tripDays = isDateRangeValid
    ? Math.round(
        (Date.parse(`${endDate}T00:00:00Z`) -
          Date.parse(`${startDate}T00:00:00Z`)) /
          (1000 * 60 * 60 * 24),
      ) + 1
    : 0;

  const tripNights = Math.max(0, tripDays - 1);

  const canProceed =
    title.trim().length > 0 &&
    isDateRangeValid &&
    selectedDestinations.length > 0;

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedTrip, setSavedTrip] = useState<{
    id: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    async function loadCountries() {
      try {
        const data = await getCountries();
        const sortedCountries = [...data].sort((a, b) =>
          a.name_ko.localeCompare(b.name_ko, "ko-KR"),
        );
        setCountries(sortedCountries);
      } catch (err) {
        setError(err instanceof Error ? err.message : "국가 목록 조회 실패");
      } finally {
        setCountriesLoading(false);
      }
    }

    loadCountries();
  }, []);

  useEffect(() => {
    if (!selectedCountry) return;

    let cancelled = false;

    async function loadDestinations() {
      setDestinationsLoading(true);
      setDestinationError("");

      try {
        const data = await getDestinations(selectedCountry, search);

        const sortedDestinations = [...data].sort((a, b) =>
          a.name_ko.localeCompare(b.name_ko, "ko-KR"),
        );

        if (!cancelled) {
          setDestinations(sortedDestinations);
        }
      } catch (err) {
        if (!cancelled) {
          setDestinationError(
            err instanceof Error ? err.message : "도시 목록 조회 실패",
          );
        }
      } finally {
        if (!cancelled) {
          setDestinationsLoading(false);
        }
      }
    }

    loadDestinations();

    return () => {
      cancelled = true;
    };
  }, [selectedCountry, search]);

  function addDestination(destination: Destination) {
    setSelectedDestinations((prev) => {
      if (prev.some((item) => item.id === destination.id)) {
        return prev;
      }

      return [...prev, destination];
    });
  }

  function removeDestination(id: string) {
    setSelectedDestinations((prev) => prev.filter((item) => item.id !== id));
  }

  function getCountryName(code: string) {
    return countries.find((country) => country.code === code)?.name_ko ?? code;
  }

  async function handleCreateTrip() {
    if (!canProceed || saving || savedTrip) return;

    setSaveError("");
    setSaving(true);

    try {
      const trip = await createTrip({
        title: title.trim(),
        start_date: startDate,
        end_date: endDate,
        destination_ids: selectedDestinations.map(
          (destination) => destination.id,
        ),
      });

      setSavedTrip(trip);
      
      router.push(`/trips/${trip.id}/places`);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "여행 저장에 실패했어요.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-6 py-10 sm:px-8">
        <header className="mb-10">
          <h1 className="mb-2 text-3xl font-bold">새 여행 만들기</h1>
          <p className="text-gray-500">
            여행 날짜와 가고 싶은 도시를 선택해 주세요.
          </p>
        </header>

        <section className="space-y-6">
          <h2 className="text-xl font-semibold">여행 기본 정보</h2>

          {/* 여행 제목 */}
          <div>
            <label htmlFor="trip-title" className="mb-2 block font-medium">
              여행 제목
            </label>
            <input
              id="trip-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="예: 겨울 일본 여행"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-blue-500"
            />
          </div>

          {/* 여행 날짜 */}
          <div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="start-date" className="mb-2 block font-medium">
                  여행 시작일
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(event) => setStartDate(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label htmlFor="end-date" className="mb-2 block font-medium">
                  여행 종료일
                </label>
                <input
                  id="end-date"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {isDateRangeValid && (
              <p className="mt-3 text-sm text-gray-500">
                여행 기간: {tripNights}박 {tripDays}일
              </p>
            )}

            {startDate && endDate && !isDateRangeValid && (
              <p role="alert" className="mt-3 text-sm text-red-500">
                여행 종료일은 시작일보다 빠를 수 없습니다.
              </p>
            )}
          </div>

          {/* 국가 선택 */}
          <div>
            <label htmlFor="country" className="mb-2 block font-medium">
              국가 선택
            </label>

            {countriesLoading ? (
              <p className="text-sm text-gray-500">국가 목록을 불러오는 중...</p>
            ) : error ? (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            ) : (
              <select
                id="country"
                value={selectedCountry}
                onChange={(event) => {
                  setSelectedCountry(event.target.value);
                  setSearch("");
                  setDestinations([]);
                }}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 outline-none focus:border-blue-500"
              >
                <option value="">국가를 선택하세요</option>
                {countries.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name_ko}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 도시 선택 */}
          <div>
            <label className="mb-2 block font-medium">도시 선택</label>

            {selectedCountry ? (
              <>
                <DestinationCombobox
                  key={selectedCountry}
                  destinations={destinations}
                  selectedDestinations={selectedDestinations}
                  onSelect={addDestination}
                  onSearchChange={setSearch}
                />

                {destinationsLoading && (
                  <p className="mt-2 text-sm text-gray-500">도시 검색 중...</p>
                )}

                {destinationError && (
                  <p role="alert" className="mt-2 text-sm text-red-500">
                    {destinationError}
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-gray-400">
                국가를 먼저 선택해 주세요.
              </div>
            )}
          </div>

          {/* 선택한 여행지 */}
          <div>
            <h3 className="mb-3 font-semibold">
              선택한 여행지 ({selectedDestinations.length})
            </h3>

            {selectedDestinations.length === 0 ? (
              <p className="text-sm text-gray-500">
                아직 선택한 여행지가 없습니다.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {selectedDestinations.map((destination) => (
                  <div
                    key={destination.id}
                    className="flex items-center gap-2 rounded-full bg-gray-100 px-4 py-2"
                  >
                    <span className="text-sm">
                      {getCountryName(destination.country_code)} ·{" "}
                      {destination.name_ko}
                    </span>

                    <button
                      type="button"
                      onClick={() => removeDestination(destination.id)}
                      aria-label={`${destination.name_ko} 삭제`}
                      className="text-gray-500 hover:text-red-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 하단 버튼 */}
        <div className="mt-10 flex justify-end border-t border-gray-200 pt-6">
          <button
            type="button"
            onClick={handleCreateTrip}
            disabled={!canProceed || saving || Boolean(savedTrip)}
            className="rounded-lg bg-blue-600 px-8 py-3 font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? "저장 중…" : "다음 단계"}
          </button>
          {saveError && <p role="alert">{saveError}</p>}
          {savedTrip && (
            <p role="status">‘{savedTrip.title}’ 여행을 저장했어요.</p>
          )}
        </div>
      </main>
    </>
  );
}
