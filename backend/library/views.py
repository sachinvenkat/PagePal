from django.contrib.auth import authenticate, get_user_model, login, logout
from django.core.files.storage import default_storage
from django.db import transaction
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from library.models import Annotation, Document, ReadingSession
from library.serializers import (
    AnnotationInputSerializer,
    AnnotationSerializer,
    ArticleImportSerializer,
    DocumentDetailSerializer,
    DocumentSummarySerializer,
    GoalInputSerializer,
    LoginSerializer,
    ProgressInputSerializer,
    ReadingSessionInputSerializer,
    ReadingSessionSerializer,
    RegisterSerializer,
)
from library.services import DocumentImportError, extract_article, inspect_pdf
from planner.engine import ReadingGoal, ReadingSession as PaceSession, forecast_completion


@ensure_csrf_cookie
def csrf_cookie(request):
    return JsonResponse({"csrfCookieSet": True})


@method_decorator(csrf_protect, name="dispatch")
class ProtectedAPIView(APIView):
    pass


class RegisterView(ProtectedAPIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user_model = get_user_model()
        email = serializer.validated_data["email"]
        user = user_model.objects.create_user(
            username=email,
            email=email,
            password=serializer.validated_data["password"],
        )
        login(request, user)
        return Response(
            {"id": user.pk, "email": user.email},
            status=status.HTTP_201_CREATED,
        )


class LoginView(ProtectedAPIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = authenticate(
            request,
            username=email,
            password=serializer.validated_data["password"],
        )
        if user is None:
            return Response(
                {"detail": "Email or password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        login(request, user)
        return Response({"id": user.pk, "email": user.email})


class LogoutView(ProtectedAPIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurrentUserView(APIView):
    def get(self, request):
        return Response({"id": request.user.pk, "email": request.user.email})


class DocumentListView(APIView):
    def get(self, request):
        documents = Document.objects.filter(owner=request.user)
        return Response(DocumentSummarySerializer(documents, many=True).data)


class PdfUploadView(ProtectedAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response(
                {"file": "Choose a PDF file to upload."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            metadata = inspect_pdf(upload)
        except DocumentImportError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        document = Document.objects.create(
            owner=request.user,
            source_type=Document.SourceType.PDF,
            title=metadata["title"],
            total_units=metadata["total_units"],
            completed_units=1,
            current_page=1,
            current_position=1,
            file=upload,
        )
        return Response(
            DocumentSummarySerializer(document).data,
            status=status.HTTP_201_CREATED,
        )


class ArticleImportView(ProtectedAPIView):
    def post(self, request):
        serializer = ArticleImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            article = extract_article(serializer.validated_data["url"])
        except DocumentImportError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        content = article["content"]
        document = Document.objects.create(
            owner=request.user,
            source_type=Document.SourceType.ARTICLE,
            title=article["title"],
            url=article["url"],
            content=content,
            total_units=len(content.split()),
        )
        return Response(
            DocumentSummarySerializer(document).data,
            status=status.HTTP_201_CREATED,
        )


def owned_document_or_404(user, document_id):
    return get_object_or_404(Document, id=document_id, owner=user)


class DocumentDetailView(APIView):
    def get(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        return Response(DocumentDetailSerializer(document).data)


class DocumentFileView(APIView):
    def get(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        if not document.file or not default_storage.exists(document.file.name):
            raise Http404("The PDF file is unavailable.")
        response = FileResponse(
            document.file.open("rb"),
            content_type="application/pdf",
            filename=f"{document.title}.pdf",
        )
        response["Content-Disposition"] = f'inline; filename="{document.id}.pdf"'
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class DocumentProgressView(ProtectedAPIView):
    def patch(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        serializer = ProgressInputSerializer(
            data=request.data,
            context={"document": document},
        )
        serializer.is_valid(raise_exception=True)
        position = serializer.validated_data["position"]

        with transaction.atomic():
            document.current_position = position
            if document.source_type == Document.SourceType.PDF:
                document.current_page = position
                document.completed_units = position
            else:
                document.completed_units = position
            document.save(
                update_fields=(
                    "current_position",
                    "current_page",
                    "completed_units",
                    "updated_at",
                )
            )
        return Response(DocumentSummarySerializer(document).data)


class ReadingSessionListCreateView(ProtectedAPIView):
    def get(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        sessions = document.sessions.all()
        return Response(ReadingSessionSerializer(sessions, many=True).data)

    def post(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        serializer = ReadingSessionInputSerializer(
            data=request.data,
            context={"document": document},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        start = data["start_position"]
        end = data["end_position"]
        units_read = max(0, end - start)

        session = ReadingSession.objects.create(
            document=document,
            active_minutes=data["active_minutes"],
            occurred_on=timezone.localdate(),
            start_position=start,
            end_position=end,
            units_read=units_read,
        )
        return Response(
            ReadingSessionSerializer(session).data,
            status=status.HTTP_201_CREATED,
        )


class AnnotationListCreateView(ProtectedAPIView):
    def post(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        serializer = AnnotationInputSerializer(
            data=request.data,
            context={"document": document},
        )
        serializer.is_valid(raise_exception=True)
        annotation = Annotation.objects.create(
            document=document,
            **serializer.validated_data,
        )
        return Response(
            AnnotationSerializer(annotation).data,
            status=status.HTTP_201_CREATED,
        )


class DocumentGoalView(ProtectedAPIView):
    def patch(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        serializer = GoalInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        for field, value in serializer.validated_data.items():
            setattr(document, field, value)
        document.save(update_fields=(*serializer.validated_data.keys(), "updated_at"))
        return Response(DocumentDetailSerializer(document).data)


class DocumentForecastView(APIView):
    def get(self, request, document_id):
        document = owned_document_or_404(request.user, document_id)
        sessions = [
            PaceSession(
                units_read=session.units_read,
                active_minutes=session.active_minutes,
                occurred_on=session.occurred_on,
            )
            for session in document.sessions.all()
        ]
        goal = ReadingGoal(
            mode=document.goal_mode,
            study_days=tuple(document.study_days),
            minutes_per_day=document.goal_minutes_per_day,
            units_per_day=document.goal_units_per_day,
            target_date=document.goal_target_date,
        )
        try:
            result = forecast_completion(
                total_units=document.total_units,
                completed_units=document.completed_units,
                sessions=sessions,
                goal=goal,
                today=timezone.localdate(),
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "unit": (
                    "pages"
                    if document.source_type == Document.SourceType.PDF
                    else "words"
                ),
                **result,
            }
        )
