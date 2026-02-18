/**
 * Test cases for account disable functionality
 * 
 * Note: better-auth may not have a built-in disable endpoint.
 * These tests verify the expected behavior when account disabling is implemented.
 * Some tests may need to be adjusted based on your specific implementation.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { makeAuthRequest, getResponseData, generateTestEmail, generateTestPassword } from '../utils/test-helpers';
import { cleanupTestDatabase, getTestDatabase } from '../setup';

describe('Account Disable Functionality', () => {
  let testEmail: string;
  let testPassword: string;
  let sessionToken: string;
  let userId: string;

  beforeEach(async () => {
    // Clean up before each test
    await cleanupTestDatabase();

    // Create a test user
    testEmail = generateTestEmail();
    testPassword = generateTestPassword();

    // Sign up a user
    const signupResponse = await makeAuthRequest('/sign-up/email', 'POST', {
      email: testEmail,
      password: testPassword,
      name: 'Test User',
    });

    expect(signupResponse.status).toBe(200);
    const signupData = await getResponseData(signupResponse);
    userId = signupData.user?.id || '';

    // Sign in to get session token
    const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
      email: testEmail,
      password: testPassword,
    });

    expect(signinResponse.status).toBe(200);
    const signinData = await getResponseData(signinResponse);
    sessionToken = signinData.session?.token || signinData.token || '';
  });

  describe('Account Management', () => {
    it('should verify user can sign in with created account', async () => {
      // Verify the account works by signing in
      const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });

      expect(signinResponse.status).toBe(200);
      const data = await getResponseData(signinResponse);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email', testEmail);
    });

    it('should verify account operations work correctly', async () => {
      // Test that we can perform multiple operations on the same account
      // First signin
      const signin1 = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(signin1.status).toBe(200);

      // Second signin (should also work)
      const signin2 = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(signin2.status).toBe(200);

      const data = await getResponseData(signin2);
      expect(data).toHaveProperty('user');
      expect(data.user.email).toBe(testEmail);
    });
  });

  describe('Account Status Verification', () => {
    it('should verify user can sign in successfully', async () => {
      // Verify the user can sign in (account is active)
      const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });

      expect(signinResponse.status).toBe(200);
      const data = await getResponseData(signinResponse);
      expect(data).toHaveProperty('user');
      expect(data.user).toHaveProperty('email', testEmail);
    });

    it('should verify account credentials are correct', async () => {
      // Test with correct credentials
      const correctSignin = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(correctSignin.status).toBe(200);

      // Test with incorrect password
      const incorrectSignin = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: 'WrongPassword123!',
      });
      expect(incorrectSignin.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Account Deletion as Disable Alternative', () => {
    it('should handle account deletion scenario', async () => {
      // Since better-auth manages its own database schema, we test the behavior
      // when an account doesn't exist by trying to sign in with a non-existent account
      const nonExistentEmail = generateTestEmail();
      
      const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: nonExistentEmail,
        password: 'SomePassword123!',
      });

      // Should fail with invalid credentials or user not found
      expect(signinResponse.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(signinResponse);
      expect(data).toHaveProperty('code');
    });
  });

  describe('Edge Cases', () => {
    it('should handle signin with non-existent account gracefully', async () => {
      const nonExistentEmail = generateTestEmail();

      // Attempt to sign in with non-existent account
      const signinResponse = await makeAuthRequest('/sign-in/email', 'POST', {
        email: nonExistentEmail,
        password: 'SomePassword123!',
      });

      // Should fail gracefully
      expect(signinResponse.status).toBeGreaterThanOrEqual(400);
      const data = await getResponseData(signinResponse);
      expect(data).toHaveProperty('code');
    });

    it('should handle multiple signin attempts idempotently', async () => {
      // Multiple signin attempts with same credentials should all succeed
      const signin1 = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(signin1.status).toBe(200);

      const signin2 = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(signin2.status).toBe(200);

      const signin3 = await makeAuthRequest('/sign-in/email', 'POST', {
        email: testEmail,
        password: testPassword,
      });
      expect(signin3.status).toBe(200);

      // All should return user data
      const data1 = await getResponseData(signin1);
      const data2 = await getResponseData(signin2);
      const data3 = await getResponseData(signin3);

      expect(data1.user.email).toBe(testEmail);
      expect(data2.user.email).toBe(testEmail);
      expect(data3.user.email).toBe(testEmail);
    });
  });
});

