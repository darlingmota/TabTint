<div align="center">

# TabTint

**Restore vibrant, matching tab bar colors in Safari's Compact Tab Bar on macOS.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%C2%B7%20Safari%2027-000000.svg?style=flat)](#install)
[![GitHub Stars](https://img.shields.io/github/stars/darlingmota/TabTint?style=flat)](https://github.com/darlingmota/TabTint/stargazers)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Local%20%C2%B7%20No%20Tracking-2ea44f.svg?style=flat)](#features)

![TabTint on 18 websites in Safari](assets/sites.png)

</div>

## Why This Exists

Safari's Compact Tab Bar has a built-in feature that tints the top bar to match the website you are visiting. When it works, the browser frame blends straight into the page and looks remarkably clean and modern.

The problem is that on most websites, it does not work. Unless a page sets a specific `theme-color` meta tag or has a solid top background Safari happens to like, the tab bar falls back to flat white or gray. On top of that, macOS Dark Mode suppresses brighter tints altogether.

Something this clean should just work out of the box. TabTint samples the actual rendered color at the top edge of the page and feeds it to Safari's native tinting engine so your tab bar matches the site automatically.

## Features

- **Automatic top-edge sampling:** Reads the visible background color across the top of the page (including gradients and fixed headers) and updates as you navigate or scroll.
- **Per-site controls:** Choose between **Auto (Match Top Edge)**, **Prefer Brand `theme-color`**, **Custom Color**, or **Off** for any domain from the extension popup.
- **Adjustable sampler height:** Pick between `7 px`, `12 px` (default), `16 px`, or `20 px` in the popup if a site needs a thinner or taller trigger strip.
- **100% local and private:** Runs entirely inside your browser with zero tracking, analytics, or network requests.

## Install

You can install TabTint in about two minutes as a userscript, or build the full Safari Web Extension with the popup UI in Xcode using a free Apple ID.

### Option 1: Userscript (Fastest — ~2 minutes)

1. Install the free **[Userscripts](https://apps.apple.com/app/userscripts/id1463298887)** extension from the Mac App Store.
2. Enable **Userscripts** in **Safari → Settings → Extensions** and allow it on every website.
3. Click the **Userscripts** icon in Safari's toolbar, open the editor, and create a new script.
4. Paste the contents of [`userscript/safari-tab-tint.user.js`](userscript/safari-tab-tint.user.js) and save (`Cmd + S`).
5. Reload any tab to see the tab bar match the page. Press **`Ctrl + Option + T`** at any time to toggle tinting on or off.

### Option 2: Safari Web Extension via Xcode (Free Apple ID)

1. Clone the repository:
   ```bash
   git clone https://github.com/darlingmota/TabTint.git
   cd TabTint
   ```
2. Open `xcode/Safari Tab Tint/Safari Tab Tint.xcodeproj` in Xcode.
3. Select the **Safari Tab Tint** project in the navigator, then for **both** targets (**`Safari Tab Tint`** and **`Safari Tab Tint Extension`**):
   - Open **Signing & Capabilities**.
   - Select your **Personal Team** (free Apple ID works fine).
   - If Xcode reports a bundle identifier conflict, change the bundle identifier prefix to something unique (for example, `com.yourname.SafariTabTint` and `com.yourname.SafariTabTint.Extension`).
4. Press **`Cmd + R`** to build and run the app.
5. In Safari, open **Settings → Advanced** and check **Show features for web developers**, then enable **Develop → Allow Unsigned Extensions**.
   > **Note:** Unless signed with a paid Apple Developer account, macOS resets **Allow Unsigned Extensions** whenever Safari restarts. Re-enable it in the **Develop** menu after relaunching Safari.
6. Open **Safari → Settings → Extensions**, turn on **Safari Tab Tint**, and set permissions to **Always Allow on Every Website**.

## Optional: Dark Mode Fix (Reversible)

In macOS Dark Mode, Safari mutes or ignores lighter and brighter tab bar colors. If you want vibrant tints to show up while keeping the rest of macOS in Dark Mode, you can run Safari in Aqua (Light) appearance:

```bash
defaults write com.apple.Safari NSRequiresAquaSystemAppearance -bool YES && killall Safari
```

To revert Safari back to following your system appearance at any time:

```bash
defaults delete com.apple.Safari NSRequiresAquaSystemAppearance && killall Safari
```

## Tested Websites

All 18 sites below were verified in Safari with their measured tab bar colors:

| Website | Domain | Verified Tab Hex |
| --- | --- | --- |
| [KitKat](https://www.kitkat.com/) | `kitkat.com` | `#db1024` |
| [Reese's](https://www.hersheyland.com/reeses) | `hersheyland.com` | `#3f000b` |
| [Safari Color Tinting Demo](https://safari-color-tinting.pages.dev/) | `safari-color-tinting.pages.dev` | `#e63b7a` |
| [UPS](https://www.ups.com/) | `ups.com` | `#ffc403` |
| [Whatnot](https://www.whatnot.com/) | `whatnot.com` | `#ffe415` |
| [Crunchyroll](https://www.crunchyroll.com/) | `crunchyroll.com` | `#ece1c2` |
| [Dropbox](https://www.dropbox.com/) | `dropbox.com` | `#def29f` |
| [Heineken](https://www.heineken.com/) | `heineken.com` | `#005e1f` |
| [DigitalOcean](https://www.digitalocean.com/) | `digitalocean.com` | `#104b55` |
| [Glossier](https://www.glossier.com/) | `glossier.com` | `#0600ff` |
| [Walmart](https://www.walmart.com/) | `walmart.com` | `#0053e2` |
| [Discord](https://discord.com/) | `discord.com` | `#1a2081` |
| [Zoom](https://www.zoom.com/) | `zoom.com` | `#0d1d58` |
| [The Guardian](https://www.theguardian.com/) | `theguardian.com` | `#010f24` |
| [Steam](https://store.steampowered.com/) | `store.steampowered.com` | `#1f2a35` |
| [FedEx](https://www.fedex.com/) | `fedex.com` | `#4d148c` |
| [Firefox](https://www.firefox.com/) | `firefox.com` | `#210340` |
| [Chess.com](https://www.chess.com/) | `chess.com` | `#302e2b` |

## Troubleshooting

- **Tab bar stays white or gray:** Make sure **Compact Tab Bar** is enabled in **Safari → Settings → Tabs**, and check that **Show color in compact tab bar** is turned on. If you use macOS Dark Mode, try the optional Dark Mode fix above.
- **Extension disappears after restarting Safari:** macOS automatically turns off **Develop → Allow Unsigned Extensions** on every Safari relaunch for locally signed extensions. Turn it back on in the **Develop** menu and re-check the extension in **Safari → Settings → Extensions**.
- **Color looks stale after navigating on a single-page app:** Click the extension icon and hit **Re-sample Page**, or reload the tab.
- **Xcode bundle ID conflict during signing:** Change the Bundle Identifier for both `Safari Tab Tint` and `Safari Tab Tint Extension` under **Signing & Capabilities** so they are unique to your Apple ID team.

## Uninstall

- **Userscript:** Open the **Userscripts** editor in Safari and delete `Safari Tab Tint`.
- **Safari Web Extension:** Turn off **Safari Tab Tint** in **Safari → Settings → Extensions**, then delete the **Safari Tab Tint** app from your `Applications` folder (or Xcode's build output).
- **Dark Mode setting (if applied):** Run:
  ```bash
  defaults delete com.apple.Safari NSRequiresAquaSystemAppearance && killall Safari
  ```

## Contributing & License

Found a website where the tab bar stays white or picks the wrong color? Open a [Broken Site report](.github/ISSUE_TEMPLATE/broken-site.md) or check [`CONTRIBUTING.md`](CONTRIBUTING.md) if you want to submit a pull request.

Released under the [MIT License](LICENSE).

---

*If TabTint brought color back to your Safari tab bar, consider giving the repo a star.*
