/** Silnik skompilowany przez Emscripten (wasm/compile.sh); używana tu część jego interfejsu. */
declare module '*/nethack.js' {
  export interface FileSystem {
    readdir(dir: string): string[];
    stat(path: string): { mode: number };
    isDir(mode: number): boolean;
    readFile(path: string): Uint8Array;
    writeFile(path: string, data: Uint8Array): void;
    rename(from: string, to: string): void;
    mkdir(dir: string): void;
    chdir(dir: string): void;
  }
  export interface NetHackModule {
    FS: FileSystem;
    ENV: Record<string, string>;
  }
  export interface NetHackOptions {
    arguments: string[];
    print(line: string): void;
    printErr(line: string): void;
    /** czeka na odpowiedź gracza: "<id> <treść>" */
    web3dRead(): Promise<string | undefined>;
    preRun: ((m: NetHackModule) => void)[];
    onRuntimeInitialized(): void;
    onExit(code: number): void;
    onAbort(why: unknown): void;
  }
  export default function createNetHack(o: NetHackOptions): Promise<NetHackModule>;
}
