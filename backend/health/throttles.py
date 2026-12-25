from rest_framework.throttling import AnonRateThrottle, SimpleRateThrottle, UserRateThrottle


class LoginThrottle(SimpleRateThrottle):
    """Limit password attempts per account, so a guesser can't work through one user's password.

    Keyed on the username rather than the client address, so friends sharing one network
    can't lock each other out.
    """

    scope = "login"

    def get_cache_key(self, request, view):
        username = request.data.get("username") if hasattr(request, "data") else None
        if not isinstance(username, str) or not username.strip():
            return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}
        return self.cache_format % {"scope": self.scope, "ident": username.strip().lower()}


class SignupThrottle(AnonRateThrottle):
    """Limit account creation and Google sign-in starts per client address."""

    scope = "signup"


class PasswordThrottle(UserRateThrottle):
    """Limit password changes per signed-in account, so a stolen session can't guess the current one."""

    scope = "password"
