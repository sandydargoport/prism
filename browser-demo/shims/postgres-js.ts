/** seed.ts opens its own connection; here it gets the demo's. */
export { db } from './db-client';
import { db } from './db-client';
export const drizzle = () => db;
