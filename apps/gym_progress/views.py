from django.shortcuts import render


def index_view(request):
    return render(request, 'gym_progress/index.html')


def details_view(request):
    return render(request, 'gym_progress/index.html', context={'anchor': 'details'})


def app_view(request):
    return render(request, 'gym_progress/index.html', context={'anchor': 'app'})
