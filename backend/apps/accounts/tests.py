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


@override_settings(
    GOOGLE_DESKTOP_CLIENT_ID="test-desktop-client-id.apps.googleusercontent.com"
)
class GoogleDesktopAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = "/api/auth/google/desktop/"

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    @patch("apps.accounts.google_auth.http_requests.post")
    def test_desktop_code_exchange_and_nonce_success(self, mock_post, mock_verify):
        mock_post.return_value.ok = True
        mock_post.return_value.json.return_value = {"id_token": "google-id-tok"}
        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "sub": "desktop-sub-1",
            "email": "desktop@example.com",
            "email_verified": True,
            "nonce": "expected-nonce-123",
            "given_name": "Desk",
            "family_name": "User",
        }

        resp = self.client.post(
            self.url,
            {
                "code": "auth-code-123",
                "code_verifier": "verifier-xyz",
                "redirect_uri": "http://127.0.0.1:54321/callback",
                "nonce": "expected-nonce-123",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["created"])
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        self.assertEqual(resp.data["user"]["email"], "desktop@example.com")

    @patch("apps.accounts.google_auth.id_token.verify_oauth2_token")
    @patch("apps.accounts.google_auth.http_requests.post")
    def test_desktop_invalid_nonce_rejected(self, mock_post, mock_verify):
        mock_post.return_value.ok = True
        mock_post.return_value.json.return_value = {"id_token": "google-id-tok"}
        mock_verify.return_value = {
            "iss": "https://accounts.google.com",
            "sub": "desktop-sub-1",
            "email": "desktop@example.com",
            "email_verified": True,
            "nonce": "wrong-nonce",
        }

        resp = self.client.post(
            self.url,
            {
                "code": "auth-code-123",
                "code_verifier": "verifier-xyz",
                "redirect_uri": "http://127.0.0.1:54321/callback",
                "nonce": "expected-nonce-123",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("apps.accounts.google_auth.http_requests.post")
    def test_desktop_expired_or_reused_code_rejected(self, mock_post):
        mock_post.return_value.ok = False
        mock_post.return_value.json.return_value = {
            "error": "invalid_grant",
            "error_description": "Code was already redeemed.",
        }

        resp = self.client.post(
            self.url,
            {
                "code": "used-code",
                "code_verifier": "verifier-xyz",
                "redirect_uri": "http://127.0.0.1:54321/callback",
                "nonce": "nonce-123",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("apps.accounts.google_auth.http_requests.post")
    def test_desktop_network_interruption_returns_503(self, mock_post):
        mock_post.side_effect = RequestException("Connection reset")

        resp = self.client.post(
            self.url,
            {
                "code": "auth-code",
                "code_verifier": "verifier-xyz",
                "redirect_uri": "http://127.0.0.1:54321/callback",
                "nonce": "nonce-123",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

    def test_desktop_non_loopback_redirect_uri_rejected(self):
        resp = self.client.post(
            self.url,
            {
                "code": "auth-code",
                "code_verifier": "verifier-xyz",
                "redirect_uri": "https://evil.example.com/callback",
                "nonce": "nonce-123",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
