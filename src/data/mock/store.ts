/**
 * In-memory store behind api.ts. Seeded from seed.ts, persisted to localStorage when available.
 * Only api.ts (and the cloud part of the data layer) import this file (CLAUDE.md rule 1).
 *
 * D91: the store holds a **world**: one desktop per demo user (each as if on their own computer) and the cloud.
 * `getDb()` is the current user's desktop, so every desktop api function works on "this machine" unchanged.
 */
import { SEED_VERSION, type MockDb } from './seed';
import { createWorld } from './cloudSeed';
import { userName, userRunCode, type CloudDb, type MockWorld } from './world';

export type { MockWorld };

const STORAGE_KEY = 'qai.mockWorld';
const OLD_STORAGE_KEY = 'qai.mockDb'; // before D91: one desktop only

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): MockWorld | null {
  const store = storage();
  store?.removeItem(OLD_STORAGE_KEY);
  const raw = store?.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const world = JSON.parse(raw) as MockWorld;
    return world.seedVersion === SEED_VERSION ? world : null; // reseed when the seed changes
  } catch {
    return null;
  }
}

/** Persist; a full browser storage keeps the data in memory for this session instead of breaking the app. */
function save(): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(world));
  } catch {
    // Quota exceeded or storage blocked: the prototype keeps working from memory.
  }
}

let world: MockWorld | null = null;
let template: MockWorld | null = null;

/** The default world (scenario 1), built once and copied, so tests can reset quickly. */
function freshWorld(): MockWorld {
  template ??= createWorld();
  return structuredClone(template);
}

export function getWorld(): MockWorld {
  if (!world) world = load() ?? freshWorld();
  return world;
}

/** This machine: the current user's desktop (created empty-handed from the default world if missing). */
export function getDb(): MockDb {
  const w = getWorld();
  const db = w.desktops[w.currentUserId];
  if (!db) throw new Error('There is no desktop for this user.');
  return db;
}

export function getCloud(): CloudDb {
  return getWorld().cloud;
}

/** The person using this machine (Prototype menu › Acting as), for "by" fields (CLAUDE.md rule 10). */
export function currentUserName(): string {
  const w = getWorld();
  return userName(w, w.currentUserId);
}

/** D105: the run code of the person using this machine ("ST"). */
export function currentUserRunCode(): string {
  const w = getWorld();
  return userRunCode(w, w.currentUserId);
}

/** Apply a change to this machine and persist it. */
export function mutate<T>(change: (db: MockDb) => T): T {
  const out = change(getDb());
  save();
  return out;
}

/** Apply a change anywhere in the world (cloud, other desktops) and persist it. */
export function mutateWorld<T>(change: (w: MockWorld) => T): T {
  const out = change(getWorld());
  save();
  return out;
}

/** Replace the whole world (Prototype menu › Demo scenarios) and persist it. */
export function setWorld(next: MockWorld): void {
  world = { ...next, seedVersion: SEED_VERSION };
  save();
}

/** Replace this machine's data (restore from backup, factory reset) and persist. Other desktops and the cloud stay. */
export function replaceDb(next: Omit<MockDb, 'seedVersion'>): void {
  const w = getWorld();
  w.desktops[w.currentUserId] = { ...structuredClone(next), seedVersion: SEED_VERSION };
  save();
}

/** Back to the default world (dev helper; also used by tests). */
export function resetMockDb(): void {
  world = freshWorld();
  storage()?.removeItem(STORAGE_KEY);
}

// ---------- simulated latency (07: 200–500 ms) ----------
/** Dev helpers (latency, failure) survive a reload in this tab, so app-start loading and error states can be checked too. */
function session(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
const savedLatency = session()?.getItem('qai.mockLatency');
let latency: { min: number; max: number } = savedLatency ? (JSON.parse(savedLatency) as { min: number; max: number }) : { min: 200, max: 500 };

export function setMockLatency(min: number, max: number = min): void {
  latency = { min, max };
  session()?.setItem('qai.mockLatency', JSON.stringify(latency));
}

// ---------- simulated failure (prototype checks of every screen's error state, CLAUDE.md rule 6) ----------
let failing = session()?.getItem('qai.mockFailure') === 'true';

/** Dev/test helper: while on, every data-layer call that waits for latency fails like a lost connection. */
export function setMockFailure(on: boolean): void {
  failing = on;
  if (on) session()?.setItem('qai.mockFailure', 'true');
  else session()?.removeItem('qai.mockFailure');
}

export class SimulatedFailureError extends Error {
  constructor() {
    super('The data could not be loaded (simulated failure).');
    this.name = 'SimulatedFailureError';
  }
}

export function delay(): Promise<void> {
  if (failing) return Promise.reject(new SimulatedFailureError());
  const ms = latency.min + Math.random() * (latency.max - latency.min);
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}
