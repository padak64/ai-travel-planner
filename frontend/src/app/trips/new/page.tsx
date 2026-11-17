"use client";

import { useEffect, useState } from "react";
import { Country, getCountries } from "@/lib/api";

export default function NewTripPage() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [selectedCountry, setSelectedCountry] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadCountries() {
      try {
        const data = await getCountries();
        setCountries(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "알 수 없는 오류가 발생했습니다.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadCountries();
  }, []);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="mb-2 text-3xl font-bold">새 여행 만들기</h1>

      <p className="mb-8 text-gray-500">가고 싶은 여행지를 선택해 주세요.</p>

      <label htmlFor="country" className="mb-2 block font-semibold">
        국가 선택
      </label>

      {loading && <p>국가 목록을 불러오는 중...</p>}

      {error && (
        <p role="alert" className="text-red-500">
          {error}
        </p>
      )}

      {!loading && !error && (
        <select
          id="country"
          value={selectedCountry}
          onChange={(event) => setSelectedCountry(event.target.value)}
          className="w-full rounded-lg border p-3"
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
        <p className="mt-4 text-sm text-gray-600">
          선택한 국가:{" "}
          {
            countries.find((country) => country.code === selectedCountry)
              ?.name_ko
          }
        </p>
      )}
    </main>
  );
}
