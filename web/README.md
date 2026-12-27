# SignStory: the app

For developers who have just opened this folder. What SignStory is: see the [README of the project](../README.md).

```bash
cp .env.example .env.local      # then put your own values in .env.local
npm ci
npm run dev
```

| Folder | Holds |
|---|---|
| `src/app/` | The screens, and the server routes under `api/` |
| `src/components/` | The parts of the screens |
| `src/lib/` | The rules of the app, with their unit tests beside them |
| `scripts/` | Browser tests and tools |

- [Development](../docs/DEVELOPMENT.md): settings, every command, tests, deploy
- [Architecture](../docs/ARCHITECTURE.md): the parts, and why they are so
- [API](../docs/API.md): the server routes
- [User guide](../docs/USER_GUIDE.md): for students, teachers and families
