from django.contrib.staticfiles import finders
from django.test import SimpleTestCase
from django.urls import reverse

from apps.new_main.projects_config import get_projects


class GymProgressTests(SimpleTestCase):
    def test_every_route_renders_the_app(self):
        for name in ('gym-progress', 'gym-progress-app', 'gym-progress-details'):
            response = self.client.get(reverse(name))
            self.assertContains(response, 'id="gp-plan"', msg_prefix=name)
            self.assertContains(response, 'id="gp-body-map"', msg_prefix=name)
            self.assertContains(response, 'id="gp-set-form"', msg_prefix=name)
            self.assertContains(response, 'gym_progress/js/main.js', msg_prefix=name)

    def test_scripts_and_styles_are_found(self):
        for path in ('js/main.js', 'js/model.js', 'js/plan.js', 'js/muscles.js', 'js/bodymap.js', 'js/animate.js', 'js/body.js', 'js/mesh.js', 'js/stage.js', 'js/vec.js', 'js/figure.js', 'js/moves.js', 'js/chart.js', 'js/storage.js', 'css/gym_progress.css'):
            self.assertIsNotNone(finders.find(f'gym_progress/{path}'), msg=path)

    def test_listed_on_the_projects_page(self):
        self.assertIn('gym-progress', [p['slug'] for p in get_projects()])
