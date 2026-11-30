/**
 * D91: the mock world behind QAI Desktop and QAI Cloud (docs/16-cloud.md). Types and demo users only.
 * Each demo user has their own desktop (as if on their own computer); the cloud is shared.
 */
import type { CloudProject, ID, ItemRevision, Result, Run, SyncRecord, User } from '../types';
import type { MockDb } from './seed';

/** The fake cloud. Sent runs and results point at the cloud project (`run.projectId` = cloud project id). */
export interface CloudDb {
  users: User[];
  projects: CloudProject[];
  /** D95: every stored state of every item (suites, environments, platforms, accounts, knowledge items). */
  revisions: ItemRevision[];
  /** D95: one record per sync that sent something (Sync history). */
  syncs: SyncRecord[];
  runs: Run[];
  results: Result[];
}

export interface MockWorld {
  seedVersion: number;
  currentUserId: ID;
  desktops: Record<ID, MockDb>;
  cloud: CloudDb;
}

export const SAM = 'u-sam';
export const ALI = 'u-ali';
export const NADIA = 'u-nadia';
export const MEI = 'u-mei';
export const OMAR = 'u-omar';

/** Demo users (16-cloud.md § Prototype controls). Sam is "you" by default. */
export const DEMO_USERS: User[] = [
  { id: SAM, name: 'Sam Tan', email: 'sam.tan@example.com', workspaceRole: 'member' },
  { id: ALI, name: 'Ali Rahman', email: 'ali.rahman@example.com', workspaceRole: 'member' },
  { id: NADIA, name: 'Nadia Lee', email: 'nadia.lee@example.com', workspaceRole: 'admin' },
  { id: MEI, name: 'Mei Wong', email: 'mei.wong@example.com', workspaceRole: 'member' },
  // D97: a manager who oversees every project read-only, without being added to each one.
  { id: OMAR, name: 'Omar Hassan', email: 'omar.hassan@example.com', workspaceRole: 'viewer' },
];

export const userName = (w: Pick<MockWorld, 'cloud'>, userId: ID): string => w.cloud.users.find((u) => u.id === userId)?.name ?? 'Someone';
