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
  const csrfToken = await getCsrfToken();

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

export async function logout(): Promise<void> {
  const csrfToken = await getCsrfToken();

  const response = await fetch(`${API_BASE_URL}/api/accounts/logout/`, {
    method: "POST",
    credentials: "include",
    headers: {
      "X-CSRFToken": csrfToken,
    },
  });

  if (!response.ok) {
    throw new Error(`로그아웃에 실패했어요. (${response.status})`);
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

async function getCsrfToken(): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/accounts/csrf/`, {
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("요청에 필요한 보안 토큰을 가져오지 못했습니다.");
  }

  const { csrfToken } = await response.json();
  return csrfToken;
}

type CreateTripInput = {
  title: string;
  start_date: string;
  end_date: string;
  destination_ids: string[];
};

export async function createTrip(
  input: CreateTripInput,
): Promise<{ id: string; title: string }> {
  const csrfToken = await getCsrfToken();

  const response = await fetch(`${API_BASE_URL}/api/trips/`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken,
    },
    body: JSON.stringify(input),
  });

  if (response.status === 403) {
    throw new Error("여행을 저장할 수 없어요. 로그인 상태를 확인해 주세요.");
  }

  if (!response.ok) {
    throw new Error(`여행 저장에 실패했어요. (${response.status})`);
  }

  return response.json();
}

type TripDetail = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  destinations: { id: string; name_ko: string }[];
  has_itinerary: boolean;
};

export async function getTrip(
  tripId: string,
  signal?: AbortSignal,
): Promise<TripDetail> {
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/`,
    {
      credentials: "include",
      signal,
    },
  );

  if (response.status === 404) {
    throw new Error("이 여행을 찾을 수 없어요.");
  }

  if (!response.ok) {
    throw new Error(`여행 정보를 불러오지 못했어요. (${response.status})`);
  }

  return response.json();
}

export type TripPlace = {
  id: string;
  place: string;
  place_name: string;
  kakao_place_id: string | null;
  latitude: number | null;
  longitude: number | null;
};

export async function getTripPlaces(
  tripId: string,
  signal?: AbortSignal,
): Promise<TripPlace[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/places/`,
    { credentials: "include", signal },
  );

  if (!response.ok) {
    throw new Error(`담아둔 장소를 불러오지 못했어요. (${response.status})`);
  }

  return response.json();
}

export type PlaceSearchResult = {
  id: string;
  name: string;
  address: string;
  save_token: string;
};

export async function searchPlaces(
  tripId: string,
  destinationId: string,
  query: string,
): Promise<PlaceSearchResult[]> {
  const params = new URLSearchParams({
    destination_id: destinationId,
    q: query,
  });

  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/place-search/?${params}`,
    { credentials: "include" },
  );

  if (!response.ok) {
    throw new Error(`장소 검색에 실패했어요. (${response.status})`);
  }

  return response.json();
}

export async function saveTripPlace(
  tripId: string,
  saveToken: string,
): Promise<TripPlace> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/save-place/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({ save_token: saveToken }),
    },
  );

  if (response.status === 400) {
    throw new Error("장소를 다시 검색한 뒤 담아 주세요.");
  }

  if (!response.ok) {
    throw new Error(`장소를 담지 못했어요. (${response.status})`);
  }

  return response.json();
}

export type DraftReservation = {
  trip_place_id: string;
  date: string;
  start_time: string;
};

export async function generateItineraryDraft(
  tripId: string,
  reservation?: DraftReservation,
): Promise<void> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/generate-draft/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify(reservation ? { reservation } : {}),
    },
  );

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : `일정 초안을 만들지 못했어요. (${response.status})`,
    );
  }
}

export async function removeTripPlace(
  tripId: string,
  tripPlaceId: string,
): Promise<void> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/places/${encodeURIComponent(tripPlaceId)}/`,
    {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRFToken": csrfToken },
    },
  );

  if (response.status === 409) {
    throw new Error("일정에 들어간 장소예요. 일정에서 먼저 빼 주세요.");
  }

  if (!response.ok) {
    throw new Error(`장소를 빼지 못했어요. (${response.status})`);
  }
}

export type TripDay = {
  id: string;
  date: string;
  day_number: number;
};

export type ItineraryItem = {
  id: string;
  place_name: string;
  order: number;
  latitude: number | null;
  longitude: number | null;
  trip_place: string;
  start_time: string | null;
  time_mode: "auto" | "preferred" | "fixed";
  duration_minutes: number | null;
};

export async function getTripDays(
  tripId: string,
  signal?: AbortSignal,
): Promise<TripDay[]> {
  const response = await fetch(`${API_BASE_URL}/api/trips/${tripId}/days/`, {
    credentials: "include",
    signal,
  });

  if (!response.ok) throw new Error("여행 날짜를 불러오지 못했어요.");
  return response.json();
}

export async function getItineraryItems(
  tripId: string,
  dayId: string,
  signal?: AbortSignal,
): Promise<ItineraryItem[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/`,
    { credentials: "include", signal },
  );

  if (!response.ok) throw new Error("방문 일정을 불러오지 못했어요.");
  return response.json();
}

export type TimelinePreview = {
  visits: {
    item_id: string;
    place_name: string;
    start_minute: number;
    end_minute: number;
    is_fixed: boolean;
    stay_is_estimated: boolean;
    travel_minutes_to_next: number | null;
    travel_to_next_source:
      | "no_travel"
      | "saved"
      | "tmap"
      | "straight_line"
      | "fallback"
      | null;
    travel_to_next_is_estimated: boolean | null;
  }[];
  end_minute: number | null;
};

export type TimelineSuggestion = {
  item_ids: string[];
  place_names: string[];
};

export class TimelineConflictError extends Error {
  constructor(
    message: string,
    public readonly suggestion: TimelineSuggestion | null,
  ) {
    super(message);
    this.name = "TimelineConflictError";
  }
}

export async function getTimelinePreview(
  tripId: string,
  dayId: string,
  startTime: string,
): Promise<TimelinePreview> {
  const query = new URLSearchParams({ start_time: startTime });
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/timeline-preview/?${query}`,
    { credentials: "include", cache: "no-store" },
  );

  if (response.status === 409) {
    const body = await response.json();

    throw new TimelineConflictError(
      typeof body.detail === "string" ? body.detail : "예약 시각에 늦어요.",
      body.suggestion ?? null,
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "시간표를 계산하지 못했어요.",
    );
  }

  return response.json();
}

export type ItineraryRoute = {
  id: string;
  from_item: string;
  to_item: string;
  transport_mode: string;
  transport_mode_label: string;
};

export async function getItineraryRoutes(
  tripId: string,
  dayId: string,
  signal?: AbortSignal,
): Promise<ItineraryRoute[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/routes/`,
    { credentials: "include", cache: "no-store", signal },
  );

  if (!response.ok) throw new Error("이동 구간을 불러오지 못했어요.");
  return response.json();
}

export async function syncItineraryRoutes(
  tripId: string,
  dayId: string,
  signal?: AbortSignal,
): Promise<ItineraryRoute[]> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/routes/sync/`,
    {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRFToken": csrfToken },
      signal,
    },
  );

  if (!response.ok) {
    throw new Error("이동 구간을 불러오지 못했어요.");
  }

  const data: { routes: ItineraryRoute[] } = await response.json();
  return data.routes;
}

export async function updateRouteTransport(
  tripId: string,
  dayId: string,
  routeId: string,
  transportMode: string,
): Promise<Pick<ItineraryRoute, "transport_mode">> {
  const csrfToken = await getCsrfToken();

  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/routes/${routeId}/transport/`,
    {
      method: "PATCH",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({ transport_mode: transportMode }),
    },
  );

  if (!response.ok) {
    throw new Error("이동수단을 바꾸지 못했어요.");
  }

  return response.json();
}

export async function addItineraryItem(
  tripId: string,
  dayId: string,
  tripPlaceId: string,
  order: number,
): Promise<ItineraryItem> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({
        trip_place: tripPlaceId,
        order,
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`일정에 장소를 추가하지 못했어요. (${response.status})`);
  }

  return response.json();
}

export async function removeItineraryItem(
  tripId: string,
  dayId: string,
  itemId: string,
): Promise<void> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/${itemId}/`,
    {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRFToken": csrfToken },
    },
  );

  if (!response.ok) {
    throw new Error(`방문 일정을 빼지 못했어요. (${response.status})`);
  }
}

export async function reorderItineraryItems(
  tripId: string,
  dayId: string,
  itemIds: string[],
): Promise<ItineraryItem[]> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/reorder/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({ item_ids: itemIds }),
    },
  );

  if (!response.ok) {
    throw new Error(`방문 순서를 바꾸지 못했어요. (${response.status})`);
  }

  const data: { items: ItineraryItem[] } = await response.json();
  return data.items;
}

export async function moveItineraryItem(
  tripId: string,
  dayId: string,
  itemId: string,
  targetDayId: string,
  confirmDuplicate = false,
): Promise<string | null> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/${itemId}/move/`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify({
        target_day_id: targetDayId,
        confirm_duplicate: confirmDuplicate,
      }),
    },
  );

  if (response.status === 409) {
    const data = await response.json().catch(() => null);

    if (data?.code === "duplicate_visit" && typeof data.detail === "string") {
      return data.detail;
    }
  }

  if (!response.ok) {
    throw new Error(`방문 날짜를 옮기지 못했어요. (${response.status})`);
  }

  return null;
}

export async function getSessionAccount(
  signal?: AbortSignal,
): Promise<{ email: string } | null> {
  const response = await fetch(`${API_BASE_URL}/api/accounts/current/`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });

  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("로그인 상태를 확인하지 못했어요.");

  return response.json();
}

export type TripSummary = Pick<
  TripDetail,
  "id" | "title" | "start_date" | "end_date"
>;

export async function getMyTrips(
  signal?: AbortSignal,
): Promise<TripSummary[] | null> {
  const response = await fetch(`${API_BASE_URL}/api/trips/`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });

  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("내 여행을 불러오지 못했어요.");

  return response.json();
}

export async function deleteTrip(tripId: string): Promise<void> {
  const csrfToken = await getCsrfToken();

  const response = await fetch(
    `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}/`,
    {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRFToken": csrfToken },
    },
  );

  if (!response.ok) {
    throw new Error(`여행을 삭제하지 못했어요. (${response.status})`);
  }
}

export type ItineraryItemTimeUpdate =
  | { start_time: string | null }
  | { duration_minutes: number | null };

export async function updateItineraryItemTime(
  tripId: string,
  dayId: string,
  itemId: string,
  update: ItineraryItemTimeUpdate,
): Promise<ItineraryItem> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/days/${dayId}/items/${itemId}/time/`,
    {
      method: "PATCH",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify(update),
    },
  );

  if (!response.ok) {
    throw new Error(`예약 시간을 저장하지 못했어요. (${response.status})`);
  }

  return response.json();
}
