import { GameConfig } from './config/game-config';
import { Game } from './game';
import { GameConfigLoader, loadWindowsLevelGroups } from './game-config-loader';
import { GameResources } from './game-resources';
import { GameTypes } from './game-types';
import { FileProvider } from './resources/file/file-provider';
import type { GameMode } from './game-mode';

/** loads the config and provides an game-resources object */
export class GameFactory {

    private configLoader: GameConfigLoader;
    private fileProvider: FileProvider;

    constructor(private rootPath: string, private edition: GameMode = 'dos') {
        this.fileProvider = new FileProvider(rootPath);
        this.configLoader = new GameConfigLoader(this.fileProvider, edition);
    }


    /** return a game object to control/run the game */
    public async getGame(gameType: GameTypes, levelGroupIndex: number, levelIndex: number): Promise<Game | undefined> {

        /// load resources
        const res = await this.getGameResources(gameType);
        if (!res) {
            return;
        }

        return Game.loadLevel(res, levelGroupIndex, levelIndex);

    }

    /** return the config of a game type */
    public async getConfig(gameType: GameTypes): Promise<GameConfig | undefined> {
        return this.configLoader.getConfig(gameType);
    }

    /** return a Game Resources that gave access to images, maps, sounds  */
    public async getGameResources(gameType: GameTypes): Promise<GameResources | undefined> {

        const config = await this.getConfig(gameType);

        if (!config) {
            return;
        }

        return new GameResources(this.fileProvider, config, this.edition === 'windows' && gameType === GameTypes.LEMMINGS ? await loadWindowsLevelGroups() : undefined);



    }
}
