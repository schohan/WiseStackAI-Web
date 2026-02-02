/**
 * Main test suite index for authentication tests
 * This file can be used to run all authentication tests together
 */

import './signup.test';
import './signin.test';
import './account-disable.test';

describe('Authentication Test Suite', () => {
  it('should have all authentication tests loaded', () => {
    // This is a placeholder to ensure the test suite is properly structured
    expect(true).toBe(true);
  });
});

