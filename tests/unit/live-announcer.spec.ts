// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createMemoryHistory } from 'vue-router';
import LiveAnnouncer from '../../src/components/live-announcer.vue';
import { createAppRouter } from '../../src/router';
import {
    alertMessage,
    announceAlert,
    announceStatus,
    clearAlert,
    clearAnnouncements,
    clearStatus,
    statusMessage,
} from '../../src/live-announcer';

describe('shared live-region announcer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        clearAnnouncements();
    });

    afterEach(() => {
        clearAnnouncements();
        vi.useRealTimers();
    });

    it('renders persistent polite status and assertive alert live regions with plain text only', async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const app = createApp(LiveAnnouncer);
        app.mount(container);
        try {
            const polite = container.querySelector('[role="status"]');
            const assertive = container.querySelector('[role="alert"]');
            expect(polite).not.toBeNull();
            expect(assertive).not.toBeNull();
            expect(polite!.getAttribute('aria-live')).toBe('polite');
            expect(polite!.getAttribute('aria-atomic')).toBe('true');
            expect(assertive!.getAttribute('aria-live')).toBe('assertive');
            expect(assertive!.getAttribute('aria-atomic')).toBe('true');
            expect(polite!.textContent).toBe('');
            expect(assertive!.textContent).toBe('');

            announceStatus('Release rate 55');
            expect(polite!.textContent).toBe('');
            vi.advanceTimersByTime(32);
            await nextTick();
            expect(polite!.textContent).toBe('Release rate 55');
            expect(polite!.children.length).toBe(0);

            announceAlert('Could not load this level.');
            vi.advanceTimersByTime(32);
            await nextTick();
            expect(assertive!.textContent).toBe('Could not load this level.');
            expect(assertive!.children.length).toBe(0);
        } finally {
            app.unmount();
            container.remove();
        }
    });

    it('clears and re-inserts identical messages on the next frame so repeated actions fire events', async () => {
        announceStatus('Moved view right');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Moved view right');

        // Repeating the identical message clears immediately, then re-applies on next frame.
        announceStatus('Moved view right');
        expect(statusMessage.value).toBe('');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Moved view right');
    });

    it('debounces rapid control updates so only the latest value is announced', async () => {
        announceStatus('Release rate 51', { debounceMs: 180 });
        vi.advanceTimersByTime(80);
        announceStatus('Release rate 52', { debounceMs: 180 });
        vi.advanceTimersByTime(80);
        announceStatus('Release rate 53', { debounceMs: 180 });
        expect(statusMessage.value).toBe('');

        vi.advanceTimersByTime(179);
        expect(statusMessage.value).toBe('');

        vi.advanceTimersByTime(40);
        await nextTick();
        expect(statusMessage.value).toBe('Release rate 53');
    });

    it('cancels a pending debounced status when an immediate status arrives', async () => {
        announceStatus('Zoom 150%', { debounceMs: 180 });
        vi.advanceTimersByTime(50);
        announceStatus('Level complete! You saved 100%.');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Level complete! You saved 100%.');

        vi.advanceTimersByTime(250);
        await nextTick();
        expect(statusMessage.value).toBe('Level complete! You saved 100%.');
    });

    it('supports targeted clearing of status and alert channels', async () => {
        announceAlert('Nuke armed. Press Nuke again to confirm.');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(alertMessage.value).toBe('Nuke armed. Press Nuke again to confirm.');

        clearAlert('Different message');
        expect(alertMessage.value).toBe('Nuke armed. Press Nuke again to confirm.');

        clearAlert('Nuke armed. Press Nuke again to confirm.');
        expect(alertMessage.value).toBe('');

        announceStatus('Zoom 125%');
        vi.advanceTimersByTime(32);
        await nextTick();
        clearStatus();
        expect(statusMessage.value).toBe('');
    });

    it('cancels a pending alert or status when cleared before the next frame', async () => {
        announceAlert('Nuke armed.');
        expect(alertMessage.value).toBe('');

        // Clearing an unrelated message must not cancel the pending alert.
        clearAlert('Different alert');
        clearAlert('Nuke armed.');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(alertMessage.value).toBe('');

        // Verify a non-matching clear does allow the pending alert to flush.
        announceAlert('Nuke armed.');
        clearAlert('Different alert');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(alertMessage.value).toBe('Nuke armed.');

        // Same pre-frame cancellation for polite status messages.
        announceStatus('Getting the level ready…');
        clearStatus('Getting the level ready…');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('');
    });

    it('cancels a pending debounced status without erasing an unrelated displayed status', async () => {
        announceStatus('Level complete!');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Level complete!');

        // Queue a debounced update and cancel it before the timer fires.
        announceStatus('Zoom 150%', { debounceMs: 180 });
        clearStatus('Zoom 150%');
        vi.advanceTimersByTime(250);
        await nextTick();
        expect(statusMessage.value).toBe('Level complete!');

        // Clearing the displayed status must not cancel an unrelated pending debounced status.
        announceStatus('Zoom 175%', { debounceMs: 180 });
        clearStatus('Level complete!');
        expect(statusMessage.value).toBe('');
        vi.advanceTimersByTime(250);
        await nextTick();
        expect(statusMessage.value).toBe('Zoom 175%');
    });

    it('clears queued and displayed announcements when navigating between routes', async () => {
        const router = createAppRouter(createMemoryHistory());
        await router.push('/game/1?group=0&level=0');
        await router.isReady();

        // Queue both a next-frame alert and a debounced status, then navigate away before either flushes.
        announceAlert('Nuke armed.');
        announceStatus('Zoom 150%', { debounceMs: 180 });
        await router.push('/');

        vi.advanceTimersByTime(250);
        await nextTick();
        expect(alertMessage.value).toBe('');
        expect(statusMessage.value).toBe('');

        // Also clear already-displayed messages on cross-route navigation.
        announceStatus('Progress backup downloaded.');
        announceAlert('Could not load this level.');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Progress backup downloaded.');
        expect(alertMessage.value).toBe('Could not load this level.');

        await router.push('/game/1?group=0&level=0');
        expect(statusMessage.value).toBe('');
        expect(alertMessage.value).toBe('');

        // Same-route query updates (e.g. changing levels within GameView) do not wipe queued level messages.
        announceStatus('Loaded Fun level 2 of 30: Only floaters can survive this');
        await router.replace('/game/1?group=0&level=1');
        vi.advanceTimersByTime(32);
        await nextTick();
        expect(statusMessage.value).toBe('Loaded Fun level 2 of 30: Only floaters can survive this');
    });
});
