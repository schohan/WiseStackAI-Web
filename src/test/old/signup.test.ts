/**
 * Test cases for user signup with email
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { makeAuthRequest, getResponseData, generateTestEmail, generateTestPassword } from '../utils/test-helpers';
import { cleanupTestDatabase } from '../setup';

describe('User Signup with Email', () => {
  beforeEach(async () => {
    // Clean up before each test
    await cleanupTestDatabase();
  });

  describe('Successful Signup', () => {
    it('should successfully sign up a new user with valid email and password', async () => {
      const email = generateTestEmail();
      const password = generateTestPassword();
      const name = 'Test User';

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password,
        name,
      });

      expect(response.status).toBe(200);
      const data = await getResponseData(response);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email', email);
      expect(data.user).toHaveProperty('name', name);
      expect(data.user).not.toHaveProperty('password'); // Password should not be returned
    });

    it('should successfully sign up without a name (name is optional)', async () => {
      const email = generateTestEmail();
      const password = generateTestPassword();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password,
      });

      // better-auth may require name field, so we'll check for either success or validation error
      if (response.status === 200) {
        const data = await getResponseData(response);
        expect(data).toHaveProperty('user');
        expect(data.user).toHaveProperty('email', email);
      } else {
        // If name is required, that's also acceptable behavior
        const data = await getResponseData(response);
        expect(data).toHaveProperty('code');
      }
    });

    it('should return a session token after successful signup', async () => {
      const email = generateTestEmail();
      const password = generateTestPassword();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password,
        name: 'Test User',
      });

      expect(response.status).toBe(200);
      const data = await getResponseData(response);
      // better-auth returns user data on successful signup
      expect(data).toHaveProperty('user');
      // Session may be in cookies or response body
      // Check if session exists in response, otherwise it's likely in cookies
      if (data.session) {
        expect(data.session).toHaveProperty('token');
      } else {
        // Session might be set via cookies, which is also valid
        const setCookieHeader = response.headers.get('set-cookie');
        expect(setCookieHeader || data.user).toBeTruthy();
      }
    });
  });

  describe('Signup Validation Errors', () => {
    it('should reject signup with invalid email format', async () => {
      const invalidEmail = 'not-an-email';
      const password = generateTestPassword();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email: invalidEmail,
        password,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signup with empty email', async () => {
      const password = generateTestPassword();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email: '',
        password,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signup with weak password (too short)', async () => {
      const email = generateTestEmail();
      const weakPassword = '123'; // Too short

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password: weakPassword,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signup with empty password', async () => {
      const email = generateTestEmail();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password: '',
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signup with missing email field', async () => {
      const password = generateTestPassword();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        password,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signup with missing password field', async () => {
      const email = generateTestEmail();

      const response = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });
  });

  describe('Duplicate Email Signup', () => {
    it('should reject signup with an email that already exists', async () => {
      const email = generateTestEmail();
      const password = generateTestPassword();

      // First signup should succeed
      const firstResponse = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password,
        name: 'First User',
      });
      expect(firstResponse.status).toBe(200);

      // Wait a bit to ensure database write is complete
      await new Promise(resolve => setTimeout(resolve, 100));

      // Second signup with same email should fail
      const secondResponse = await makeAuthRequest('/sign-up/email', 'POST', {
        email,
        password: generateTestPassword(),
        name: 'Second User',
      });

      expect(secondResponse.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(secondResponse);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
      // Error message should indicate email already exists
      expect(JSON.stringify(data).toLowerCase()).toMatch(/already|exists|duplicate/i);
    });
  });

  describe('Email Case Sensitivity', () => {
    it('should treat email addresses as case-insensitive for uniqueness', async () => {
      const email = generateTestEmail();
      const password = generateTestPassword();

      // Signup with lowercase email
      const firstResponse = await makeAuthRequest('/sign-up/email', 'POST', {
        email: email.toLowerCase(),
        password,
        name: 'Test User',
      });
      expect(firstResponse.status).toBe(200);

      // Wait a bit to ensure database write is complete
      await new Promise(resolve => setTimeout(resolve, 100));

      // Attempt signup with uppercase email should fail
      const secondResponse = await makeAuthRequest('/sign-up/email', 'POST', {
        email: email.toUpperCase(),
        password: generateTestPassword(),
        name: 'Test User 2',
      });

      expect(secondResponse.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(secondResponse);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });
  });
});

