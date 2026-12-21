// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import MainView from '../../src/views/main-view.vue';
import { readGameMode, readGameModePreference, writeGameMode } from '../../src/game/game-mode';
import { clearAnnouncements, statusMessage } from '../../src/live-announcer';

const mock = vi.hoisted(() => ({
  bundled: vi.fn(async (): Promise<'imported' | 'existing' | 'absent'> => 'absent'),
  allowWindowsOnReload: vi.fn(async (_shouldAllow?: () => boolean) => undefined),
  hasFiles: vi.fn(async () => false),
  importFiles: vi.fn(async () => undefined),
  clearFiles: vi.fn(async () => undefined),
  hasWindowsGame: vi.fn(async () => false),
  hasStandaloneGraphics: vi.fn(async () => false),
  importWindowsGame: vi.fn(async (_files: readonly File[]) => undefined),
  clearWindowsGame: vi.fn(async () => undefined),
  bundledWindowsGame: vi.fn(async (): Promise<'existing' | 'imported' | 'absent' | undefined> => undefined),
  bundledVoices: vi.fn(async (): Promise<'existing' | 'imported' | 'absent' | undefined> => undefined),
  hasVoices: vi.fn(async () => false),
  hasAudio: vi.fn(async () => false),
  hasGraphics: vi.fn(async () => false),
  importVoices: vi.fn(async (_files: readonly File[]) => undefined),
  clearVoices: vi.fn(async () => undefined),
  bundledGraphics: vi.fn(async (): Promise<'existing' | 'imported' | 'absent' | undefined> => undefined),
  importGraphics: vi.fn(async (_files: readonly File[]) => undefined),
  clearGraphics: vi.fn(async () => undefined),
  homeArtwork: vi.fn(async (): Promise<unknown> => null),
  windowsHomeArtwork: vi.fn(async (): Promise<unknown> => null),
  paintArtwork: vi.fn(() => true),
}));

vi.mock('@/game/resources/file/bundled-game-import', () => ({ importBundledLemmingsFiles: mock.bundled }));
vi.mock('@/game/resources/file/bundled-voice-import', () => ({ importBundledWindowsVoices: mock.bundledVoices }));
vi.mock('@/game/resources/file/bundled-graphics-import', () => ({ importBundledWindowsGraphics: mock.bundledGraphics }));
vi.mock('@/game/resources/file/bundled-windows-game-import', () => ({ importBundledWindowsGame: mock.bundledWindowsGame }));
vi.mock('@/game/resources/file/windows-game-store', () => ({ hasWindowsGame: mock.hasWindowsGame, importWindowsGame: mock.importWindowsGame, clearWindowsGame: mock.clearWindowsGame }));
vi.mock('@/game/resources/file/windows-graphics-store', () => ({ hasWindowsGraphics: mock.hasGraphics, hasStandaloneWindowsGraphics: mock.hasStandaloneGraphics, importWindowsGraphics: mock.importGraphics, clearWindowsGraphics: mock.clearGraphics }));
vi.mock('@/game/resources/file/game-file-store', () => ({ hasLemmingsFiles: mock.hasFiles, clearLemmingsFiles: mock.clearFiles, importLemmingsFiles: mock.importFiles, hasWindowsVoiceFiles: mock.hasVoices, hasWindowsAudioFiles: mock.hasAudio, importWindowsVoiceFiles: mock.importVoices, clearWindowsVoiceFiles: mock.clearVoices }));
vi.mock('@/game/resources/file/windows-file-import', () => ({
  allowBundledWindowsOnReload: mock.allowWindowsOnReload,
  importWindowsFiles: async (files: readonly File[]) => {
    await mock.importVoices(files);
    const complete = files.some(file => /\.iso$/i.test(file.name));
    if (complete) { await mock.importGraphics(files); await mock.importWindowsGame(files); }
    return { audio: true, graphics: complete, game: complete };
  },
  clearWindowsFiles: async () => { await mock.clearVoices(); await mock.clearGraphics(); await mock.clearWindowsGame(); },
}));
vi.mock('@/game/game-factory', () => ({ GameFactory: vi.fn(function () {
  return { getConfig: async () => ({ level: { groups: ['Fun'], getGroupLength: () => 30 } }) };
}) }));
vi.mock('@/game/resources/home-artwork', () => ({ loadHomeArtwork: mock.homeArtwork, loadWindowsHomeArtwork: mock.windowsHomeArtwork, paintHomeArtwork: mock.paintArtwork }));
vi.mock('@/offline-readiness', async () => {
  const { ref } = await import('vue');
  return { offlineReadiness: ref('ready') };
});

async function mount() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const app = createApp(MainView);
  app.component('RouterLink', defineComponent({ setup: (_props, { slots }) => () => h('a', slots.default?.()) }));
  app.mount(container);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await nextTick();
  return { container, unmount: () => { app.unmount(); container.remove(); } };
}

describe('home setup', () => {
  beforeEach(() => {
    clearAnnouncements();
    localStorage.clear();
    mock.bundled.mockReset().mockResolvedValue('absent');
    mock.allowWindowsOnReload.mockReset().mockResolvedValue(undefined);
    mock.hasFiles.mockReset().mockResolvedValue(false);
    mock.importFiles.mockReset().mockResolvedValue(undefined);
    mock.clearFiles.mockReset().mockResolvedValue(undefined);
    mock.hasWindowsGame.mockReset().mockResolvedValue(false);
    mock.hasStandaloneGraphics.mockReset().mockResolvedValue(false);
    mock.importWindowsGame.mockReset().mockResolvedValue(undefined);
    mock.clearWindowsGame.mockReset().mockResolvedValue(undefined);
    mock.bundledWindowsGame.mockReset().mockResolvedValue(undefined);
    mock.bundledVoices.mockReset().mockResolvedValue(undefined);
    mock.hasVoices.mockReset().mockResolvedValue(false);
    mock.hasAudio.mockReset().mockResolvedValue(false);
    mock.hasGraphics.mockReset().mockResolvedValue(false);
    mock.importVoices.mockReset().mockResolvedValue(undefined);
    mock.clearVoices.mockReset().mockResolvedValue(undefined);
    mock.bundledGraphics.mockReset().mockResolvedValue(undefined);
    mock.importGraphics.mockReset().mockResolvedValue(undefined);
    mock.clearGraphics.mockReset().mockResolvedValue(undefined);
    mock.homeArtwork.mockReset().mockResolvedValue(null);
    mock.windowsHomeArtwork.mockReset().mockResolvedValue(null);
    mock.paintArtwork.mockReset().mockReturnValue(true);
  });

  it('repaints DOS title art after replacing an already-ready installation', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.homeArtwork.mockResolvedValue({ logo: {}, background: {} });
    const view = await mount();
    try {
      await vi.waitFor(() => expect(mock.homeArtwork).toHaveBeenCalled());
      const before = mock.homeArtwork.mock.calls.length;
      const input = view.container.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { configurable: true, value: [new File(['data'], 'MAIN.DAT')] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => expect(mock.homeArtwork.mock.calls.length).toBeGreaterThan(before));
    } finally { view.unmount(); }
  });

  it('falls back to Windows title artwork when DOS artwork is unavailable', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasGraphics.mockResolvedValue(true);
    mock.windowsHomeArtwork.mockResolvedValue({});
    const view = await mount();
    try {
      await vi.waitFor(() => expect(mock.windowsHomeArtwork).toHaveBeenCalled());
      await vi.waitFor(() => expect(view.container.querySelector('[data-home-logo]')?.classList.contains('windows-logo')).toBe(true));
    } finally { view.unmount(); }
  });

  it('shows Windows setup failure and allows retry even when DOS is playable', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.bundledWindowsGame.mockRejectedValueOnce(new Error('network interrupted'));
    const view = await mount();
    try {
      await vi.waitFor(() => expect(view.container.textContent).toContain('Windows files could not be set up automatically.'));
      const retry = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Retry Windows setup')!;
      retry.click();
      await vi.waitFor(() => expect(mock.bundledWindowsGame).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => expect(view.container.textContent).not.toContain('Windows files could not be set up automatically.'));
    } finally { view.unmount(); }
  });

  it('retries an initially failed storage reset without repeating a successful reset', async () => {
    mock.allowWindowsOnReload.mockRejectedValueOnce(new Error('storage temporarily blocked'));
    const view = await mount();
    try {
      await vi.waitFor(() => expect(view.container.textContent).toContain('Windows files could not be set up automatically.'));
      const retry = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Retry Windows setup')!;
      retry.click();
      await vi.waitFor(() => expect(mock.allowWindowsOnReload).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => expect(view.container.textContent).not.toContain('Windows files could not be set up automatically.'));
      expect(mock.bundledWindowsGame).toHaveBeenCalledOnce();
    } finally { view.unmount(); }
  });

  it('starts Windows setup without waiting for the DOS bundle', async () => {
    let finish!: (value: 'absent') => void;
    mock.bundled.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const view = await mount();
    try {
      await vi.waitFor(() => expect(mock.bundledWindowsGame).toHaveBeenCalledOnce());
    } finally { finish('absent'); view.unmount(); }
  });

  it('reports an incomplete deployment bundle but treats three absent bundles as normal', async () => {
    mock.bundledVoices.mockResolvedValue('imported');
    mock.bundledGraphics.mockResolvedValue('absent');
    mock.bundledWindowsGame.mockResolvedValue('absent');
    const partial = await mount();
    await vi.waitFor(() => expect(partial.container.textContent).toContain('Windows files could not be set up automatically.'));
    partial.unmount();
    mock.bundledVoices.mockResolvedValue('absent');
    const absent = await mount();
    try { await vi.waitFor(() => expect(absent.container.textContent).not.toContain('Checking for Windows files on this installation…'));
      expect(absent.container.textContent).not.toContain('Windows files could not be set up automatically.');
    } finally { absent.unmount(); }
  });

  it('offers manual import when a deployment has no game files', async () => {
    const view = await mount();
    const primary = view.container.querySelector<HTMLButtonElement>('button.primary-button')!;
    const windowsInput = view.container.querySelector<HTMLInputElement>('input[accept*=".iso"]')!;
    const dosInput = view.container.querySelector<HTMLInputElement>('input[type=file]')!;
    const openWindows = vi.spyOn(windowsInput, 'click');
    const openDos = vi.spyOn(dosInput, 'click');
    expect(primary.textContent).toBe('Add Windows ISO');
    primary.click();
    expect(openWindows).toHaveBeenCalledOnce();
    expect(openDos).not.toHaveBeenCalled();
    expect(view.container.querySelector<HTMLAnchorElement>('a[href="#dos-title"]')).not.toBeNull();
    const dosButton = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Add DOS files')!;
    dosButton.click();
    expect(openDos).toHaveBeenCalledOnce();
    expect(view.container.textContent).not.toContain('Game files added to this device.');
    view.unmount();
  });

  it('suggests the next Windows level for existing completion data without changing DOS progress', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasVoices.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasGraphics.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    localStorage.setItem('lemmings.windows-last-level.v1', JSON.stringify({ gameType: 1, groupIndex: 0, levelIndex: 10 }));
    localStorage.setItem('lemmings.windows-progress.v1', JSON.stringify([{ gameType: 1, groupIndex: 0, levelIndex: 10, bestSavedPercent: 98 }]));
    localStorage.setItem('lemmings.last-level.v1', JSON.stringify({ gameType: 1, groupIndex: 0, levelIndex: 3 }));
    const view = await mount();
    try {
      await vi.waitFor(() => expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')?.value).toBe('windows'));
      await vi.waitFor(() => expect(view.container.querySelectorAll<HTMLSelectElement>('.level-picker select')[1]?.value).toBe('11'));
      expect(JSON.parse(localStorage.getItem('lemmings.last-level.v1')!).levelIndex).toBe(3);
    } finally { view.unmount(); }
  });

  it('keeps Windows-only play available when browser preferences cannot be saved', async () => {
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    const view = await mount();
    try {
      expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('windows');
      expect(view.container.querySelector('a.primary-button')).not.toBeNull();
      expect(view.container.querySelector('.level-picker')).not.toBeNull();
      expect(view.container.textContent).toContain('Game mode changed for this visit, but this browser could not save your preference.');
      // The game view reads this function when navigating from the home screen.
      expect(readGameMode()).toBe('windows');
      expect(readGameModePreference()).toBeNull();
    } finally { view.unmount(); spy.mockRestore(); writeGameMode('dos'); }
  });

  it('uses an unsaved manual choice for play and retains it when returning home', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    let view = await mount();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      const select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
      select.value = 'dos';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await nextTick();
      expect(select.value).toBe('dos');
      expect(readGameMode()).toBe('dos');
      expect(readGameModePreference()).toBe('dos');
      expect(view.container.textContent).toContain('could not save your preference');
      view.unmount();
      view = await mount();
      expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('dos');
      expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    } finally { view.unmount(); spy.mockRestore(); writeGameMode('dos'); }
  });

  it('offers play when deployment files were successfully installed locally', async () => {
    mock.bundled.mockResolvedValue('imported');
    mock.hasFiles.mockResolvedValue(true);
    const view = await mount();
    expect(view.container.textContent).toContain('Game files added to this device. You’re ready to play!');
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).not.toContain('Add DOS files');
    view.unmount();
  });

  it('allows the player to add and remove optional Windows voices', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.importVoices.mockImplementation(async () => { mock.hasVoices.mockResolvedValue(true); });
    mock.clearVoices.mockImplementation(async () => { mock.hasVoices.mockResolvedValue(false); });
    const view = await mount();
    expect(view.container.textContent).toContain('Add Windows files');
    const input = view.container.querySelector<HTMLInputElement>('input[accept^=".wav"]')!;
    const files = [new File(['one'], 'LETSGO.WAV'), new File(['two'], 'OHNO.WAV'), new File(['three'], 'YIPPEE.WAV')];
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await nextTick();
    expect(mock.importVoices).toHaveBeenCalledWith(files);
    const remove = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Remove Windows files')!;
    remove.click();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await nextTick();
    expect(mock.clearVoices).toHaveBeenCalledOnce();
    expect(view.container.textContent).toContain('Windows files removed from this browser.');
    expect(view.container.textContent).toContain('Add Windows files');
    view.unmount();
  });

  it('imports graphics as well when a Windows ISO is selected', async () => {
    mock.hasFiles.mockResolvedValue(true);
    const view = await mount();
    const input = view.container.querySelector<HTMLInputElement>('input[accept^=".wav"]')!;
    const files = [new File(['disc'], 'lemmings.iso')];
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 15; i++) await Promise.resolve();
    await nextTick();
    expect(mock.importVoices).toHaveBeenCalledWith(files);
    expect(mock.importGraphics).toHaveBeenCalledWith(files);
    expect(mock.importWindowsGame).toHaveBeenCalledWith(files);
    expect(view.container.textContent).toContain('Windows audio, graphics and level data added to this device.');
    view.unmount();
  });

  it('shows a failed Windows replacement without claiming partial success', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.importGraphics.mockRejectedValue(new Error('The graphics are damaged.'));
    const view = await mount();
    const input = view.container.querySelector<HTMLInputElement>('input[accept^=".wav"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['disc'], 'windows.iso')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(view.container.textContent).toContain('Your existing Windows files were not changed.'));
    expect(view.container.textContent).toContain('The graphics are damaged.');
    expect(view.container.textContent).not.toContain('added to this device.');
    view.unmount();
  });

  it('keeps game setup responsive when optional voice discovery is still pending', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.bundled.mockResolvedValue('imported');
    mock.bundledVoices.mockImplementation(() => new Promise(() => {}));
    const view = await mount();
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).toContain('Game files added to this device.');
    view.unmount();
  });

  it('only enables Windows with complete audio and graphics, and restores the chosen mode', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasVoices.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(false);
    mock.hasGraphics.mockResolvedValue(false);
    let view = await mount();
    let select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.value).toBe('dos');
    expect(select.querySelector<HTMLOptionElement>('option[value=windows]')!.disabled).toBe(true);
    view.unmount();
    mock.hasGraphics.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    view = await mount();
    select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.querySelector<HTMLOptionElement>('option[value=windows]')!.disabled).toBe(false);
    select.value = 'windows';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(localStorage.getItem('lemmings.game-mode.v1')).toBe('windows');
    view.unmount();
    view = await mount();
    select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.value).toBe('windows');
    view.unmount();
  });

  it('defaults to Windows when both editions become ready and keeps an explicit DOS choice', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    let view = await mount();
    let select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.value).toBe('windows');
    expect(localStorage.getItem('lemmings.game-mode.v1')).toBe('windows');
    select.value = 'dos';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(select.value).toBe('dos');
    view.unmount();
    view = await mount();
    select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.value).toBe('dos');
    view.unmount();
  });

  it('temporarily uses Windows when a saved DOS choice is unavailable, then restores DOS', async () => {
    localStorage.setItem('lemmings.game-mode.v1', 'dos');
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    let view = await mount();
    expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('windows');
    view.unmount();
    mock.hasFiles.mockResolvedValue(true);
    view = await mount();
    expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('dos');
    view.unmount();
  });

  it('temporarily uses DOS when a saved Windows choice is unavailable, then restores Windows', async () => {
    localStorage.setItem('lemmings.game-mode.v1', 'windows');
    mock.hasFiles.mockResolvedValue(true);
    let view = await mount();
    expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('dos');
    expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    view.unmount();
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    view = await mount();
    expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('windows');
    expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    view.unmount();
  });

  it('restores a saved Windows choice as soon as the missing Windows files are imported', async () => {
    localStorage.setItem('lemmings.game-mode.v1', 'windows');
    mock.hasFiles.mockResolvedValue(true);
    mock.importVoices.mockImplementation(async () => { mock.hasAudio.mockResolvedValue(true); });
    mock.importGraphics.mockImplementation(async () => { mock.hasStandaloneGraphics.mockResolvedValue(true); });
    mock.importWindowsGame.mockImplementation(async () => { mock.hasWindowsGame.mockResolvedValue(true); });
    const view = await mount();
    const mode = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(mode.value).toBe('dos');
    const input = view.container.querySelector<HTMLInputElement>('input[accept^=".wav"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['disc'], 'lemmings.iso')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await nextTick();
    expect(mode.value).toBe('windows');
    view.unmount();
  });

  it('enables Windows play with a complete ISO and no DOS data', async () => {
    mock.importVoices.mockImplementation(async () => { mock.hasVoices.mockResolvedValue(true); mock.hasAudio.mockResolvedValue(true); });
    mock.importGraphics.mockImplementation(async () => { mock.hasGraphics.mockResolvedValue(true); mock.hasStandaloneGraphics.mockResolvedValue(true); });
    mock.importWindowsGame.mockImplementation(async () => { mock.hasWindowsGame.mockResolvedValue(true); });
    const view = await mount();
    const input = view.container.querySelector<HTMLInputElement>('input[accept^=".wav"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['disc'], 'lemmings.iso')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await nextTick();
    const select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
    expect(select.value).toBe('windows');
    expect(select.querySelector<HTMLOptionElement>('option[value=dos]')!.disabled).toBe(true);
    expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    const addDos = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Add DOS files');
    expect(addDos).toBeDefined();
    expect(addDos!.disabled).toBe(false);
    expect(mock.importFiles).not.toHaveBeenCalled();
    view.unmount();
  });

  it('allows removal of Windows level data even without audio or graphics', async () => {
    mock.hasWindowsGame.mockResolvedValue(true);
    const view = await mount();
    const remove = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Remove Windows files');
    expect(remove).toBeDefined();
    remove!.click();
    await vi.waitFor(() => expect(mock.clearWindowsGame).toHaveBeenCalledOnce());
    expect(mock.clearFiles).not.toHaveBeenCalled();
    view.unmount();
  });

  it('removes Windows data without deleting DOS files', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasVoices.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasGraphics.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    mock.clearVoices.mockImplementation(async () => { mock.hasVoices.mockResolvedValue(false); mock.hasAudio.mockResolvedValue(false); });
    mock.clearGraphics.mockImplementation(async () => { mock.hasGraphics.mockResolvedValue(false); mock.hasStandaloneGraphics.mockResolvedValue(false); });
    mock.clearWindowsGame.mockImplementation(async () => { mock.hasWindowsGame.mockResolvedValue(false); });
    const view = await mount();
    const remove = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Remove Windows files')!;
    remove.click();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await nextTick();
    expect(mock.clearVoices).toHaveBeenCalledOnce();
    expect(mock.clearGraphics).toHaveBeenCalledOnce();
    expect(mock.clearWindowsGame).toHaveBeenCalledOnce();
    expect(mock.clearFiles).not.toHaveBeenCalled();
    expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    view.unmount();
  });

  it('removes DOS data without deleting a complete Windows installation', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasVoices.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasGraphics.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    mock.clearFiles.mockImplementation(async () => { mock.hasFiles.mockResolvedValue(false); });
    const view = await mount();
    const remove = Array.from(view.container.querySelectorAll('button')).find(button => button.textContent === 'Remove DOS files')!;
    remove.click();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await nextTick();
    expect(mock.clearFiles).toHaveBeenCalledOnce();
    expect(mock.clearVoices).not.toHaveBeenCalled();
    expect(mock.clearGraphics).not.toHaveBeenCalled();
    expect(mock.clearWindowsGame).not.toHaveBeenCalled();
    expect(view.container.querySelector<HTMLSelectElement>('.game-mode select')!.value).toBe('windows');
    expect(view.container.querySelector('a.primary-button')).not.toBeNull();
    view.unmount();
  });

  it('keeps existing local files without claiming they were just imported', async () => {
    mock.bundled.mockResolvedValue('existing');
    mock.hasFiles.mockResolvedValue(true);
    const view = await mount();
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).not.toContain('Game files added to this device.');
    view.unmount();
  });

  it('does not claim success if files are removed before readiness is checked', async () => {
    mock.bundled.mockResolvedValue('imported');
    mock.hasFiles.mockResolvedValue(false);
    const view = await mount();
    expect(view.container.textContent).toContain('Add DOS files');
    expect(view.container.textContent).not.toContain('Game files added to this device.');
    view.unmount();
  });

  it('offers manual import with an actionable message if automatic setup fails', async () => {
    mock.bundled.mockRejectedValue(new Error('Bundled files could not be validated. Please add your game files manually.'));
    const view = await mount();
    expect(view.container.textContent).toContain('Bundled files could not be validated. Please add your game files manually.');
    expect(view.container.textContent).toContain('Add DOS files');
    view.unmount();
  });

  it('allows manual import while auto discovery is pending and ignores its stale error', async () => {
    let rejectDiscovery!: (reason: Error) => void;
    mock.bundled.mockImplementation(() => new Promise((_resolve, reject) => { rejectDiscovery = reject; }));
    mock.importFiles.mockImplementation(async () => { mock.hasFiles.mockResolvedValue(true); });
    const view = await mount();
    const button = Array.from(view.container.querySelectorAll('button')).find(item => item.textContent?.includes('Add DOS files'))!;
    expect(button.disabled).toBe(false);
    expect(view.container.textContent).toContain('You can also add your own files now.');
    const input = view.container.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['sample'], 'main.dat')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await nextTick();
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).toContain('Game files added. You’re ready to play!');
    rejectDiscovery(new Error('Late discovery failed.'));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await nextTick();
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).not.toContain('Late discovery failed.');
    view.unmount();
  });

  it('refreshes readiness when automatic import finishes during backup restore', async () => {
    let finishDiscovery!: (result: 'imported') => void;
    mock.bundled.mockImplementation(() => new Promise(resolve => { finishDiscovery = resolve; }));
    const view = await mount();
    let finishBackup!: (text: string) => void;
    const input = view.container.querySelector<HTMLInputElement>('input[accept=".json,application/json"]')!;
    const file = { size: 300, text: () => new Promise<string>(resolve => { finishBackup = resolve; }) };
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    mock.hasFiles.mockResolvedValue(true);
    finishDiscovery('imported');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await nextTick();
    expect(view.container.textContent).not.toContain('Play Lemmings');
    finishBackup(JSON.stringify({ format: 'lemmings-progress', version: 1, progress: [], settings: { speed: 1, musicEnabled: false, soundEnabled: false }, lastLevel: null }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await nextTick();
    expect(view.container.textContent).toContain('Play Lemmings');
    expect(view.container.textContent).toContain('Progress and settings restored.');
    view.unmount();
  });

  it('routes mode switches, setup failures, and backup actions through the shared announcer with Retry outside live regions', async () => {
    mock.hasFiles.mockResolvedValue(true);
    mock.hasAudio.mockResolvedValue(true);
    mock.hasWindowsGame.mockResolvedValue(true);
    mock.hasStandaloneGraphics.mockResolvedValue(true);
    const view = await mount();
    try {
      // Only the permanently mounted offline-note has role="status" in MainView.
      const statusNodes = view.container.querySelectorAll('[role="status"], [role="alert"], [aria-live]');
      expect(statusNodes).toHaveLength(1);
      expect(statusNodes[0].classList.contains('offline-note')).toBe(true);

      const select = view.container.querySelector<HTMLSelectElement>('.game-mode select')!;
      select.value = 'dos';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => expect(statusMessage.value).toBe('Game mode switched to DOS.'));
    } finally { view.unmount(); }

    mock.hasAudio.mockResolvedValue(false);
    mock.hasWindowsGame.mockResolvedValue(false);
    mock.hasStandaloneGraphics.mockResolvedValue(false);
    mock.bundledWindowsGame.mockRejectedValueOnce(new Error('offline'));
    const failedView = await mount();
    try {
      await vi.waitFor(() => expect(statusMessage.value).toContain('Windows files could not be set up automatically.'));
      const retry = Array.from(failedView.container.querySelectorAll('button')).find(b => b.textContent === 'Retry Windows setup')!;
      expect(retry.closest('[role="status"], [role="alert"], [aria-live]')).toBeNull();
    } finally { failedView.unmount(); }
  });
});
