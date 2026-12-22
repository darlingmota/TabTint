# Contributing to TabTint

Thanks for taking the time to help improve TabTint. Because websites build headers in many different ways (gradients, sticky navbars, layered canvases, and dynamic hydration), real-world reports and small PRs make a big difference.

## Reporting a Broken Site

If a website stays white/gray or picks the wrong tab bar color, please open an issue using the [Broken Site template](.github/ISSUE_TEMPLATE/broken-site.md) and include:

- The exact site URL
- Your Safari and macOS version
- Whether you are in Light Mode or Dark Mode (and whether `NSRequiresAquaSystemAppearance` is set)
- What color you expected vs. what Safari showed

## Improving Color Sampling or UI

1. Fork the repository and create a branch from `main`.
2. Make your changes in `extension/` and/or `userscript/safari-tab-tint.user.js`.
3. Keep the code dependency-free, local-only, and readable — no external requests or tracking.
4. Verify syntax with `node --check` on any modified `.js` files and test on at least a few real websites in Safari.
5. Open a pull request describing what you changed and which sites it fixes.
