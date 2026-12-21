import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import MainView from '@/views/main-view.vue';
import GameView from '@/views/game-view.vue';

export const APP_TITLE = 'Lemmings TS';

export const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    name: 'main',
    component: MainView,
    meta: { title: `Level selection - ${APP_TITLE}` }
  },
  {
    path: '/game/:gameType',
    name: 'game',
    component: GameView,
    meta: { title: `Play level - ${APP_TITLE}` }
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: { name: 'main' }
  }
]

export function applyRouteTitle(to: { meta?: { title?: unknown } }): void {
  if (typeof document === 'undefined') return;
  document.title = typeof to.meta?.title === 'string' && to.meta.title ? to.meta.title : APP_TITLE;
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

router.afterEach((to) => {
  applyRouteTitle(to);
})

export default router
