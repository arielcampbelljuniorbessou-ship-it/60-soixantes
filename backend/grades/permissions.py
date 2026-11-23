from rest_framework.permissions import BasePermission


class IsStudentOwner(BasePermission):
    message = 'Vous ne pouvez accéder qu’à vos propres notes.'

    def has_object_permission(self, request, view, obj):
        return obj.student_id == request.user.id
