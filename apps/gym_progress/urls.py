from django.urls import path

from .views import index_view, details_view, app_view


urlpatterns = [
    path('', index_view, name='gym-progress'),
    path('details', details_view, name='gym-progress-details'),
    path('app', app_view, name='gym-progress-app'),
]
