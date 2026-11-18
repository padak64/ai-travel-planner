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

export async function login(email: string, password: string) {
  const csrfResponse = await fetch(`${API_BASE_URL}/api/accounts/csrf/`, {
    credentials: "include",
  });

  if (!csrfResponse.ok) {
    throw new Error("로그인 준비에 실패했습니다.");
  }

  const { csrfToken } = await csrfResponse.json();

  const response = await fetch(`${API_BASE_URL}/api/accounts/login/`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken,
    },
    body: JSON.stringify({ email, password }),
  });

  if (response.status === 400) {
    throw new Error("이메일 또는 비밀번호를 확인해 주세요.");
  }

  if (!response.ok) {
    throw new Error(`로그인 요청에 실패했습니다. (${response.status})`);
  }
}

export async function getCurrentAccount(): Promise<{
  id: string;
  email: string;
}> {
  const response = await fetch(`${API_BASE_URL}/api/accounts/current/`, {
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(
      `로그인한 계정을 확인하지 못했습니다. (${response.status})`,
    );
  }

  return response.json();
}
