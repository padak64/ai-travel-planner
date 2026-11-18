from django.test import TestCase

# Create your tests here.
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient, APITestCase


class AccountSessionTests(APITestCase):
    def test_login_and_logout_control_access_to_current_account(self):
        email = "session-test@example.com"
        password = "Window!Cloud42Travel"
        user = get_user_model().objects.create_user(
            email=email,
            password=password,
        )
        client = APIClient(enforce_csrf_checks=True)
        current_url = reverse("accounts:current")

        self.assertEqual(client.get(current_url).status_code, 403)

        csrf_response = client.get(reverse("accounts:csrf"))
        self.assertEqual(csrf_response.status_code, 200)

        login_response = client.post(
            reverse("accounts:login"),
            {"email": email, "password": password},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_response.json()["csrfToken"],
        )
        self.assertEqual(login_response.status_code, 200)

        current_response = client.get(current_url)
        self.assertEqual(current_response.status_code, 200)
        self.assertEqual(
            current_response.json(),
            {"id": str(user.pk), "email": email},
        )

        logout_url = reverse("accounts:logout")
        self.assertEqual(client.post(logout_url).status_code, 403)
        self.assertEqual(client.get(current_url).status_code, 200)

        logout_response = client.post(
            logout_url,
            HTTP_X_CSRFTOKEN=login_response.json()["csrfToken"],
        )
        self.assertEqual(logout_response.status_code, 204)
        self.assertEqual(client.get(current_url).status_code, 403)
