from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from .roles import is_institution_access_allowed


class InstitutionAwareJWTAuthentication(JWTAuthentication):
    """Reject valid tokens belonging to accounts in suspended institutions."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, validated_token = result
        if not is_institution_access_allowed(user):
            raise AuthenticationFailed(
                "This institution is suspended or this account no longer has institution access."
            )
        return user, validated_token
