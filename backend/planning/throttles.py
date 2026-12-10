from rest_framework.throttling import UserRateThrottle


class PlanningWriteThrottle(UserRateThrottle):
    scope = 'planning_write'


class PushSubscribeThrottle(UserRateThrottle):
    scope = 'push_subscribe'


class HeartbeatThrottle(UserRateThrottle):
    scope = 'heartbeat'
