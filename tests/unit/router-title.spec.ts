// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { APP_TITLE, applyRouteTitle, routes } from '../../src/router';

describe('route document titles', () => {
  beforeEach(() => {
    document.title = APP_TITLE;
  });

  it('defines descriptive meta titles and updates document.title on navigation', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes,
    });
    router.afterEach((to) => {
      applyRouteTitle(to);
    });

    await router.push('/');
    await router.isReady();
    expect(document.title).toBe('Level selection - Lemmings TS');

    await router.push('/game/1?group=0&level=0');
    expect(document.title).toBe('Play level - Lemmings TS');

    await router.push('/unknown/path');
    expect(router.currentRoute.value.name).toBe('main');
    expect(document.title).toBe('Level selection - Lemmings TS');
  });

  it('falls back to the default app title when route metadata has no title', () => {
    applyRouteTitle({ meta: {} });
    expect(document.title).toBe(APP_TITLE);
  });
});
