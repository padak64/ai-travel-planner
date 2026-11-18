from django.conf import settings
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase


class AccountSessionTests(APITestCase):
    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)
        self.credentials = {
            "email": "traveler@example.com",
            "password": "Window!Cloud42Travel",
        }

    def csrf_header(self):
        response = self.client.get(reverse("accounts:csrf"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return {"HTTP_X_CSRFTOKEN": response.data["csrfToken"]}

    def post(self, name, data=None, **headers):
        return self.client.post(
            reverse(f"accounts:{name}"), data, format="json", **headers
        )

    def test_session_lifecycle_with_real_csrf_checks(self):
        me_url = reverse("accounts:me")
        self.assertEqual(self.client.get(me_url).status_code, status.HTTP_403_FORBIDDEN)
        headers = self.csrf_header()

        registered = self.post("register", self.credentials, **headers)
        self.assertEqual(registered.status_code, status.HTTP_201_CREATED)
        user = get_user_model().objects.get(email=self.credentials["email"])
        self.assertTrue(user.check_password(self.credentials["password"]))
        self.assertEqual(set(registered.data), {"id", "email"})
        self.assertEqual(self.client.get(me_url).status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(
            self.post("login", self.credentials).status_code, status.HTTP_403_FORBIDDEN
        )
        previous_cookie = self.client.cookies[settings.CSRF_COOKIE_NAME].value
        logged_in = self.post("login", self.credentials, **headers)
        self.assertEqual(logged_in.status_code, status.HTTP_200_OK)
        self.assertNotEqual(self.client.cookies[settings.CSRF_COOKIE_NAME].value, previous_cookie)
        self.assertEqual(self.client.get(me_url).data, registered.data)

        self.assertEqual(self.post("logout", **headers).status_code, status.HTTP_403_FORBIDDEN)
        logged_out = self.post("logout", HTTP_X_CSRFTOKEN=logged_in.data["csrfToken"])
        self.assertEqual(logged_out.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.get(me_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_registration_rejects_missing_csrf_weak_password_and_duplicate_email(self):
        self.assertEqual(
            self.post("register", self.credentials).status_code, status.HTTP_403_FORBIDDEN
        )
        headers = self.csrf_header()
        weak = self.post("register", {**self.credentials, "password": "123"}, **headers)
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", weak.data)
        self.assertEqual(
            self.post("register", self.credentials, **headers).status_code,
            status.HTTP_201_CREATED,
        )
        duplicate = self.post("register", self.credentials, **headers)
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", duplicate.data)

    def test_invalid_credentials_do_not_create_session(self):
        response = self.post("login", self.credentials, **self.csrf_header())
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn(settings.SESSION_COOKIE_NAME, self.client.cookies)
