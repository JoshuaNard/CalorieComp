from django.db.models import Q

from .models import Friendship


def accepted_friends(user):
    friendships = Friendship.objects.filter(status=Friendship.Status.ACCEPTED).filter(
        Q(requester=user) | Q(recipient=user)
    ).select_related("requester", "recipient")
    friends = {}
    for friendship in friendships:
        friend = friendship.recipient if friendship.requester_id == user.pk else friendship.requester
        friends[friend.pk] = friend
    return friends
