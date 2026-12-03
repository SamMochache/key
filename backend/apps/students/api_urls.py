from rest_framework.routers import DefaultRouter

from .views import StudentViewSet
from .behaviour_views import BehaviourRecordViewSet

router = DefaultRouter()
router.register("students", StudentViewSet, basename="student")
router.register("behaviour-records", BehaviourRecordViewSet, basename="behaviour-record")

urlpatterns = router.urls
