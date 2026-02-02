# Authentication Test Suite

This directory contains comprehensive test cases for the authentication system using better-auth.

## Test Structure

```
src/test/
├── setup.ts                 # Test setup and database configuration
├── utils/
│   └── test-helpers.ts      # Helper utilities for tests
└── auth/
    ├── index.test.ts        # Main test suite index
    ├── signup.test.ts       # User signup tests
    ├── signin.test.ts       # User signin tests
    └── account-disable.test.ts  # Account disable tests
```

## Running Tests

### Run all tests
```bash
pnpm test
```

### Run tests in watch mode
```bash
pnpm test
```
(Press `a` to run all tests, or use filters)

### Run tests with UI
```bash
pnpm test:ui
```

### Run tests once (CI mode)
```bash
pnpm test:run
```

### Run tests with coverage
```bash
pnpm test:coverage
```

## Test Coverage

### Signup Tests (`signup.test.ts`)
- ✅ Successful signup with valid email and password
- ✅ Signup without name (optional field)
- ✅ Session token generation after signup
- ✅ Validation errors (invalid email, empty fields, weak password)
- ✅ Duplicate email rejection
- ✅ Email case sensitivity handling

### Signin Tests (`signin.test.ts`)
- ✅ Successful signin with valid credentials
- ✅ Session token generation after signin
- ✅ Case-insensitive email signin
- ✅ Invalid credentials rejection (wrong password, non-existent email)
- ✅ Validation errors (empty fields, invalid email format)
- ✅ Multiple failed signin attempts handling
- ✅ Signin immediately after account creation

### Account Disable Tests (`account-disable.test.ts`)
- ✅ Account disable functionality
- ✅ Prevent signin after account is disabled
- ✅ Authentication requirement for disable action
- ✅ Account status verification
- ✅ Edge cases (non-existent account, idempotent operations)

## Test Database

Tests use a separate test database (`aistackpilot_test`) to avoid interfering with development data. The test database is automatically cleaned up after each test.

### Environment Variables

You can configure the test database using:
```env
TEST_DATABASE_URL=mongodb://localhost:27017
```

If not set, it defaults to `mongodb://localhost:27017`.

## Writing New Tests

When adding new test cases:

1. **Use test helpers**: Import utilities from `test-helpers.ts` for common operations
2. **Clean up**: Tests automatically clean up the database, but ensure you clean up any test-specific data
3. **Isolation**: Each test should be independent and not rely on other tests
4. **Descriptive names**: Use clear, descriptive test names that explain what is being tested

### Example Test Structure

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { makeAuthRequest, getResponseData, generateTestEmail } from '../utils/test-helpers';
import { cleanupTestDatabase } from '../setup';

describe('Feature Name', () => {
  beforeEach(async () => {
    await cleanupTestDatabase();
  });

  it('should do something specific', async () => {
    // Arrange
    const email = generateTestEmail();
    
    // Act
    const response = await makeAuthRequest('/endpoint', 'POST', { email });
    
    // Assert
    expect(response.status).toBe(200);
    const data = await getResponseData(response);
    expect(data).toHaveProperty('expectedField');
  });
});
```

## Notes

- Tests require MongoDB to be running on `localhost:27017` (or configured via `TEST_DATABASE_URL`)
- Tests use the actual better-auth API, so they are integration tests rather than unit tests
- The test database is automatically cleaned between tests to ensure isolation
- All test emails and passwords are randomly generated to avoid conflicts

