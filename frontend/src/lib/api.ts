const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

if (!API_BASE_URL) {
  throw new Error("NEXT_PUBLIC_API_BASE_URL 환경변수가 설정되지 않았습니다.");
}

export interface Country {
  code: string;
  name_ko: string;
  name_en: string;
}

export interface Destination {
  id: string;
  country_code: string;
  name_ko: string;
  name_en: string;
  region_name: string;
  latitude: string | null;
  longitude: string | null;
  is_featured: boolean;
}

export async function getCountries(): Promise<Country[]> {
  const response = await fetch(`${API_BASE_URL}/api/trips/countries/`);

  if (!response.ok) {
    throw new Error("국가 목록을 불러오지 못했습니다.");
  }

  return response.json();
}

export async function getDestinations(
  countryCode: string,
  search = "",
): Promise<Destination[]> {
  const params = new URLSearchParams({
    country: countryCode,
  });

  if (search.trim()) {
    params.set("search", search.trim());
  }

  const response = await fetch(
    `${API_BASE_URL}/api/trips/destinations/?${params.toString()}`,
  );

  if (!response.ok) {
    throw new Error("도시 목록을 불러오지 못했습니다.");
  }

  return response.json();
}
