# Working on MicroDeck

Always install and launch packaged macOS builds at /Applications/MicroDeck.app. Use `bun run package:mac` after quitting MicroDeck. Do not launch from the release directory.

Use TypeScript and keep hardware calls in the device package. Run `bun run check` and `bun run demo` before handoff. Report hardware checks separately from simulated tests. Keep personal profiles, audio clips, raw device captures and credentials out of Git.
