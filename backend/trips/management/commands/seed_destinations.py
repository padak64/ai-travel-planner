from django.core.management.base import BaseCommand
from django.db import transaction

from trips.models import Country, Destination


COUNTRIES = [
    {"code": "KR", "name_ko": "대한민국", "name_en": "South Korea"},
    {"code": "JP", "name_ko": "일본", "name_en": "Japan"},
]

DESTINATIONS = [
    {"country": "KR", "name_ko": "서울", "name_en": "Seoul", "is_featured": True},
    {"country": "KR", "name_ko": "부산", "name_en": "Busan", "is_featured": True},
    {"country": "KR", "name_ko": "제주", "name_en": "Jeju", "is_featured": True},
    {"country": "KR", "name_ko": "강릉", "name_en": "Gangneung", "is_featured": False},
    {"country": "JP", "name_ko": "도쿄", "name_en": "Tokyo", "is_featured": True},
    {"country": "JP", "name_ko": "오사카", "name_en": "Osaka", "is_featured": True},
    {"country": "JP", "name_ko": "교토", "name_en": "Kyoto", "is_featured": False},
    {
        "country": "JP",
        "name_ko": "후쿠오카",
        "name_en": "Fukuoka",
        "is_featured": False,
    },
]


class Command(BaseCommand):
    help = "국가 및 도시 초기 데이터를 등록합니다."

    @transaction.atomic
    def handle(self, *args, **options):
        for data in COUNTRIES:
            Country.objects.update_or_create(
                code=data["code"],
                defaults={
                    "name_ko": data["name_ko"],
                    "name_en": data["name_en"],
                },
            )

        for data in DESTINATIONS:
            country_code = data["country"]

            Destination.objects.update_or_create(
                country_id=country_code,
                name_ko=data["name_ko"],
                defaults={
                    "name_en": data["name_en"],
                    "is_featured": data["is_featured"],
                },
            )

        self.stdout.write(self.style.SUCCESS("국가 및 도시 초기 데이터 등록 완료!"))
