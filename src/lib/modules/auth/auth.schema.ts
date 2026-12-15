import type { ObjectId } from "mongodb";

/**
 * Better Auth manages these collections directly. These interfaces provide
 * type safety when querying auth-related data from application code.
 *
 * Collection names are plural to match migration schema:
 * `users`, `sessions`, `accounts`, `verifications`
 */

/** Platform-specific fields are added via Better Auth user.additionalFields (timezone, locale, theme, deletedAt). */
export interface UserDocument {
  _id: ObjectId;
  email: string;
  name: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
  timezone?: string;
  locale?: string;
  /** Personal appearance: system | light | dark. Missing means system. */
  theme?: string;
  /** Set when user requests account deletion (soft delete only). User cannot sign in. */
  deletedAt?: Date;
}

export interface SessionDocument {
  _id: ObjectId;
  userId: ObjectId | string;
  token: string;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountDocument {
  _id: ObjectId;
  userId: ObjectId | string;
  providerId: "credential" | "google" | "github" | "twitter";
  accountId: ObjectId | string;
  password?: string;
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpiresAt?: Date;
  refreshTokenExpiresAt?: Date;
  scope?: string;
  idToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface VerificationDocument {
  _id: ObjectId;
  identifier: string;
  value: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const AUTH_COLLECTIONS = {
  users: "users",
  sessions: "sessions",
  accounts: "accounts",
  verifications: "verifications",
} as const;

export type AuthCollectionName = (typeof AUTH_COLLECTIONS)[keyof typeof AUTH_COLLECTIONS];
