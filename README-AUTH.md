# Authentication Setup Guide

This project uses **better-auth** for authentication with support for email/password and social logins (Google, GitHub, and X/Twitter).

## Setup Instructions

### 1. Environment Variables

Create a `.env` file in the `web/` directory with the following variables:

```env
# Better Auth Configuration
BETTER_AUTH_URL=http://localhost:4321
BETTER_AUTH_SECRET=your-secret-key-here-change-in-production

# Database Configuration
# All environments use MongoDB (defaults to localhost:27017 for development)

# Option 1: Use a full database URL (recommended for production)
# DATABASE_URL=mongodb://user:password@localhost:27017/auth
# DATABASE_URL=mongodb+srv://user:password@cluster.mongodb.net/auth

# Option 2: Configure database connection separately
# DATABASE_HOST=localhost (default: localhost)
# DATABASE_PORT=27017 (default: 27017)
# DATABASE_NAME=auth (default: auth)
# DATABASE_USER=your-database-user (optional)
# DATABASE_PASSWORD=your-database-password (optional)
# DATABASE_AUTH_SOURCE=admin (optional, for MongoDB authentication database)

# For development, MongoDB on localhost:27017 is used by default (no configuration needed)

# Google OAuth
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# GitHub OAuth
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# X (Twitter) OAuth
X_CLIENT_ID=your-x-client-id
X_CLIENT_SECRET=your-x-client-secret
```

### 2. OAuth Provider Setup

#### Google OAuth
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google+ API
4. Go to "Credentials" → "Create Credentials" → "OAuth client ID"
5. Set authorized redirect URI to: `http://localhost:4321/api/auth/callback/google` (for development)
6. Copy the Client ID and Client Secret to your `.env` file

#### GitHub OAuth
1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Click "New OAuth App"
3. Set Authorization callback URL to: `http://localhost:4321/api/auth/callback/github` (for development)
4. Copy the Client ID and Client Secret to your `.env` file

#### X (Twitter) OAuth
1. Go to [Twitter Developer Portal](https://developer.twitter.com/en/portal)
2. Create a new app
3. Set Callback URL to: `http://localhost:4321/api/auth/callback/x` (for development)
4. Copy the Client ID and Client Secret to your `.env` file

### 3. Database Configuration

The database configuration is externalized to `apps/control-plane/src/lib/db-config.ts` and uses MongoDB for all environments.

#### Development (Default - Local MongoDB)
No configuration needed! MongoDB on `localhost:27017` is used by default for development. Make sure you have MongoDB running locally.

**To start MongoDB locally:**
```bash
# Using Homebrew (macOS)
brew services start mongodb-community

# Using Docker
docker run -d -p 27017:27017 --name mongodb mongo:latest

# Or install MongoDB locally and start the service
```

#### Test/Staging/Production (MongoDB)
Set the following environment variables:

**Option 1: Using a connection URL (Recommended)**
```env
# Standard MongoDB connection
DATABASE_URL=mongodb://user:password@host:27017/database

# MongoDB Atlas (cloud) connection
DATABASE_URL=mongodb+srv://user:password@cluster.mongodb.net/database
```

**Option 2: Using separate connection parameters**
```env
DATABASE_HOST=your-mongodb-host
DATABASE_PORT=27017
DATABASE_NAME=auth
DATABASE_USER=your-database-user
DATABASE_PASSWORD=your-database-password
DATABASE_AUTH_SOURCE=admin  # Optional: authentication database
```

#### Database Provider
- **MongoDB** - Used for all environments (development, test, staging, production)
- **Development**: Defaults to `mongodb://localhost:27017/auth`
- **Other environments**: Configure via environment variables

See `apps/control-plane/src/lib/db-config.ts` for implementation details.

### 4. Running the Application

```bash
cd web
pnpm install
pnpm dev
```

The authentication endpoints will be available at:
- `/api/auth/*` - All auth endpoints (handled by better-auth)

### 5. Usage in Components

The login modal (`LoginModal.svelte`) is already integrated with better-auth. Users can:
- Sign in with email/password
- Sign up with email/password
- Sign in with Google
- Sign in with GitHub
- Sign in with X (Twitter)

The authentication state is managed by better-auth and can be accessed using the `authClient` from `apps/control-plane/src/lib/auth-client.ts`.

## Production Considerations

1. **Change the secret**: Generate a strong random secret for `BETTER_AUTH_SECRET`
2. **Update redirect URIs**: Update OAuth redirect URIs to your production domain
3. **Configure production database**: Set `DATABASE_URL` or database connection parameters for your production MongoDB instance
4. **HTTPS**: Ensure your production site uses HTTPS
5. **Environment variables**: Never commit `.env` files to version control

