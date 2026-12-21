import { createRouter, createWebHistory, type RouteRecordRaw, type RouterHistory } from 'vue-router'
import MainView from '@/views/main-view.vue';
import GameView from '@/views/game-view.vue';
import { clearAnnouncements } from '@/live-announcer';

const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    name: 'main',
    component: MainView
  },
  {
    path: '/game/:gameType',
    name: 'game',
    component: GameView
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: { name: 'main' }
  }
]

export function createAppRouter(history: RouterHistory = createWebHistory(import.meta.env.BASE_URL)) {
  const router = createRouter({
    history,
    routes
  })

  router.beforeEach((to, from) => {
    if (from.matched.length > 0 && to.path !== from.path) {
      clearAnnouncements()
    }
  })

  return router
}

const router = createAppRouter()

export default router
