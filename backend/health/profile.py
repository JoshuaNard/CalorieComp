from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import GoogleAccount, UserProfile


class ProfileFields(serializers.Serializer):
    username = serializers.CharField(max_length=150, validators=[UnicodeUsernameValidator()], required=False)
    first_name = serializers.CharField(max_length=150, allow_blank=True, required=False)
    last_name = serializers.CharField(max_length=150, allow_blank=True, required=False)
    email = serializers.EmailField(max_length=254, allow_blank=True, required=False)
    birth_date = serializers.DateField(allow_null=True, required=False)
    height_cm = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal("1"), max_value=Decimal("300"), allow_null=True, required=False)
    weight_kg = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal("1"), max_value=Decimal("999"), allow_null=True, required=False)

    def validate_birth_date(self, value):
        if value is not None and value > timezone.localdate():
            raise serializers.ValidationError("Enter a date of birth in the past.")
        return value


def profile_data(user, profile, google_account):
    return {
        "username": user.username,
        "needs_username": bool(google_account and google_account.needs_username),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "birth_date": profile.birth_date if profile else None,
        "height_cm": float(profile.height_cm) if profile and profile.height_cm is not None else None,
        "weight_kg": float(profile.weight_kg) if profile and profile.weight_kg is not None else None,
    }


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def current_user(request):
    user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
    google_account = GoogleAccount.objects.select_for_update().filter(user=user).first()
    if request.method == "PATCH":
        serializer = ProfileFields(data=request.data)
        if not serializer.is_valid():
            field, errors = next(iter(serializer.errors.items()))
            return Response({"error": f"{field.replace('_', ' ').capitalize()}: {errors[0]}"}, status=400)

        values = serializer.validated_data
        account_fields = {key: values[key] for key in ("first_name", "last_name", "email") if key in values}
        username = values.get("username")
        if username is not None:
            if not google_account or not google_account.needs_username:
                return Response({"error": "Your username is already set."}, status=400)
            if get_user_model().objects.filter(username=username).exclude(pk=user.pk).exists():
                return Response({"error": "That username is already taken."}, status=409)
            account_fields["username"] = username
        for key, value in account_fields.items():
            setattr(user, key, value)
        if account_fields:
            try:
                with transaction.atomic():
                    user.save(update_fields=list(account_fields))
            except IntegrityError:
                return Response({"error": "That username is already taken."}, status=409)
        if username is not None:
            google_account.needs_username = False
            google_account.save(update_fields=["needs_username"])
        personal_fields = {key: values[key] for key in ("birth_date", "height_cm", "weight_kg") if key in values}
        if personal_fields:
            UserProfile.objects.update_or_create(user=user, defaults=personal_fields)

    return Response(profile_data(user, UserProfile.objects.filter(user=user).first(), google_account))
