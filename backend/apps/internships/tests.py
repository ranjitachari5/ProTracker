import os
import shutil
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TransactionTestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from .models import Internship

User = get_user_model()


def make_pdf(name="resume.pdf", content=b"%PDF-1.4\n%Mock PDF content\n%%EOF"):
    return SimpleUploadedFile(name, content, content_type="application/pdf")


TEST_MEDIA_ROOT = tempfile.mkdtemp(prefix="protracker-test-media-")


@override_settings(MEDIA_ROOT=TEST_MEDIA_ROOT)
class InternshipAPITests(TransactionTestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEST_MEDIA_ROOT, ignore_errors=True)

    def setUp(self):
        self.user_a = User.objects.create_user(
            username="intern_user_a",
            email="intern_a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="intern_user_b",
            email="intern_b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

    def tearDown(self):
        pass

    def test_create_retrieve_update_delete_internship_with_pdf(self):
        create_resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Acme Corp",
                "company_website": "https://acme.example.com",
                "role": "Backend Engineering Intern",
                "status": "applied",
                "resume": make_pdf("Ranjit_Resume.pdf"),
            },
            format="multipart",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        internship_id = create_resp.data["id"]
        self.assertTrue(create_resp.data["has_resume"])
        self.assertEqual(create_resp.data["resume_filename"], "Ranjit_Resume.pdf")
        # Private storage path must not be exposed
        self.assertNotIn("resume", create_resp.data)

        # Download/preview resume as owner
        resume_resp = self.client_a.get(f"/api/internships/{internship_id}/resume/")
        self.assertEqual(resume_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resume_resp["Content-Type"], "application/pdf")
        b"".join(resume_resp.streaming_content)
        resume_resp.close()

        # Replace resume and update status
        old_path = Internship.objects.get(id=internship_id).resume.path
        patch_resp = self.client_a.patch(
            f"/api/internships/{internship_id}/",
            {
                "status": "interview_scheduled",
                "resume": make_pdf("Updated_Resume.pdf"),
            },
            format="multipart",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["status"], "interview_scheduled")
        self.assertEqual(patch_resp.data["resume_filename"], "Updated_Resume.pdf")
        self.assertFalse(os.path.exists(old_path))

        new_path = Internship.objects.get(id=internship_id).resume.path
        del_resp = self.client_a.delete(f"/api/internships/{internship_id}/")
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(os.path.exists(new_path))

    def test_reject_invalid_file_types_and_status(self):
        # Non-PDF extension
        bad_ext = SimpleUploadedFile(
            "resume.txt", b"hello world", content_type="text/plain"
        )
        resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Acme",
                "role": "SWE Intern",
                "resume": bad_ext,
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Fake PDF without %PDF- magic bytes
        fake_pdf = SimpleUploadedFile(
            "fake.pdf", b"not actually a pdf", content_type="application/pdf"
        )
        resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Acme",
                "role": "SWE Intern",
                "resume": fake_pdf,
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid status
        resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Acme",
                "role": "SWE Intern",
                "status": "offer_accepted",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Oversized PDF (> 5 MB)
        oversized = SimpleUploadedFile(
            "huge.pdf",
            b"%PDF-1.4\n" + (b"0" * (5 * 1024 * 1024 + 10)),
            content_type="application/pdf",
        )
        resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Acme",
                "role": "SWE Intern",
                "resume": oversized,
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_internship_and_resume_user_isolation(self):
        create_resp = self.client_a.post(
            "/api/internships/",
            {
                "company_name": "Secret Lab",
                "role": "ML Intern",
                "resume": make_pdf("Secret.pdf"),
            },
            format="multipart",
        )
        internship_id = create_resp.data["id"]

        # User B cannot access internship or resume
        self.assertEqual(
            self.client_b.get(f"/api/internships/{internship_id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.get(f"/api/internships/{internship_id}/resume/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Unauthenticated cannot access resume
        anon_client = APIClient()
        self.assertEqual(
            anon_client.get(f"/api/internships/{internship_id}/resume/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
