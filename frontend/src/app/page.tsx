import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import MyTrips from "@/components/MyTrips";

export default function Home() {
  return (
    <>
      <SiteHeader />

      <main className="bg-white">
        <div className="mx-auto max-w-5xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
          <section
            aria-labelledby="home-title"
            className="rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:p-8"
          >
            <h1
              id="home-title"
              className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
            >
              어디로 떠나볼까요?
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
              가고 싶은 장소를 고르면, AI가 날짜별 일정 초안을 만들어 줘요.
            </p>

            <Link
              href="/trips/new"
              className="mt-5 inline-flex items-center rounded-xl bg-teal-800 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
            >
              새 여행 만들기
            </Link>
          </section>

          <MyTrips />
        </div>
      </main>
    </>
  );
}