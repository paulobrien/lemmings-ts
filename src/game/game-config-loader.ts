import { GameConfig } from './config/game-config';
import { LevelConfig } from './config/level-config';
import { GameTypes } from './game-types';
import type { GameMode } from './game-mode';
import { FileProvider } from './resources/file/file-provider';
import { getWindowsGameFile } from './resources/file/windows-game-store';
import { parseWindowsLevelDatabase, type WindowsLevelGroup } from './resources/windows-level-database';
import { ConfigReader } from './utilities/config-reader';

export async function loadWindowsLevelGroups(): Promise<WindowsLevelGroup[]> {
    const bytes = await getWindowsGameFile('LEMMINGS.DB');
    if (!bytes) throw new Error('Windows level data is missing. Please add the Windows game files again.');
    return parseWindowsLevelDatabase(bytes);
}

/** Loads game configuration and level group metadata without importing gameplay or audio modules. */
export class GameConfigLoader {
    private configReader: ConfigReader;

    constructor(fileProviderOrRootPath: FileProvider | string, private edition: GameMode = 'dos') {
        const fileProvider = typeof fileProviderOrRootPath === 'string'
            ? new FileProvider(fileProviderOrRootPath)
            : fileProviderOrRootPath;
        this.configReader = new ConfigReader(fileProvider.loadString('config.json'));
    }

    public async getConfig(gameType: GameTypes): Promise<GameConfig | undefined> {
        const base = await this.configReader.getConfig(gameType);
        if (!base || this.edition !== 'windows' || gameType !== GameTypes.LEMMINGS) return base;
        const groups = await loadWindowsLevelGroups();
        const level = Object.assign(new LevelConfig(), base.level, {
            groups: groups.map(group => group.name),
            order: groups.map(group => group.levels.map((_, index) => index)),
        });
        return Object.assign(new GameConfig(), base, { level });
    }
}

export function loadGameConfig(rootPath: string, gameType: GameTypes, edition: GameMode = 'dos'): Promise<GameConfig | undefined> {
    return new GameConfigLoader(rootPath, edition).getConfig(gameType);
}
