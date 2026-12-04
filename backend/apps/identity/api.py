from django.contrib.auth import get_user_model, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import permissions, status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.platform_admin.audit import record_audit_event

from .roles import get_user_role, get_user_school, is_platform_admin


class CurrentUserView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _data(self, request):
        user = request.user
        photo_url = None
        if user.profile_photo:
            try:
                photo_url = request.build_absolute_uri(user.profile_photo.url)
            except ValueError:
                photo_url = None

        data = {
            "id": str(user.id),
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "full_name": user.full_name,
            "initials": user.initials,
            "profile_photo": photo_url,
            "phone_number": user.phone_number,
            "preferred_language": user.preferred_language,
            "timezone": user.timezone,
            "status": user.status,
        }
        role = get_user_role(user)
        data["role"] = role
        school = get_user_school(user)
        if school is not None:
            data["school_id"] = str(school.id)
        elif is_platform_admin(user):
            data["platform_admin"] = True
        return data

    def get(self, request):
        return Response(self._data(request))

    def patch(self, request):
        user = request.user
        allowed = {"first_name", "last_name", "phone_number", "preferred_language", "timezone"}
        unknown = set(request.data.keys()) - allowed
        if unknown:
            return Response(
                {"detail": f"These fields cannot be changed here: {', '.join(sorted(unknown))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        changed = allowed.intersection(request.data.keys())
        for field in changed:
            value = request.data[field]
            if not isinstance(value, str):
                return Response({field: "This field must be a string."}, status=status.HTTP_400_BAD_REQUEST)
            setattr(user, field, value.strip())
        if changed:
            user.save(update_fields=list(changed))
        return Response(self._data(request))


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        current_password = request.data.get("current_password")
        new_password = request.data.get("new_password")
        confirm_password = request.data.get("confirm_password")

        if not all(isinstance(value, str) and value for value in (current_password, new_password, confirm_password)):
            return Response(
                {"detail": "Current password, new password, and confirmation are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not request.user.check_password(current_password):
            return Response({"current_password": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        if new_password != confirm_password:
            return Response({"confirm_password": "Passwords do not match."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(new_password, request.user)
        except DjangoValidationError as exc:
            return Response({"new_password": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

        request.user.set_password(new_password)
        request.user.save(update_fields=["password"])
        for outstanding in OutstandingToken.objects.filter(user=request.user):
            BlacklistedToken.objects.get_or_create(token=outstanding)
        record_audit_event(
            actor=request.user,
            action="PASSWORD_CHANGED",
            resource_type="user",
            resource_id=str(request.user.id),
            metadata={"outcome": "success"},
            request=request,
        )
        update_session_auth_hash(request, request.user)
        return Response({"detail": "Password changed successfully."})



class AuditedTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        request = self.context.get("request")
        try:
            data = super().validate(attrs)
        except AuthenticationFailed:
            record_audit_event(
                action="AUTH_LOGIN_FAILED",
                resource_type="authentication",
                metadata={"outcome": "failure", "reason_code": "invalid_credentials"},
                request=request,
            )
            raise

        record_audit_event(
            actor=self.user,
            action="AUTH_LOGIN_SUCCESS",
            resource_type="authentication",
            resource_id=str(self.user.id),
            metadata={"outcome": "success"},
            request=request,
        )
        return data


class AuditedTokenObtainPairView(TokenObtainPairView):
    serializer_class = AuditedTokenObtainPairSerializer


class LogoutView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        raw_refresh = request.data.get("refresh")
        if not isinstance(raw_refresh, str) or not raw_refresh:
            return Response(
                {"refresh": "A refresh token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            refresh = RefreshToken(raw_refresh)
        except TokenError:
            return Response(
                {"refresh": "The refresh token is invalid or expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        token_user_id = str(refresh.get("user_id", ""))
        if request.user.is_authenticated and token_user_id != str(request.user.id):
            return Response(
                {"detail": "You can only revoke a refresh token issued to your own account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        refresh.blacklist()
        actor = get_user_model().objects.filter(pk=token_user_id).first()
        record_audit_event(
            actor=actor,
            action="AUTH_LOGOUT",
            resource_type="authentication",
            resource_id=str(request.user.id),
            metadata={"outcome": "success"},
            request=request,
        )
        return Response(status=status.HTTP_205_RESET_CONTENT)
