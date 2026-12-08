from datetime import date

from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.assessments.permissions import UserRole, get_user_role, is_platform_admin
from apps.timetables.models.timetable_entry import TimetableEntry
from core.constants.lesson import LessonStatus
from core.constants.timetable import TimetableStatus, WeekDay

from .models import LessonSession
from .serializers import LessonSessionSerializer


def school_id_for(user):
    school_admin = getattr(user, "school_admin_profile", None)
    if school_admin is not None and school_admin.is_active:
        return school_admin.school_id
    teacher = getattr(user, "teacher_profile", None)
    if teacher is not None:
        return teacher.school_id
    student = getattr(user, "student_profile", None)
    if student is not None:
        return student.school_id
    return None


def is_admin(user):
    return get_user_role(user) == UserRole.ADMIN


def teacher_can_access_lesson(user, lesson):
    teacher = getattr(user, "teacher_profile", None)
    if teacher is None:
        return False
    assignment = lesson.timetable_entry.teacher_subject
    return (
        assignment.teacher_id == teacher.id
        and assignment.is_active
        and assignment.start_date <= lesson.lesson_date
        and (assignment.end_date is None or assignment.end_date >= lesson.lesson_date)
    )


def weekday_for(day):
    values = {
        0: WeekDay.MONDAY,
        1: WeekDay.TUESDAY,
        2: WeekDay.WEDNESDAY,
        3: WeekDay.THURSDAY,
        4: WeekDay.FRIDAY,
    }
    return values.get(day.weekday())


class LessonAccessPermission(permissions.BasePermission):
    message = "You do not have permission to access lesson data."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return is_admin(request.user) or school_id_for(request.user) is not None
        return is_admin(request.user) or getattr(request.user, "teacher_profile", None) is not None

    def has_object_permission(self, request, view, obj):
        if is_admin(request.user):
            return True
        teacher = getattr(request.user, "teacher_profile", None)
        if teacher is not None:
            return obj.teacher_id == request.user.id and teacher_can_access_lesson(request.user, obj)
        return obj.timetable_entry.classroom.school_id == school_id_for(request.user)


class LessonSessionViewSet(viewsets.ModelViewSet):
    serializer_class = LessonSessionSerializer
    permission_classes = [LessonAccessPermission]

    def get_queryset(self):
        qs = LessonSession.objects.select_related(
            "teacher",
            "timetable_entry__classroom",
            "timetable_entry__period",
            "timetable_entry__teacher_subject__teacher__user",
            "timetable_entry__teacher_subject__subject",
            "timetable_entry__timetable__term",
        )
        student = getattr(self.request.user, "student_profile", None)
        school_admin = getattr(self.request.user, "school_admin_profile", None)
        if not is_platform_admin(self.request.user):
            school_id = school_id_for(self.request.user)
            qs = qs.filter(timetable_entry__classroom__school_id=school_id)
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is not None and not (school_admin is not None and school_admin.is_active):
                qs = qs.filter(
                    teacher_id=self.request.user.id,
                    timetable_entry__teacher_subject__teacher_id=teacher.id,
                    timetable_entry__teacher_subject__is_active=True,
                    timetable_entry__teacher_subject__start_date__lte=F("lesson_date"),
                ).filter(
                    Q(timetable_entry__teacher_subject__end_date__isnull=True)
                    | Q(timetable_entry__teacher_subject__end_date__gte=F("lesson_date"))
                )
            elif student is not None and not (school_admin is not None and school_admin.is_active):
                qs = qs.filter(timetable_entry__classroom__enrollments__student_id=student.id)

        filters = {
            "classroom": "timetable_entry__classroom_id",
            "teacher": "teacher_id",
            "term": "timetable_entry__timetable__term_id",
            "status": "status",
            "lesson_date": "lesson_date",
        }
        for param, field in filters.items():
            value = self.request.query_params.get(param)
            if value:
                qs = qs.filter(**{field: value})

        subject = self.request.query_params.get("subject")
        if subject:
            qs = qs.filter(timetable_entry__teacher_subject__subject_id=subject)

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(remarks__icontains=search)
                | Q(timetable_entry__classroom__name__icontains=search)
                | Q(timetable_entry__teacher_subject__subject__name__icontains=search)
            )
        # The enrolment join can duplicate a lesson for users with multiple
        # matching enrolment rows. Other roles do not need DISTINCT, which
        # forces PostgreSQL to sort/hash the full result set unnecessarily.
        if student is not None and not (school_admin is not None and school_admin.is_active):
            return qs.distinct()
        return qs

    def perform_create(self, serializer):
        teacher = serializer.validated_data["teacher"]
        if not is_admin(self.request.user) and teacher.id != self.request.user.id:
            raise PermissionDenied("Teachers can only create lessons assigned to themselves.")
        if not is_admin(self.request.user):
            entry = serializer.validated_data["timetable_entry"]
            lesson_date = serializer.validated_data["lesson_date"]
            assignment = entry.teacher_subject
            teacher = getattr(self.request.user, "teacher_profile", None)
            if (
                teacher is None
                or teacher.id != assignment.teacher_id
                or not assignment.is_active
                or assignment.start_date > lesson_date
                or (assignment.end_date is not None and assignment.end_date < lesson_date)
            ):
                raise PermissionDenied("You can only create lessons for active subject assignments assigned to you.")
        serializer.save()

    def _require_assigned_teacher(self, lesson):
        if is_admin(self.request.user):
            return
        if lesson.teacher_id != self.request.user.id or not teacher_can_access_lesson(self.request.user, lesson):
            raise PermissionDenied("You can only manage lessons assigned to you through an active subject assignment.")

    @action(detail=False, methods=["post"], url_path="sync-day")
    def sync_day(self, request):
        raw_date = request.data.get("lesson_date")
        if raw_date:
            try:
                lesson_date = date.fromisoformat(raw_date)
            except (TypeError, ValueError):
                raise ValidationError({"lesson_date": "Use YYYY-MM-DD format."})
        else:
            lesson_date = timezone.localdate()

        weekday = weekday_for(lesson_date)
        if weekday is None:
            return Response({"created": 0, "lesson_date": lesson_date, "lessons": []})

        school_id = school_id_for(request.user)
        entries = TimetableEntry.objects.select_related(
            "timetable__term",
            "teacher_subject__teacher__user",
        ).filter(
            timetable__status=TimetableStatus.PUBLISHED,
            timetable__effective_from__lte=lesson_date,
            timetable__term__start_date__lte=lesson_date,
            timetable__term__end_date__gte=lesson_date,
            weekday=weekday,
            classroom__is_active=True,
            teacher_subject__is_active=True,
            teacher_subject__start_date__lte=lesson_date,
        ).filter(
            Q(timetable__effective_to__isnull=True) | Q(timetable__effective_to__gte=lesson_date),
            Q(teacher_subject__end_date__isnull=True) | Q(teacher_subject__end_date__gte=lesson_date),
        )

        if is_platform_admin(request.user):
            requested_school = request.data.get("school")
            if requested_school:
                entries = entries.filter(timetable__school_id=requested_school)
        elif school_id:
            entries = entries.filter(timetable__school_id=school_id)
            if not is_admin(request.user):
                teacher = getattr(request.user, "teacher_profile", None)
                if teacher is None:
                    raise PermissionDenied("A teacher or administrator account is required to sync lessons.")
                entries = entries.filter(teacher_subject__teacher=teacher)
        else:
            raise PermissionDenied("Your account is not associated with a school.")

        # Materialise the small, already school/date-scoped timetable slice once.
        # The previous get_or_create loop issued a SELECT and often an INSERT for
        # every timetable entry (213 entries for STEMForge). A single existence
        # query plus bulk_create reduces that to a bounded number of DB round trips.
        entry_rows = list(entries)
        entry_ids = [entry.id for entry in entry_rows]
        existing_entry_ids = set(
            LessonSession.objects.filter(
                timetable_entry_id__in=entry_ids,
                lesson_date=lesson_date,
            ).values_list("timetable_entry_id", flat=True)
        )
        missing_entries = [
            entry for entry in entry_rows
            if entry.id not in existing_entry_ids
        ]

        with transaction.atomic():
            LessonSession.objects.bulk_create(
                [
                    LessonSession(
                        timetable_entry=entry,
                        lesson_date=lesson_date,
                        teacher=entry.teacher_subject.teacher.user,
                        status=LessonStatus.SCHEDULED,
                    )
                    for entry in missing_entries
                ],
                ignore_conflicts=True,
                batch_size=500,
            )

        lessons = self.get_queryset().filter(
            timetable_entry_id__in=entry_ids,
            lesson_date=lesson_date,
        ).order_by("timetable_entry__period__sequence")
        created_count = max(
            0,
            LessonSession.objects.filter(
                timetable_entry_id__in=[entry.id for entry in missing_entries],
                lesson_date=lesson_date,
            ).count() - len(existing_entry_ids),
        )
        return Response(
            {
                "created": created_count,
                "lesson_date": lesson_date,
                "lessons": self.get_serializer(lessons, many=True).data,
            }
        )

    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        lesson = self.get_object()
        self._require_assigned_teacher(lesson)
        if lesson.status != LessonStatus.SCHEDULED:
            raise ValidationError({"status": "Only scheduled lessons can be started."})

        lesson.status = LessonStatus.IN_PROGRESS
        lesson.started_at = timezone.now()
        lesson.ended_at = None
        lesson.save(update_fields=["status", "started_at", "ended_at", "updated_at"])
        return Response(self.get_serializer(lesson).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        lesson = self.get_object()
        self._require_assigned_teacher(lesson)
        if lesson.status != LessonStatus.IN_PROGRESS:
            raise ValidationError({"status": "Only lessons in progress can be completed."})

        lesson.status = LessonStatus.COMPLETED
        lesson.ended_at = timezone.now()
        if "remarks" in request.data:
            lesson.remarks = str(request.data.get("remarks") or "").strip()
        lesson.save(update_fields=["status", "ended_at", "remarks", "updated_at"])
        return Response(self.get_serializer(lesson).data, status=status.HTTP_200_OK)
