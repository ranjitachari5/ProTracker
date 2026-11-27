from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from requests.exceptions import RequestException
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import GoogleIdentity
from apps.courses.models import Course

User = get_user_model()


@override_settings(GOOGLE_CLIENT_ID="test-google-client-id.apps.googleusercontent.com")
class GoogleAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = "/api/auth/google/"

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    def test_new_user_registration_and_protected_access_and_isolation(self, mock_verify):
        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-001",
            "email": "alice@example.com",
            "email_verified": True,
            "given_name": "Alice",
            "family_name": "Smith",
            "picture": "https://example.com/alice.png",
        }

        resp = self.client.post(self.url, {"credential": "valid-token"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["created"])
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        self.assertEqual(resp.data["user"]["email"], "alice@example.com")

        # Verify GoogleIdentity created
        identity = GoogleIdentity.objects.get(google_sub="google-sub-001")
        self.assertEqual(identity.user.email, "alice@example.com")

        # Protected API access with returned JWT
        other_user = User.objects.create_user(
            username="bob", email="bob@example.com", password="StrongPassword123!"
        )
        Course.objects.create(
            user=other_user,
            title="Bob Private Course",
            platform="Youtube",
            course_url="https://youtube.com/watch?v=123",
        )

        auth_client = APIClient()
        auth_client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        me_resp = auth_client.get("/api/auth/me/")
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data["email"], "alice@example.com")

        courses_resp = auth_client.get("/api/courses/")
        self.assertEqual(courses_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(courses_resp.data["count"], 0)

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    def test_existing_google_account_login_prevents_duplicates(self, mock_verify):
        user = User.objects.create_user(
            username="alice", email="alice@example.com", password=None
        )
        GoogleIdentity.objects.create(
            user=user, google_sub="google-sub-001", email="alice@example.com"
        )

        mock_verify.return_value = {
            "iss": "accounts.google.com",
            "sub": "google-sub-001",
            "email": "alice@example.com",
            "email_verified": True,
        }

        resp = self.client.post(self.url, {"credential": "valid-token"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(resp.data["created"])
        self.assertEqual(resp.data["user"]["id"], user.id)
        self.assertEqual(User.objects.filter(email="alice@example.com").count(), 1)

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    def test_existing_password_account_is_not_automatically_linked(self, mock_verify):
        User.objects.create_user(
            username="existing_user",
            email="existing@example.com",
            password="StrongPassword123!",
        )

        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-999",
            "email": "existing@example.com",
            "email_verified": True,
        }

        resp = self.client.post(self.url, {"credential": "valid-token"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(GoogleIdentity.objects.filter(google_sub="google-sub-999").exists())

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    def test_invalid_or_expired_or_wrong_audience_token(self, mock_verify):
        mock_verify.side_effect = ValueError("Token expired or wrong audience")
        resp = self.client.post(self.url, {"credential": "bad-token"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    def test_google_network_failure_handled_gracefully(self, mock_verify):
        mock_verify.side_effect = RequestException("Network unreachable")
        resp = self.client.post(self.url, {"credential": "valid-token"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

    def test_missing_credential_rejected(self):
        resp = self.client.post(self.url, {}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
