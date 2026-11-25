from django.test import SimpleTestCase

from trips.scheduling import (
    calculate_day_timeline,
    find_first_visit_past_cutoff,
)


class SchedulingTests(SimpleTestCase):
    def test_later_start_shifts_visit_times(self):
        stays = [90, 60, 90]
        travel = [20, 15]

        self.assertEqual(
            calculate_day_timeline(8 * 60, stays, travel),
            [(480, 570), (590, 650), (665, 755)],
        )
        self.assertEqual(
            calculate_day_timeline(10 * 60, stays, travel),
            [(600, 690), (710, 770), (785, 875)],
        )

    def test_cutoff_reports_the_first_visit_that_finishes_late(self):
        timeline = calculate_day_timeline(10 * 60, [90, 60, 90], [20, 15])

        self.assertEqual(find_first_visit_past_cutoff(timeline, 14 * 60), 2)

    def test_visit_can_end_exactly_at_the_cutoff(self):
        timeline = calculate_day_timeline(10 * 60, [90, 60, 90], [20, 15])

        self.assertIsNone(find_first_visit_past_cutoff(timeline, 14 * 60 + 35))

    def test_early_arrival_waits_until_fixed_start(self):
        timeline = calculate_day_timeline(
            10 * 60,
            [90, 60, 90],
            [20, 15],
            fixed_start_minutes={2: 14 * 60},
        )

        self.assertEqual(timeline, [(600, 690), (710, 770), (840, 930)])

    def test_arrival_exactly_at_fixed_start_is_allowed(self):
        timeline = calculate_day_timeline(
            10 * 60 + 55,
            [90, 60, 90],
            [20, 15],
            fixed_start_minutes={2: 14 * 60},
        )

        self.assertEqual(timeline[2], (840, 930))

    def test_late_arrival_reports_fixed_start_conflict(self):
        with self.assertRaisesRegex(ValueError, "3번째 방문의 예약 시각에 5분"):
            calculate_day_timeline(
                11 * 60,
                [90, 60, 90],
                [20, 15],
                fixed_start_minutes={2: 14 * 60},
            )
