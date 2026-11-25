def calculate_day_timeline(
    start_minute: int,
    stay_minutes: list[int],
    travel_minutes: list[int],
) -> list[tuple[int, int]]:
    if not 0 <= start_minute < 24 * 60:
        raise ValueError("시작 시각은 하루 범위 안이어야 합니다.")

    if len(travel_minutes) != max(0, len(stay_minutes) - 1):
        raise ValueError("이동시간은 방문 사이 구간마다 하나씩 필요합니다.")

    if any(minutes <= 0 for minutes in stay_minutes):
        raise ValueError("체류시간은 0분보다 커야 합니다.")

    if any(minutes < 0 for minutes in travel_minutes):
        raise ValueError("이동시간은 음수일 수 없습니다.")

    timeline = []
    arrival = start_minute

    for index, stay in enumerate(stay_minutes):
        departure = arrival + stay
        timeline.append((arrival, departure))

        if index < len(travel_minutes):
            arrival = departure + travel_minutes[index]

    return timeline


def find_first_visit_past_cutoff(
    timeline: list[tuple[int, int]],
    end_minute: int,
) -> int | None:
    if not 0 <= end_minute <= 24 * 60:
        raise ValueError("종료 기준은 하루 범위 안이어야 합니다.")

    for index, (_, departure) in enumerate(timeline):
        if departure > end_minute:
            return index

    return None
