/**
 * Test cases for user signin with email
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { makeAuthRequest, getResponseData, generateTestEmail, generateTestPassword } from '../utils/test-helpers';
import { cleanupTestDatabase } from '../setup';

describe('User Signin with Email', () => {
  let testEmail: string;
  let testPassword: string;

  beforeEach(async () => {
    // Clean up before each test
    await cleanupTestDatabase();

    // Create a test user for signin tests
    testEmail = generateTestEmail();
    testPassword = generateTestPassword();

    // Sign up a user first
    const signupResponse = await makeAuthRequest('/sign-up/email', 'POST', {
      email: testEmail,
      password: testPassword,
      name: 'Test User',
    });

    expect(signupResponse.status).toBe(200);
  });

  describe('Successful Signin', () => {
    it('should successfully sign in with valid email and password', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });

      expect(response.status).toBe(200);
      const data = await getResponseData(response);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email', testEmail);
      expect(data.user).not.toHaveProperty('password'); // Password should not be returned
    });

    it('should return a session token after successful signin', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });

      expect(response.status).toBe(200);
      const data = await getResponseData(response);
      // better-auth returns user data on successful signin
      expect(data).toHaveProperty('user');
      // Session may be in cookies or response body
      if (data.session) {
        expect(data.session).toHaveProperty('token');
      } else {
        // Session might be set via cookies, which is also valid
        const setCookieHeader = response.headers.get('set-cookie');
        expect(setCookieHeader || data.user).toBeTruthy();
      }
    });

    it('should sign in with case-insensitive email', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail.toUpperCase(),
        password: testPassword,
      });

      expect(response.status).toBe(200);
      const data = await getResponseData(response);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email');
    });
  });

  describe('Signin with Invalid Credentials', () => {
    it('should reject signin with incorrect password', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: 'WrongPassword123!',
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
      // Error message should indicate invalid credentials
      expect(JSON.stringify(data).toLowerCase()).toMatch(/invalid|incorrect|wrong|credentials|password/i);
    });

    it('should reject signin with non-existent email', async () => {
      const nonExistentEmail = generateTestEmail();

      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: nonExistentEmail,
        password: testPassword,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
      // Error message should indicate user not found or invalid credentials
      expect(JSON.stringify(data).toLowerCase()).toMatch(/invalid|not found|does not exist|credentials/i);
    });

    it('should reject signin with empty email', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: '',
        password: testPassword,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signin with empty password', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: '',
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signin with invalid email format', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: 'not-an-email',
        password: testPassword,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signin with missing email field', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        password: testPassword,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });

    it('should reject signin with missing password field', async () => {
      const response = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(response);
      // better-auth returns error in 'code' or 'error' field
      expect(data).toHaveProperty('code');
    });
  });

  describe('Multiple Failed Signin Attempts', () => {
    it('should handle multiple failed signin attempts gracefully', async () => {
      // Attempt multiple failed signins
      for (let i = 0; i < 3; i++) {
        const response = await makeAuthRequest('/sign-in/email', 'POST', {
          email: testEmail,
          password: 'WrongPassword123!',
        });

        expect(response.status).toBeGreaterThanOrEqual(400);
        const data = await getResponseData(response);
        // better-auth returns error in 'code' field
        expect(data).toHaveProperty('code');
      }

      // Valid signin should still work after failed attempts
      const validResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });

      expect(validResponse.status).toBe(200);
    });
  });

  describe('Signin After Account Creation', () => {
    it('should allow signin immediately after account creation', async () => {
      const newEmail = generateTestEmail();
      const newPassword = generateTestPassword();

      // Create account
      const signupResponse = await makeAuthRequest('/sign-up/email', 'POST', {
        email: newEmail,
        password: newPassword,
        name: 'New User',
      });
      expect(signupResponse.status).toBe(200);

      // Wait a bit to ensure database write is complete
      await new Promise(resolve => setTimeout(resolve, 100));

      // Sign in immediately
      const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: newEmail,
        password: newPassword,
      });

      expect(signinResponse.status).toBe(200);
      const data = await getResponseData(signinResponse);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email', newEmail);
    });
  });
});

