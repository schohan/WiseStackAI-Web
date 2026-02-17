# Module: Auth

## Responsibility
Handles user registration, login, token generation.

## Inputs
- Email
- Password

## Outputs
- JWT access token
- Refresh token

## Dependencies
- User repository
- Token service

## Invariants
- Passwords are always hashed with bcrypt
- Access token expiry = 15 minutes
