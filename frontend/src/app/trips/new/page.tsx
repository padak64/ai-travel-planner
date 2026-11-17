"use client";

import { useEffect, useState } from "react";
import {
  getCountries,
  getDestinations,
  type Country,
  type Destination,
} from "@/lib/api";

export default function NewTripPage() {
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

  useEffect(() => {
    async function loadCountries() {
      try {
        const data = await getCountries();
        setCountries(data);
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

        if (!cancelled) {
          setDestinations(data);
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

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="mb-2 text-3xl font-bold">새 여행 만들기</h1>
      <p className="mb-8 text-gray-500">가고 싶은 여행지를 선택해 주세요.</p>

      <label htmlFor="country" className="mb-2 block font-semibold">
        국가 선택
      </label>

      {countriesLoading ? (
        <p>국가 목록을 불러오는 중...</p>
      ) : error ? (
        <p role="alert" className="text-red-500">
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
          className="mb-6 w-full rounded-lg border p-3"
        >
          <option value="">국가를 선택하세요</option>
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name_ko}
            </option>
          ))}
        </select>
      )}

      {selectedCountry && (
        <section className="mb-8">
          <label htmlFor="city-search" className="mb-2 block font-semibold">
            도시 검색
          </label>

          <input
            id="city-search"
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="도시 이름을 입력하세요"
            className="mb-3 w-full rounded-lg border p-3"
          />

          {destinationsLoading && (
            <p className="text-sm text-gray-500">도시 검색 중...</p>
          )}

          {destinationError && (
            <p role="alert" className="text-sm text-red-500">
              {destinationError}
            </p>
          )}

          {!destinationsLoading && !destinationError && (
            <div className="max-h-60 overflow-y-auto rounded-lg border">
              {destinations.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">
                  검색 결과가 없습니다.
                </p>
              ) : (
                destinations.map((destination) => {
                  const isSelected = selectedDestinations.some(
                    (item) => item.id === destination.id,
                  );

                  return (
                    <button
                      key={destination.id}
                      type="button"
                      disabled={isSelected}
                      onClick={() => addDestination(destination)}
                      className="flex w-full items-center justify-between border-b p-3 text-left last:border-b-0 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>{destination.name_ko}</span>
                      <span className="text-sm">
                        {isSelected ? "선택됨" : "+ 추가"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold">
          선택한 여행지 ({selectedDestinations.length})
        </h2>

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
      </section>
    </main>
  );
}
