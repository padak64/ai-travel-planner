from math import ceil


class FixedStartConflict(ValueError):
    def __init__(self, visit_index: int, delay_minutes: int):
        self.visit_index = visit_index
        self.delay_minutes = delay_minutes
        super().__init__(
            f"{visit_index + 1}번째 방문의 예약 시각에 {delay_minutes}분 늦어요."
        )


def move_previous_visit_after_fixed(
    visit_count: int,
    fixed_index: int,
    fixed_indices: set[int],
) -> list[int] | None:
    previous_index = fixed_index - 1
    if previous_index < 0 or previous_index in fixed_indices:
        return None

    order = list(range(visit_count))
    order[previous_index], order[fixed_index] = (
        order[fixed_index],
        order[previous_index],
    )
    return order


def calculate_day_timeline(
    start_minute: int,
    stay_minutes: list[int],
    travel_minutes: list[int],
    *,
    fixed_start_minutes: dict[int, int] | None = None,
) -> list[tuple[int, int]]:
    if not 0 <= start_minute < 24 * 60:
        raise ValueError("시작 시각은 하루 범위 안이어야 합니다.")

    if len(travel_minutes) != max(0, len(stay_minutes) - 1):
        raise ValueError("이동시간은 방문 사이 구간마다 하나씩 필요합니다.")

    if any(minutes <= 0 for minutes in stay_minutes):
        raise ValueError("체류시간은 0분보다 커야 합니다.")

    if any(minutes < 0 for minutes in travel_minutes):
        raise ValueError("이동시간은 음수일 수 없습니다.")

    fixed_starts = fixed_start_minutes or {}
    for index, fixed_start in fixed_starts.items():
        if not 0 <= index < len(stay_minutes):
            raise ValueError("고정 시각에 해당하는 방문이 없습니다.")
        if not 0 <= fixed_start < 24 * 60:
            raise ValueError("고정 시각은 하루 범위 안이어야 합니다.")

    timeline = []
    arrival = start_minute

    for index, stay in enumerate(stay_minutes):
        fixed_start = fixed_starts.get(index)
        if fixed_start is not None:
            if arrival > fixed_start:
                raise FixedStartConflict(index, arrival - fixed_start)
            arrival = fixed_start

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


def estimate_walking_minutes(distance_meters: float) -> int:
    meters_per_minute = 4000 / 60
    return ceil(distance_meters / meters_per_minute)
