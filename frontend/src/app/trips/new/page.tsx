"use client";

import { useState } from "react";

export default function NewTripPage() {
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!destination.trim() || !startDate || !endDate) {
      alert("모든 항목을 입력해 주세요.");
      return;
    }

    if (endDate < startDate) {
      alert("종료일은 시작일보다 빠를 수 없어요.");
      return;
    }

    console.log({
      destination: destination.trim(),
      startDate,
      endDate,
    });

    alert("여행 정보가 입력되었어요!");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-6 rounded-2xl bg-white p-8 shadow-sm"
      >
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            새로운 여행 만들기
          </h1>
          <p className="mt-2 text-slate-600">어떤 여행을 계획하고 있나요?</p>
        </div>

        <div>
          <label htmlFor="destination" className="block text-sm font-medium">
            여행지
          </label>
          <input
            id="destination"
            type="text"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder="예: 부산"
            required
            className="mt-2 w-full rounded-lg border border-slate-300 p-3"
          />
        </div>

        <div>
          <label htmlFor="startDate" className="block text-sm font-medium">
            여행 시작일
          </label>
          <input
            id="startDate"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            required
            className="mt-2 w-full rounded-lg border border-slate-300 p-3"
          />
        </div>

        <div>
          <label htmlFor="endDate" className="block text-sm font-medium">
            여행 종료일
          </label>
          <input
            id="endDate"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
            required
            className="mt-2 w-full rounded-lg border border-slate-300 p-3"
          />
        </div>

        <button
          type="submit"
          className="w-full rounded-lg bg-blue-600 p-3 font-semibold text-white hover:bg-blue-700"
        >
          여행 만들기
        </button>
      </form>
    </main>
  );
}
