/**
 * Test helper utilities for authentication tests
 */

import { getAuth } from '../../lib/auth';
import type { APIRoute } from 'astro';

/**
 * Create a mock request for testing API routes
 */
export function createMockRequest(
  method: string,
  url: string,
  body?: Record<string, any>,
  headers?: Record<string, string>
): Request {
  const requestInit: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  };

  if (body) {
    requestInit.body = JSON.stringify(body);
  }

  return new Request(url, requestInit);
}

/**
 * Create a mock Astro API route context
 */
export function createMockAPIContext(request: Request): Parameters<APIRoute>[0] {
  return {
    request,
    params: {},
    props: {},
    locals: {},
    cookies: {
      get: () => undefined,
      set: () => {},
      delete: () => {},
      has: () => false,
      getAll: () => [],
    },
    redirect: async (url: string, status?: number) => new Response(null, { status: status || 302, headers: { Location: url } }),
    url: new URL(request.url),
    clientAddress: '127.0.0.1',
    generator: 'test',
    site: undefined,
  };
}

/**
 * Helper to make auth API requests
 */
export async function makeAuthRequest(
  endpoint: string,
  method: 'GET' | 'POST' = 'POST',
  body?: Record<string, any>,
  headers?: Record<string, string>
): Promise<Response> {
  const auth = getAuth();
  const url = `http://localhost:4321/api/auth${endpoint}`;
  const request = createMockRequest(method, url, body, headers);
  return auth.handler(request);
}

/**
 * Extract response data from auth API response
 */
export async function getResponseData(response: Response): Promise<any> {
  const contentType = response.headers.get('content-type');
  if (contentType?.includes('application/json')) {
    return await response.json();
  }
  return await response.text();
}

/**
 * Generate a random email for testing
 */
export function generateTestEmail(): string {
  return `test-${Date.now()}-${Math.random().toString(36).substring(7)}@example.com`;
}

/**
 * Generate a random password for testing
 */
export function generateTestPassword(): string {
  return `TestPassword${Math.random().toString(36).substring(7)}!`;
}

/**
 * Wait for a specified amount of time
 */
export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

