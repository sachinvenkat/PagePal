from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from rest_framework.test import APIClient
from pypdf import PdfWriter

from library.models import Annotation, Document
from library.services import DocumentImportError, extract_article


def make_pdf():
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    contents = BytesIO()
    writer.write(contents)
    return contents.getvalue()


class AuthenticationTests(TestCase):
    def test_registration_requires_csrf_and_creates_session(self):
        client = Client(enforce_csrf_checks=True)
        response = client.post(
            "/api/v1/auth/register/",
            data='{"email":"reader@example.com","password":"A-long-test-password-123!"}',
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)

        client.get("/api/v1/auth/csrf/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/api/v1/auth/register/",
            data='{"email":"reader@example.com","password":"A-long-test-password-123!"}',
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["email"], "reader@example.com")
        self.assertEqual(
            client.get("/api/v1/auth/me/").json()["email"],
            "reader@example.com",
        )


class DocumentApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(
            username="owner@example.com",
            email="owner@example.com",
            password="A-long-test-password-123!",
        )
        self.other_user = user_model.objects.create_user(
            username="other@example.com",
            email="other@example.com",
            password="Another-long-password-123!",
        )
        self.document = Document.objects.create(
            owner=self.owner,
            source_type=Document.SourceType.ARTICLE,
            title="A focused article",
            content="A focused article explains a useful idea.",
            total_units=8,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def test_pdf_upload_validates_file_and_uses_pdf_page_count(self):
        response = self.client.post(
            "/api/v1/documents/upload/",
            {
                "file": SimpleUploadedFile(
                    "notes.pdf",
                    make_pdf(),
                    content_type="application/pdf",
                )
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["source_type"], "pdf")
        self.assertEqual(response.data["total_units"], 1)
        uploaded = Document.objects.get(id=response.data["id"])
        uploaded.file.delete(save=False)

    def test_pdf_upload_rejects_non_pdf_contents(self):
        response = self.client.post(
            "/api/v1/documents/upload/",
            {
                "file": SimpleUploadedFile(
                    "notes.pdf",
                    b"not a pdf",
                    content_type="application/pdf",
                )
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Document.objects.filter(source_type="pdf").count(), 0)

    def test_documents_are_isolated_between_accounts(self):
        self.client.force_authenticate(self.other_user)

        response = self.client.get(f"/api/v1/documents/{self.document.id}/")
        file_response = self.client.get(f"/api/v1/documents/{self.document.id}/file/")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(file_response.status_code, 404)

    def test_session_progress_is_derived_from_positions(self):
        response = self.client.post(
            f"/api/v1/documents/{self.document.id}/sessions/",
            {
                "start_position": 2,
                "end_position": 6,
                "active_minutes": 20,
                "units_read": 9999,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["units_read"], 4)
        self.assertEqual(response.data["active_minutes"], 20)

    def test_saved_position_is_bounded_and_updates_document_progress(self):
        response = self.client.patch(
            f"/api/v1/documents/{self.document.id}/progress/",
            {"position": 6},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.document.refresh_from_db()
        self.assertEqual(self.document.current_position, 6)
        self.assertEqual(self.document.completed_units, 6)

    def test_highlight_is_persisted_with_validated_offsets(self):
        selected_text = "focused article"
        start = self.document.content.index(selected_text)
        response = self.client.post(
            f"/api/v1/documents/{self.document.id}/annotations/",
            {
                "selected_text": selected_text,
                "note": "Come back to this idea.",
                "start_offset": start,
                "end_offset": start + len(selected_text),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["selected_text"], selected_text)
        self.assertEqual(Annotation.objects.count(), 1)

    def test_article_annotation_must_match_saved_text_offsets(self):
        response = self.client.post(
            f"/api/v1/documents/{self.document.id}/annotations/",
            {
                "selected_text": "a forged quote",
                "start_offset": 0,
                "end_offset": 14,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Annotation.objects.count(), 0)

    def test_url_import_rejects_private_network_destinations(self):
        response = self.client.post(
            "/api/v1/documents/import-url/",
            {"url": "http://127.0.0.1/private"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Document.objects.filter(source_type="article").count(), 1)


class ArticleExtractionTests(TestCase):
    @patch("library.services._fetch_article")
    def test_article_extraction_removes_navigation_and_counts_article_words(
        self,
        fetch_article,
    ):
        fetch_article.return_value = (
            "<html><head><title>Study notes</title></head><body>"
            "<nav>Ignore this menu</nav><main><h1>Study notes</h1>"
            "<p>Read with focus.</p></main></body></html>",
            "https://example.com/notes",
        )

        article = extract_article("https://example.com/notes")

        self.assertEqual(article["title"], "Study notes")
        self.assertEqual(article["content"], "Study notes\n\nRead with focus.")
        self.assertNotIn("Ignore this menu", article["content"])

    @patch("library.services._fetch_article")
    def test_empty_article_content_is_reported(self, fetch_article):
        fetch_article.return_value = ("<html><body><script>ignored</script></body></html>", "https://example.com")

        with self.assertRaises(DocumentImportError):
            extract_article("https://example.com")
