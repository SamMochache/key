from django.utils import timezone
from django.http import JsonResponse
from rest_framework import permissions, views
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.assessments.permissions import UserRole, get_user_role, get_user_school
from apps.enrollment.models import Enrollment
from apps.teachers.models import TeacherSubject
from .models.subject_teacher_feedback import SubjectTeacherFeedback


def _payload(item):
    assignment = item.teacher_subject
    return {
        "id": str(item.id), "enrollment": str(item.enrollment_id),
        "teacher_subject": str(assignment.id), "subject": assignment.subject.name,
        "teacher_name": assignment.teacher.user.full_name, "strengths": item.strengths,
        "areas_for_improvement": item.areas_for_improvement,
        "recommendations": item.recommendations, "status": item.status,
        "published_at": item.published_at,
    }


class SubjectTeacherFeedbackView(views.APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _scope(self, request):
        role = get_user_role(request.user)
        if role not in {UserRole.ADMIN, UserRole.TEACHER}:
            raise PermissionDenied("Only teachers and administrators can manage subject feedback.")
        school = get_user_school(request.user)
        if school is None:
            raise PermissionDenied("Your institution could not be resolved.")
        return role, school

    def get(self, request):
        role, school = self._scope(request)
        student_id, year_id, term_id = (
            request.query_params.get("student"),
            request.query_params.get("academic_year"),
            request.query_params.get("term"),
        )
        if not student_id or not year_id or not term_id:
            return JsonResponse({"detail": "Student, academic year, and term are required."}, status=400)
        enrollment = Enrollment.objects.filter(
            student_id=student_id, academic_year_id=year_id, term_id=term_id,
            classroom__school_id=school.id,
        ).select_related("classroom").first()
        if enrollment is None:
            return JsonResponse({"detail": "Enrollment not found for this institution and period."}, status=404)

        assignments = TeacherSubject.objects.filter(
            classroom_id=enrollment.classroom_id, academic_year_id=year_id,
            term_id=term_id, is_active=True, teacher__school_id=school.id,
        ).select_related("subject", "teacher__user")
        if role == UserRole.TEACHER:
            teacher = getattr(request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            assignments = assignments.filter(teacher_id=teacher.id)
        feedback = SubjectTeacherFeedback.objects.filter(
            enrollment=enrollment, teacher_subject__in=assignments,
        ).select_related("teacher_subject__subject", "teacher_subject__teacher__user")
        return JsonResponse({
            "enrollment": str(enrollment.id),
            "assignments": [{
                "id": str(item.id), "subject": item.subject.name,
                "teacher_name": item.teacher.user.full_name,
            } for item in assignments],
            "results": [_payload(item) for item in feedback],
        })

    def post(self, request):
        role, school = self._scope(request)
        enrollment = Enrollment.objects.filter(
            id=request.data.get("enrollment"), classroom__school_id=school.id,
        ).select_related("classroom").first()
        if enrollment is None:
            raise ValidationError({"enrollment": "Select a valid enrollment in your institution."})
        assignment = TeacherSubject.objects.filter(
            id=request.data.get("teacher_subject"), classroom_id=enrollment.classroom_id,
            academic_year_id=enrollment.academic_year_id, term_id=enrollment.term_id,
            is_active=True, teacher__school_id=school.id,
        ).select_related("subject", "teacher__user").first()
        if assignment is None:
            raise ValidationError({"teacher_subject": "This subject is not assigned to the selected class and period."})
        teacher = getattr(request.user, "teacher_profile", None) if role == UserRole.TEACHER else assignment.teacher
        if role == UserRole.TEACHER and (teacher is None or assignment.teacher_id != teacher.id):
            raise PermissionDenied("You can only write feedback for your own subject assignments.")

        status = request.data.get("status", SubjectTeacherFeedback.Status.DRAFT)
        if status not in SubjectTeacherFeedback.Status.values:
            raise ValidationError({"status": "Choose Draft or Published."})
        item, _ = SubjectTeacherFeedback.objects.get_or_create(
            enrollment=enrollment, teacher_subject=assignment, defaults={"teacher": teacher},
        )
        item.teacher = teacher
        item.strengths = str(request.data.get("strengths", ""))[:10000]
        item.areas_for_improvement = str(request.data.get("areas_for_improvement", ""))[:10000]
        item.recommendations = str(request.data.get("recommendations", ""))[:10000]
        item.status = status
        item.published_at = timezone.now() if status == SubjectTeacherFeedback.Status.PUBLISHED else None
        item.save()
        item = SubjectTeacherFeedback.objects.select_related(
            "teacher_subject__subject", "teacher_subject__teacher__user"
        ).get(pk=item.pk)
        return JsonResponse(_payload(item), status=201)
