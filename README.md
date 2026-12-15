# 🎨 Discord Studio
Discord Studio is an all-in-one visual customization userplugin for Vencord that transforms Discord with animated backgrounds, custom video/image wallpapers, glassmorphism blur, editable layouts, custom cursors, and hotkeys.

## ✨ Features
* **Dynamic & Custom Backgrounds**
  * Choose from built-in animated styles (**Aurora**, **Animated Gradient**, and **Particles**) with customizable color palettes, animation speed, blur, and brightness.
  * Upload and save multiple local **images, GIFs, or MP4/WebM videos** (with audio playback and volume controls) or load media via URL.
* **Glassmorphism & Theme Controls**
  * Adjust panel transparency, glass backdrop blur, panel tint color, and accent colors using built-in hex color pickers.
* **Editable Layout & Decluttering**
  * Customize corner roundness, panel spacing/gaps, sidebar width, and chat max-width.
  * Toggle compact chat mode, hide the member list, or remove Nitro, Shop, and Quests tabs.
  * Supports custom CSS injection for advanced tweaks.
* **Presets & Full Config Manager**
  * Switch instantly between built-in presets (*Glass Floating*, *Minimal Focus*, *Cozy Particles*, and *Default*).
  * Save, load, overwrite, and cycle through complete custom setups—including your selected video background and cursor.
* **Custom Mouse Cursors**
  * Pick from preinstalled vector cursors (*Neon Arrow*, *Cyber Crosshair*, *Pixel Pointer*, *Aurora Dot*), upload your own cursor library, or link a custom cursor URL with adjustable sizing.
* **Custom Keybinds & Quick HUD**
  * Bind keyboard shortcuts (default `Ctrl+K`) to toggle **Hide All** (hides Discord's UI to showcase your background), mute/unmute video audio, toggle custom cursors, or cycle saved configs.
  * Optional floating quick-toggle bar in the bottom-right corner for one-click control.
* **Performance & Playback Controls**
  * **Low RAM & CPU/GPU Mode** disables heavy blur effects and lowers particle overhead for smoother performance.
  * Option to keep animated backgrounds and MP4s running even when Discord is hidden or in the background.

## 📦 Installation
1. Build Vencord from source and navigate to your `src/userplugins` folder.
2. Create a folder named `DiscordStudio` (or place the `.tsx` file directly inside `src/userplugins`).
3. Run `pnpm build` and restart Discord.
4. Enable **DiscordStudio** under **User Settings > Vencord > Plugins**.
