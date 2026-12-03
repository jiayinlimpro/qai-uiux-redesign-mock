/**
 * D91: the mock world behind QAI Desktop and QAI Cloud (docs/16-cloud.md). Types and demo users only.
 * Each demo user has their own desktop (as if on their own computer); the cloud is shared.
 */
import type { AuditEvent, CloudProject, ID, ItemRevision, Result, Run, SyncRecord, User } from '../types';
import type { MockDb } from './seed';

/** The fake cloud. Sent runs and results point at the cloud project (`run.projectId` = cloud project id). */
export interface CloudDb {
  users: User[];
  /** D131: people removed from the workspace, kept so their run code is never reused and adding the same email back restores them. */
  removedUsers?: User[];
  /** D110: workspace settings. Who can create cloud projects: Workspace admins only, or everyone (from QAI Desktop too). */
  settings?: { projectCreation: 'admins' | 'everyone' };
  projects: CloudProject[];
  /** D95: every stored state of every item (suites, environments, platforms, accounts, knowledge items). */
  revisions: ItemRevision[];
  /** D95: one record per sync that sent something (Sync history). */
  syncs: SyncRecord[];
  runs: Run[];
  results: Result[];
  /** D122: the oldest QAI Desktop that may sync, raised by the QAI team only when a change would break older desktops. */
  minDesktopVersion?: string;
  /** D128: the workspace audit log, oldest first (BR-AUDIT). */
  audit?: AuditEvent[];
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
  { id: SAM, name: 'Sam Tan', email: 'sam.tan@example.com', workspaceRole: 'member', runCode: 'ST' },
  { id: ALI, name: 'Ali Rahman', email: 'ali.rahman@example.com', workspaceRole: 'member', runCode: 'AR' },
  { id: NADIA, name: 'Nadia Lee', email: 'nadia.lee@example.com', workspaceRole: 'admin', runCode: 'NL' },
  { id: MEI, name: 'Mei Wong', email: 'mei.wong@example.com', workspaceRole: 'member', runCode: 'MW' },
  // D97: a manager who oversees every project read-only, without being added to each one.
  { id: OMAR, name: 'Omar Hassan', email: 'omar.hassan@example.com', workspaceRole: 'viewer', runCode: 'OH' },
];

export const userName = (w: Pick<MockWorld, 'cloud'>, userId: ID): string => w.cloud.users.find((u) => u.id === userId)?.name ?? 'Someone';
/** D105: a person's run code ("ST"). */
export const userRunCode = (w: Pick<MockWorld, 'cloud'>, userId: ID): string => w.cloud.users.find((u) => u.id === userId)?.runCode ?? 'XX';
