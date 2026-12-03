from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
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
        cache.clear()
        self.client = APIClient()
        self.url = "/api/auth/google/"

    def tearDown(self):
        cache.clear()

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
        cache.clear()
        self.client = APIClient()
        self.url = "/api/auth/google/desktop/"

    def tearDown(self):
        cache.clear()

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


class LegalConsentTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_url = "/api/auth/register/"
        self.login_url = "/api/auth/login/"
        self.consent_url = "/api/auth/consent/"

    def test_registration_without_consent_is_rejected(self):
        resp_missing = self.client.post(
            self.register_url,
            {
                "username": "noconsent_user",
                "email": "noconsent@example.com",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(resp_missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="noconsent_user").exists())

        resp_false = self.client.post(
            self.register_url,
            {
                "username": "falseconsent_user",
                "email": "falseconsent@example.com",
                "password": "StrongPassword123!",
                "terms_accepted": False,
                "privacy_accepted": True,
            },
            format="json",
        )
        self.assertEqual(resp_false.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="falseconsent_user").exists())

    def test_registration_with_both_consents_succeeds_and_records_versions_and_server_timestamp(self):
        from datetime import timedelta
        from django.utils import timezone
        from .legal import PRIVACY_VERSION, TERMS_VERSION
        from .models import UserConsent

        spoofed_past = "2000-01-01T00:00:00Z"
        before_req = timezone.now() - timedelta(seconds=5)

        resp = self.client.post(
            self.register_url,
            {
                "username": "consented_user",
                "email": "consented@example.com",
                "password": "StrongPassword123!",
                "terms_accepted": True,
                "privacy_accepted": True,
                "accepted_at": spoofed_past,
                "terms_version": "999.0",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username="consented_user")
        consent = UserConsent.objects.get(user=user)
        self.assertTrue(consent.terms_accepted)
        self.assertTrue(consent.privacy_accepted)
        self.assertEqual(consent.terms_version, TERMS_VERSION)
        self.assertEqual(consent.privacy_version, PRIVACY_VERSION)
        self.assertGreaterEqual(consent.accepted_at, before_req)
        self.assertFalse(
            resp.data["user"]["consent_status"]["needs_renewed_consent"]
        )

    def test_renewed_consent_and_existing_login_unaffected(self):
        from .models import UserConsent

        user = User.objects.create_user(
            username="legacy_user",
            email="legacy@example.com",
            password="StrongPassword123!",
        )
        login_resp = self.client.post(
            self.login_url,
            {"username": "legacy_user", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", login_resp.data)

        self.client.force_authenticate(user=user)
        me_resp = self.client.get("/api/auth/me/")
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(me_resp.data["consent_status"]["needs_renewed_consent"])

        renew_resp = self.client.post(
            self.consent_url,
            {"terms_accepted": True, "privacy_accepted": True},
            format="json",
        )
        self.assertEqual(renew_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(renew_resp.data["consent_status"]["needs_renewed_consent"])
        self.assertEqual(UserConsent.objects.filter(user=user).count(), 1)


class RateLimitingTests(TestCase):
    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="ratelimit_user",
            email="ratelimit@example.com",
            password="StrongPassword123!",
        )

    def tearDown(self):
        from django.core.cache import cache

        cache.clear()

    def test_sixth_rapid_login_returns_429_with_retry_after(self):
        url = "/api/auth/login/"
        for i in range(5):
            resp = self.client.post(
                url,
                {"username": f"other_{i}", "password": "wrong"},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.10",
            )
            self.assertNotEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        sixth = self.client.post(
            url,
            {"username": "other_5", "password": "wrong"},
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.10",
        )
        self.assertEqual(sixth.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("Retry-After", sixth.headers)

    def test_username_limit_across_different_ips_and_case_insensitive(self):
        url = "/api/auth/login/"
        variants = ["RateLimit_User", "ratelimit_user", "RATELIMIT_USER"]
        for i in range(10):
            resp = self.client.post(
                url,
                {"username": variants[i % len(variants)], "password": "wrong"},
                format="json",
                HTTP_X_FORWARDED_FOR=f"10.0.1.{i + 1}",
            )
            self.assertNotEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        eleventh = self.client.post(
            url,
            {"username": "ratelimit_user", "password": "wrong"},
            format="json",
            HTTP_X_FORWARDED_FOR="10.0.2.99",
        )
        self.assertEqual(eleventh.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("Retry-After", eleventh.headers)

    def test_spoofed_x_forwarded_for_cannot_bypass_limit(self):
        url = "/api/auth/login/"
        real_client_ip = "203.0.113.55"
        for i in range(5):
            resp = self.client.post(
                url,
                {"username": f"spoof_{i}", "password": "wrong"},
                format="json",
                HTTP_X_FORWARDED_FOR=f"192.0.2.{i + 1}, {real_client_ip}",
            )
            self.assertNotEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        sixth = self.client.post(
            url,
            {"username": "spoof_5", "password": "wrong"},
            format="json",
            HTTP_X_FORWARDED_FOR=f"192.0.2.99, {real_client_ip}",
        )
        self.assertEqual(sixth.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_limits_reset_after_window(self):
        from rest_framework.throttling import SimpleRateThrottle

        url = "/api/auth/login/"
        fake_now = [1000.0]

        with patch.object(SimpleRateThrottle, "timer", side_effect=lambda: fake_now[0]):
            for i in range(5):
                resp = self.client.post(
                    url,
                    {"username": f"win_{i}", "password": "wrong"},
                    format="json",
                    HTTP_X_FORWARDED_FOR="198.51.100.77",
                )
                self.assertNotEqual(resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

            blocked = self.client.post(
                url,
                {"username": "win_5", "password": "wrong"},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.77",
            )
            self.assertEqual(blocked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

            # Advance past 60s window
            fake_now[0] += 61.0
            after_window = self.client.post(
                url,
                {"username": "win_6", "password": "wrong"},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.77",
            )
            self.assertNotEqual(after_window.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_redis_down_fails_open_without_500(self):
        from django.core.cache import cache

        with patch.object(cache, "get", side_effect=ConnectionError("Redis down")), \
             patch.object(cache, "set", side_effect=ConnectionError("Redis down")):
            resp = self.client.post(
                "/api/auth/login/",
                {"username": "ratelimit_user", "password": "StrongPassword123!"},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.88",
            )
            self.assertEqual(resp.status_code, status.HTTP_200_OK)
            self.assertIn("access", resp.data)

    def test_register_google_and_refresh_throttles(self):
        # Register: 5/hour
        for i in range(5):
            r = self.client.post(
                "/api/auth/register/",
                {"username": f"u{i}"},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.11",
            )
            self.assertNotEqual(r.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        r6 = self.client.post(
            "/api/auth/register/",
            {"username": "u5"},
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.11",
        )
        self.assertEqual(r6.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Google: 10/min
        for _ in range(10):
            g = self.client.post(
                "/api/auth/google/",
                {},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.12",
            )
            self.assertNotEqual(g.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        g11 = self.client.post(
            "/api/auth/google/",
            {},
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.12",
        )
        self.assertEqual(g11.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Refresh: 30/min
        for _ in range(30):
            rf = self.client.post(
                "/api/auth/refresh/",
                {},
                format="json",
                HTTP_X_FORWARDED_FOR="198.51.100.13",
            )
            self.assertNotEqual(rf.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        rf31 = self.client.post(
            "/api/auth/refresh/",
            {},
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.13",
        )
        self.assertEqual(rf31.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_admin_axes_protects_admin_without_breaking_jwt_login(self):
        from django.test import Client

        admin_client = Client()
        for _ in range(5):
            admin_client.post(
                "/admin/login/",
                {"username": "ratelimit_user", "password": "wrong"},
                HTTP_X_FORWARDED_FOR="198.51.100.44",
            )

        locked = admin_client.post(
            "/admin/login/",
            {"username": "ratelimit_user", "password": "StrongPassword123!"},
            HTTP_X_FORWARDED_FOR="198.51.100.44",
        )
        self.assertEqual(locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # SimpleJWT login remains functional
        jwt_resp = self.client.post(
            "/api/auth/login/",
            {"username": "ratelimit_user", "password": "StrongPassword123!"},
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.45",
        )
        self.assertEqual(jwt_resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", jwt_resp.data)


class SecurityAndAuthEdgeCaseTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="sec_user",
            email="sec@example.com",
            password="StrongPassword123!",
        )

    def tearDown(self):
        cache.clear()

    def test_weak_password_and_duplicate_email_rejected_on_register(self):
        weak_resp = self.client.post(
            "/api/auth/register/",
            {
                "username": "weak_user",
                "email": "weak@example.com",
                "password": "123",
                "terms_accepted": True,
                "privacy_accepted": True,
            },
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.201",
        )
        self.assertEqual(weak_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", weak_resp.data)

        dup_resp = self.client.post(
            "/api/auth/register/",
            {
                "username": "dup_email_user",
                "email": "SEC@example.com",
                "password": "StrongPassword123!",
                "terms_accepted": True,
                "privacy_accepted": True,
            },
            format="json",
            HTTP_X_FORWARDED_FOR="198.51.100.202",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", dup_resp.data)

    def test_expired_tampered_and_wrong_type_jwt_rejected(self):
        from datetime import timedelta
        from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

        expired = AccessToken.for_user(self.user)
        expired.set_exp(lifetime=timedelta(seconds=-10))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {str(expired)}")
        self.assertEqual(
            self.client.get("/api/auth/me/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        valid = str(AccessToken.for_user(self.user))
        tampered = valid[:-4] + ("AAAA" if not valid.endswith("AAAA") else "BBBB")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tampered}")
        self.assertEqual(
            self.client.get("/api/auth/me/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        refresh_tok = str(RefreshToken.for_user(self.user))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh_tok}")
        self.assertEqual(
            self.client.get("/api/auth/me/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    @override_settings(DEBUG=False)
    def test_debug_false_does_not_expose_stack_traces(self):
        resp = self.client.get("/api/nonexistent-endpoint-xyz/")
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)
        body = resp.content.decode("utf-8", errors="ignore")
        self.assertNotIn("Traceback", body)
        self.assertNotIn("DJANGO_SETTINGS_MODULE", body)

