# Access: Model collections

Permissions are any-of lists. Preset and browse permissions are accepted aliases.

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `collection.read`, `preset.read`, or `model.browse` | Team member | List and open | `collection-permissions.ts` |
| `collection.create` or `preset.create` | Team member | Create | `collection-permissions.ts` |
| `collection.update` or `preset.update` | Team member | Update | `collection-permissions.ts` |
| `collection.delete` or `preset.delete` | Team member | Delete | `collection-permissions.ts` |

Routes require an active team. Sharing is `private`, `team`, or `org`.
