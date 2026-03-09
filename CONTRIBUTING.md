# Contributing

Thanks for contributing to BananaPolish.

## Development Setup

1. Install dependencies:

```bash
npm install
```

2. Create local env file:

```bash
cp .env.example .env.local
```

On Windows PowerShell, use `copy .env.example .env.local`.

3. Set `GOOGLE_API_KEY` in `.env.local`.

4. Start the app:

```bash
npm run dev
```

## Before Opening a PR

Run the full local checks:

```bash
npm run check
```

If you changed behavior, include a short note in your PR description that explains:
- what changed
- why it changed
- how you validated it

## Pull Request Guidelines

- Keep PRs focused and small when possible.
- Update docs when behavior or setup changes.
- Prefer explicit error handling and clear user-facing error messages.
- Do not include secrets or real API keys in commits.

## Code Style

- TypeScript strictness should remain intact.
- Follow existing naming and folder patterns.
- Keep components and hooks single-purpose.

## Reporting Bugs

Use GitHub Issues and include:
- expected behavior
- actual behavior
- reproducible steps
- logs/screenshots if relevant
