from django.core.management import call_command
from django.test import TestCase
from trips.models import Country, Destination


class SeedDestinationsCommandTests(TestCase):
    def test_seed_creates_countries_and_destinations(self):
        call_command("seed_destinations", verbosity=0)

        self.assertEqual(Country.objects.count(), 2)
        self.assertEqual(Destination.objects.count(), 8)

        self.assertTrue(
            Destination.objects.filter(
                country_id="JP",
                name_ko="도쿄",
                is_featured=True,
            ).exists()
        )

    def test_seed_does_not_create_duplicates(self):
        call_command("seed_destinations", verbosity=0)
        call_command("seed_destinations", verbosity=0)

        self.assertEqual(Country.objects.count(), 2)
        self.assertEqual(Destination.objects.count(), 8)
