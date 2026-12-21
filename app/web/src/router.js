import { h } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import AuthView from './auth/AuthView.vue';

// Placeholder until F2 implements the trip list.
const TripListPlaceholder = {
  name: 'TripListPlaceholder',
  render: () => h('h1', 'Trip list'),
};

export function createAppRouter(history = createWebHistory()) {
  return createRouter({
    history,
    routes: [
      { path: '/register', name: 'register', component: AuthView, props: { mode: 'register' } },
      { path: '/login', name: 'login', component: AuthView, props: { mode: 'login' } },
      { path: '/trips', name: 'trips', component: TripListPlaceholder },
    ],
  });
}
