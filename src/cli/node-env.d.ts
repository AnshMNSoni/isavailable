declare module 'node:url' {
  export function pathToFileURL(path: string): URL;
}

declare const process: {
  readonly argv: string[];
  exit(code?: number): never;
};
