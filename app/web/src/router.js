import { createRouter, createWebHistory } from 'vue-router';
import AuthView from './auth/AuthView.vue';
import TripList from './views/TripList.vue';
import TripDetail from './views/TripDetail.vue';

export function createAppRouter(history = createWebHistory()) {
  return createRouter({
    history,
    routes: [
      { path: '/register', name: 'register', component: AuthView, props: { mode: 'register' } },
      { path: '/login', name: 'login', component: AuthView, props: { mode: 'login' } },
      { path: '/trips', name: 'trips', component: TripList },
      {
        path: '/trips/:tripId',
        name: 'trip-detail',
        component: TripDetail,
        props: true,
      },
    ],
  });
}
