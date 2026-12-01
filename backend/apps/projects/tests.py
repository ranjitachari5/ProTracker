import base64
import json
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from .models import Project

User = get_user_model()


class ProjectAPITests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username="project_user_a",
            email="a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="project_user_b",
            email="b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

    def test_create_retrieve_update_delete_project(self):
        create_resp = self.client_a.post(
            "/api/projects/",
            {
                "title": "ProTracker",
                "short_description": "Learning and project tracker.",
                "github_url": "https://github.com/octocat/Hello-World",
                "live_url": "https://pro-tracker-brown.vercel.app/",
                "technologies": ["React", "Django", "react"],
                "status": "in_progress",
                "start_date": "2026-01-01",
                "expected_completion_date": "2026-03-01",
                "progress": 45,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        project_id = create_resp.data["id"]
        self.assertEqual(create_resp.data["technologies"], ["React", "Django"])
        self.assertEqual(create_resp.data["progress"], 45)

        detail_resp = self.client_a.get(f"/api/projects/{project_id}/")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_resp.data["title"], "ProTracker")

        patch_resp = self.client_a.patch(
            f"/api/projects/{project_id}/",
            {
                "status": "completed",
                "actual_completed_date": "2026-02-20",
                "progress": 80,
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        # Status change must NOT overwrite user's manual progress
        self.assertEqual(patch_resp.data["status"], "completed")
        self.assertEqual(patch_resp.data["progress"], 80)

        delete_resp = self.client_a.delete(f"/api/projects/{project_id}/")
        self.assertEqual(delete_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Project.objects.filter(id=project_id).exists())

    def test_project_validation_status_progress_urls_dates(self):
        # Invalid status
        resp = self.client_a.post(
            "/api/projects/",
            {"title": "Bad Status", "status": "archived"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid progress > 100
        resp = self.client_a.post(
            "/api/projects/",
            {"title": "Bad Progress", "progress": 105},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-GitHub URL
        resp = self.client_a.post(
            "/api/projects/",
            {"title": "Bad GitHub", "github_url": "https://gitlab.com/user/repo"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Expected completion earlier than start date
        resp = self.client_a.post(
            "/api/projects/",
            {
                "title": "Bad Dates",
                "start_date": "2026-05-10",
                "expected_completion_date": "2026-05-01",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_user_data_isolation(self):
        project = Project.objects.create(
            user=self.user_a,
            title="Private User A Project",
            progress=30,
        )
        list_b = self.client_b.get("/api/projects/")
        self.assertEqual(list_b.status_code, status.HTTP_200_OK)
        self.assertEqual(list_b.data["count"], 0)

        self.assertEqual(
            self.client_b.get(f"/api/projects/{project.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.patch(
                f"/api/projects/{project.id}/", {"progress": 90}, format="json"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f"/api/projects/{project.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    @patch("apps.projects.github_detector.requests.get")
    def test_github_technology_detection_success(self, mock_get):
        pkg_json = json.dumps(
            {
                "dependencies": {"react": "^19.0.0", "axios": "^1.7.0"},
                "devDependencies": {"vite": "^6.0.0", "tailwindcss": "^4.0.0"},
            }
        ).encode("utf-8")
        reqs_txt = b"Django>=5.2\ndjangorestframework>=3.15\n"

        def fake_get(url, headers=None, params=None, timeout=10):
            resp = Mock()
            if url == "https://api.github.com/repos/ranjit/protracker":
                resp.status_code = 200
                resp.json.return_value = {
                    "name": "ProTracker",
                    "description": "Course and project tracker",
                    "homepage": "https://pro-tracker-brown.vercel.app/",
                    "default_branch": "main",
                    "language": "Python",
                }
            elif url == "https://api.github.com/repos/ranjit/protracker/git/trees/main":
                resp.status_code = 200
                resp.json.return_value = {
                    "truncated": False,
                    "tree": [
                        {"type": "blob", "path": "backend/manage.py"},
                        {"type": "blob", "path": "backend/requirements.txt"},
                        {"type": "blob", "path": "frontend/package.json"},
                        {"type": "blob", "path": "frontend/src/App.jsx"},
                        {"type": "blob", "path": "frontend/node_modules/bad/index.ts"},
                        {"type": "blob", "path": "Dockerfile"},
                    ],
                }
            elif url.endswith("/contents/frontend/package.json"):
                resp.status_code = 200
                resp.json.return_value = {
                    "size": len(pkg_json),
                    "encoding": "base64",
                    "content": base64.b64encode(pkg_json).decode("ascii"),
                }
            elif url.endswith("/contents/backend/requirements.txt"):
                resp.status_code = 200
                resp.json.return_value = {
                    "size": len(reqs_txt),
                    "encoding": "base64",
                    "content": base64.b64encode(reqs_txt).decode("ascii"),
                }
            else:
                resp.status_code = 404
            return resp

        mock_get.side_effect = fake_get

        resp = self.client_a.post(
            "/api/projects/detect-technologies/",
            {"github_url": "https://github.com/ranjit/protracker"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        techs = resp.data["technologies"]
        for expected in ["Django", "React", "Vite", "Tailwind CSS", "Docker", "Python"]:
            self.assertIn(expected, techs)
        # node_modules/.ts must be ignored
        self.assertNotIn("TypeScript", techs)

    @patch("apps.projects.github_detector.requests.get")
    def test_github_detection_inaccessible_and_invalid_repo(self, mock_get):
        not_found_resp = Mock()
        not_found_resp.status_code = 404
        mock_get.return_value = not_found_resp

        resp = self.client_a.post(
            "/api/projects/detect-technologies/",
            {"github_url": "https://github.com/ranjit/missing-repo"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

        bad_url_resp = self.client_a.post(
            "/api/projects/detect-technologies/",
            {"github_url": "https://example.com/not/github"},
            format="json",
        )
        self.assertEqual(bad_url_resp.status_code, status.HTTP_400_BAD_REQUEST)
