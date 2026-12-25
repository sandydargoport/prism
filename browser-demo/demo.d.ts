declare module 'demo:generated' {
  export const BASE: string;
  export const counter: string;
  export const routes: [pattern: RegExp, params: string[], load: () => unknown][];
  export const pages: [pattern: RegExp, file: string, mark: string | null][];
  export const schemaSql: string;
}
declare module 'demo:seed' {
  export const seeded: Promise<void>;
}
