Excellent — below is the same content with **only UML diagrams replaced by Mermaid diagrams**.
Nothing else has been changed.

---

# 🏗 High-Level Architecture

We evolve from:

> user belongs to tenant

To:

> user can belong to multiple organizations
> organizations contain teams
> access is controlled by membership roles

---

## 🧭 Entity Relationship Overview

```mermaid
erDiagram
    User ||--o{ Membership : has
    Organization ||--o{ Membership : has
    Organization ||--o{ Team : contains
    Team ||--o{ Membership : scoped_to
    Organization ||--o{ Invite : issues
```

---

# 🗄 MongoDB Schema Design

We will use shared collections with strict indexing.

---

# 1️⃣ Users Collection

Users are global (not tenant-bound).

```js
{
  _id: ObjectId,
  email: "alice@example.com",
  passwordHash: "...",
  name: "Alice",
  createdAt: Date,
  updatedAt: Date
}
```

Index:

```js
db.users.createIndex({ email: 1 }, { unique: true })
```

---

# 2️⃣ Organizations Collection

```js
{
  _id: ObjectId,
  name: "Acme Inc",
  slug: "acme",
  ownerId: ObjectId,
  plan: "pro",
  createdAt: Date
}
```

Indexes:

```js
db.organizations.createIndex({ slug: 1 }, { unique: true })
db.organizations.createIndex({ ownerId: 1 })
```

---

# 3️⃣ Teams Collection

Teams belong to an organization.

```js
{
  _id: ObjectId,
  organizationId: ObjectId,
  name: "Marketing",
  createdAt: Date
}
```

Index:

```js
db.teams.createIndex({ organizationId: 1 })
```

---

# 4️⃣ Memberships Collection (CRITICAL)

This handles authorization.

```js
{
  _id: ObjectId,
  userId: ObjectId,
  organizationId: ObjectId,
  teamId: ObjectId | null,
  role: "org_admin", // org_admin | org_member | team_admin | team_member
  createdAt: Date
}
```

Indexes:

```js
db.memberships.createIndex(
  { userId: 1, organizationId: 1, teamId: 1 },
  { unique: true }
)

db.memberships.createIndex({ organizationId: 1 })
db.memberships.createIndex({ teamId: 1 })
```

Why separate collection?

* Supports multi-org users
* Supports team-level roles
* Flexible RBAC
* Future-proof

---

# 5️⃣ Invites Collection

```js
{
  _id: ObjectId,
  organizationId: ObjectId,
  teamId: ObjectId | null,
  email: "newuser@example.com",
  role: "team_member",
  token: "secureRandomToken",
  expiresAt: Date,
  invitedBy: ObjectId,
  acceptedAt: Date | null,
  createdAt: Date
}
```

Indexes:

```js
db.invites.createIndex({ token: 1 }, { unique: true })
db.invites.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
```

TTL ensures expired invites auto-delete.

---

# 🔐 Access Control Model

Authorization must check:

1. User session valid
2. Membership exists
3. Role allows action

---

## Authorization Flow

```mermaid
sequenceDiagram
    actor User
    participant API
    participant AuthMiddleware
    participant MembershipService
    participant MongoDB

    User->>API: Request
    API->>AuthMiddleware: Validate Session
    AuthMiddleware->>MembershipService: Check Membership
    MembershipService->>MongoDB: Query memberships
    MembershipService-->>API: Result
    API-->>User: Response
```

---

# 🧠 Example: Accessing a Team Resource

```ts
async function requireTeamAccess(userId, organizationId, teamId) {
  const membership = await db.collection("memberships").findOne({
    userId,
    organizationId,
    $or: [
      { teamId },
      { role: "org_admin" }
    ]
  });

  if (!membership) {
    throw new Error("Access denied");
  }

  return membership;
}
```

---

# 🔄 Invite Acceptance Flow

1. Admin creates invite
2. Email sent with token
3. User clicks link
4. Backend validates token
5. Create membership
6. Mark invite accepted

---

## Invite Acceptance Diagram

```mermaid
sequenceDiagram
    actor Admin
    actor InvitedUser
    participant API
    participant MongoDB

    Admin->>API: Create Invite
    API->>MongoDB: Save invite

    InvitedUser->>API: Accept invite (token)
    API->>MongoDB: Validate token
    API->>MongoDB: Create membership
    API->>MongoDB: Mark invite accepted
```

---

# 🏢 Multi-Tenant Query Enforcement

All business data collections must include:

```
organizationId
teamId (optional)
```

Example business object:

```js
{
  _id: ObjectId,
  organizationId: ObjectId,
  teamId: ObjectId,
  title: "Campaign Plan",
  createdBy: ObjectId
}
```

Index:

```js
db.projects.createIndex({ organizationId: 1, teamId: 1 })
```

---

# 📦 Repository Pattern Example

```
/modules/projects/project.repository.ts
```

```ts
export class ProjectRepository {
  constructor(private db: Db, private orgId: ObjectId) {}

  async findByTeam(teamId: ObjectId) {
    return this.db.collection("projects")
      .find({
        organizationId: this.orgId,
        teamId
      })
      .toArray();
  }
}
```

Notice:

No query without organizationId.

---

# 🧩 Folder Structure Extension

```
/modules
    /organizations
    /teams
    /memberships
    /invites
    /projects
```

Each with:

```
module-context.md
service.ts
repository.ts
schema.ts
```

---

# 🔥 Important Security Safeguards

### Never:

* Accept organizationId from frontend without validation
* Trust teamId without membership check
* Store role in JWT only (always verify DB)

### Always:

* Resolve active organization per request
* Verify membership per action
* Use compound indexes

---

# 🚀 Scaling Strategy

When scaling:

* Shard by organizationId
* Archive inactive organizations
* Move enterprise orgs to isolated cluster if needed

Mongo handles this model very well.

---

# 🎯 Final Result

You now have:

✔ Multi-organization users
✔ Teams inside organizations
✔ Role-based access
✔ Invite system
✔ Strict data isolation
✔ Fully monolithic deploy
✔ Scalable to large SaaS

---

If you'd like next, we can:

* Design a **full RBAC permission matrix**
* Add **audit logs for enterprise SaaS**
* Add **soft deletes + data retention policies**
* Or show a **complete request lifecycle inside Astro**

What should we go deeper into?
---


Excellent — now we’ll design a **production-grade RBAC model** for:

* Multi-organization SaaS
* Teams inside organizations
* MongoDB backend
* Astro monolith
* Future enterprise-ready

This will include:

* Role hierarchy
* Permission matrix
* Data model
* Evaluation algorithm
* Example enforcement code
* Mermaid diagrams

---

# 🎯 RBAC Design Goals

We want:

* Org-level roles
* Team-level roles
* Fine-grained permissions
* Extensible system
* No hardcoded role logic
* Enterprise upgrade path

---

# 🧠 Core RBAC Model

We separate:

> Roles → grant → Permissions → applied to Resources

Instead of:

> if (role === 'admin')

This prevents future rigidity.

---

# 🏗 RBAC Entity Overview

```mermaid
erDiagram
    User ||--o{ Membership : has
    Organization ||--o{ Membership : contains
    Team ||--o{ Membership : scoped_to
    Role ||--o{ RolePermission : grants
    Permission ||--o{ RolePermission : assigned
    Membership }o--|| Role : uses
```

---

# 🗄 MongoDB RBAC Collections

---

## 1️⃣ Permissions Collection

Granular actions.

```js
{
  _id: ObjectId,
  key: "project.create",
  description: "Create project"
}
```

Examples:

```
project.create
project.read
project.update
project.delete
team.create
team.manage
org.manage
billing.manage
member.invite
member.remove
```

Index:

```js
db.permissions.createIndex({ key: 1 }, { unique: true })
```

---

## 2️⃣ Roles Collection

Scoped by level.

```js
{
  _id: ObjectId,
  name: "org_admin",
  scope: "organization", // organization | team
  isSystem: true
}
```

Examples:

### Organization Roles

* org_owner
* org_admin
* org_member
* billing_manager

### Team Roles

* team_admin
* team_member

Index:

```js
db.roles.createIndex({ name: 1 }, { unique: true })
```

---

## 3️⃣ RolePermissions Collection

```js
{
  _id: ObjectId,
  roleId: ObjectId,
  permissionId: ObjectId
}
```

Index:

```js
db.rolePermissions.createIndex(
  { roleId: 1, permissionId: 1 },
  { unique: true }
)
```

---

## 4️⃣ Updated Membership Collection

Replace string role with roleId.

```js
{
  _id: ObjectId,
  userId: ObjectId,
  organizationId: ObjectId,
  teamId: ObjectId | null,
  roleId: ObjectId,
  createdAt: Date
}
```

---

# 📊 Full Permission Matrix

Below is a realistic SaaS permission matrix.

---

## 🏢 Organization-Level Permissions

| Permission     | Org Owner | Org Admin | Billing Manager | Org Member |
| -------------- | --------- | --------- | --------------- | ---------- |
| org.manage     | ✅         | ❌         | ❌               | ❌          |
| team.create    | ✅         | ✅         | ❌               | ❌          |
| team.delete    | ✅         | ✅         | ❌               | ❌          |
| member.invite  | ✅         | ✅         | ❌               | ❌          |
| member.remove  | ✅         | ✅         | ❌               | ❌          |
| billing.manage | ✅         | ❌         | ✅               | ❌          |
| project.create | ✅         | ✅         | ❌               | ✅          |
| project.delete | ✅         | ✅         | ❌               | ❌          |

---

## 👥 Team-Level Permissions

| Permission     | Team Admin | Team Member |
| -------------- | ---------- | ----------- |
| project.create | ✅          | ✅           |
| project.update | ✅          | ✅           |
| project.delete | ✅          | ❌           |
| member.invite  | ✅          | ❌           |

---

# 🧠 Permission Resolution Logic

Permissions are evaluated in this order:

1. Org-level membership
2. Team-level membership
3. Union of granted permissions
4. Deny if none match

---

# 🔐 Authorization Flow

```mermaid
sequenceDiagram
    actor User
    participant API
    participant AuthMiddleware
    participant RBACService
    participant MongoDB

    User->>API: Request (update project)
    API->>AuthMiddleware: Validate session
    AuthMiddleware->>RBACService: Check permission
    RBACService->>MongoDB: Load memberships
    RBACService->>MongoDB: Load role permissions
    RBACService-->>API: Allow / Deny
    API-->>User: Response
```

---

# 🧩 Permission Evaluation Algorithm

```ts
async function hasPermission({
  userId,
  organizationId,
  teamId,
  permissionKey
}) {

  const memberships = await db.collection("memberships")
    .find({
      userId,
      organizationId,
      $or: [
        { teamId: null },
        { teamId }
      ]
    })
    .toArray();

  if (!memberships.length) return false;

  const roleIds = memberships.map(m => m.roleId);

  const permissions = await db.collection("rolePermissions")
    .aggregate([
      { $match: { roleId: { $in: roleIds } } },
      {
        $lookup: {
          from: "permissions",
          localField: "permissionId",
          foreignField: "_id",
          as: "permission"
        }
      }
    ])
    .toArray();

  return permissions.some(p =>
    p.permission[0].key === permissionKey
  );
}
```

---

# 🧠 Performance Optimization

To avoid repeated joins:

### Option A — Cache permissions in Redis

### Option B — Precompute effective permissions

### Option C — Store permission keys on membership (denormalized)

Example optimized membership:

```js
{
  userId,
  organizationId,
  teamId,
  roleId,
  permissions: ["project.create", "project.update"]
}
```

Enterprise systems often use denormalization.

---

# 🏗 Hierarchical Role Strategy

We can optionally support inheritance.

```mermaid
graph TD
    org_owner --> org_admin
    org_admin --> org_member
    team_admin --> team_member
```

If enabled:

* org_owner automatically inherits org_admin permissions
* store parentRoleId in roles collection

---

# 🛡 Enterprise Features Extension

Future-ready additions:

* Custom roles per organization
* Temporary roles
* Feature-flag permissions
* Attribute-Based Access Control (ABAC)

---

# 🧩 Folder Structure Extension

```
/modules
    /rbac
        permission.service.ts
        role.service.ts
        rbac.service.ts
        module-context.md
```

---

# 🔥 Security Best Practices

Always:

* Check permissions server-side
* Never trust frontend role
* Never rely only on JWT claims
* Validate organization context per request
* Log denied access attempts

---

# 🚀 Scaling Strategy

For high-scale:

* Precompute permissions per org
* Cache user-permission map
* Shard memberships by organizationId
* Use projection queries

Mongo handles millions of memberships efficiently with indexes:

```js
db.memberships.createIndex({ userId: 1, organizationId: 1 })
```

---

# 🎯 Final Architecture Summary

You now have:

✔ Fully normalized RBAC
✔ Org + Team scoped roles
✔ Extensible permission system
✔ Enterprise-ready model
✔ Clean MongoDB schema
✔ Compatible with Astro monolith
✔ Future ABAC upgrade path

---

If you'd like next, we can:

* Add **audit logging for permission changes**
* Design **custom role creation per organization**
* Add **soft delete + data retention policy**
* Or implement a **real Astro API route example using this RBAC**

What would you like to explore next?
