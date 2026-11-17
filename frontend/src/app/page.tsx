import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 px-6">
      <h1 className="text-4xl font-bold text-slate-900">흰천과바람</h1>

      <p className="text-center text-lg text-slate-600">
        당신이 선택하고, AI가 함께 만드는 여행
      </p>

      <Link
        href="/trips/new"
        className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700"
      >
        여행 계획 시작하기
      </Link>
    </main>
  );
}
