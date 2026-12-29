<div align="center">

<img src="docs/banner.jpg" alt="Nyaveller’s Tavern, a modern interface for SillyTavern">

<h1>Nyaveller’s Tavern</h1>

A modern interface for [SillyTavern](https://github.com/SillyTavern/SillyTavern), on desktop and mobile.

[![Version 1.0.0](https://img.shields.io/badge/version-1.0.0-a8555f)](CHANGELOG.md)
[![SillyTavern 1.19.1 or newer](https://img.shields.io/badge/SillyTavern-1.19.1%2B-3b3b46)](https://github.com/SillyTavern/SillyTavern)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-3b3b46)](LICENSE)

[Install](#installation) · [Features](#features) · [Privacy](#privacy) · [Uninstall](#uninstall) · [Report a bug](https://github.com/Nyaveller/nyavellers-tavern/issues)

<!-- support -->
<a href="https://ko-fi.com/nyaveller"><img alt="Buy me a coffee on Ko-fi" src="https://img.shields.io/badge/Buy_me_a_coffee-a8555f?style=for-the-badge&logo=kofi&logoColor=white"></a>
<!-- /support -->

</div>

## Overview

Nyaveller’s Tavern is an extension that replaces the look and layout of SillyTavern without replacing SillyTavern itself. Your characters, chats, presets and other extensions keep working, and you can switch back to the original interface at any time.

## Features

| | |
| --- | --- |
| **Visual library** | Browse characters by artwork, search and filter by tag, and pick up your last conversation from the home screen. |
| **Guided setup** | New users choose a name, connect an AI service and start a first chat in three steps. |
| **Simple and Full modes** | Simple shows the essentials. Full gives access to every SillyTavern menu under its original name. |
| **Readable chats** | Speech, actions and thoughts are styled separately, with several layouts, fonts and color themes. |
| **Mobile layout** | A dedicated layout for phones, with navigation within reach of your thumb. |
| **Discover** (optional) | Search Chub, Wyvern and Pygmalion and add a character with one tap. |

## Screenshots

| Chat | Character page |
| --- | --- |
| ![Chat view](docs/chat.jpg) | ![Character page](docs/character.jpg) |

<p align="center"><img src="docs/phone-library.jpg" width="30%" alt="Library on a phone"> <img src="docs/phone-chat.jpg" width="30%" alt="Chat on a phone"> <img src="docs/phone-welcome.jpg" width="30%" alt="First start on a phone"></p>

<sub>Characters shown, all from Chub: [Cricket](https://chub.ai/characters/cutenotlewd/cricket-674c71b2) by cutenotlewd, [Felicia](https://chub.ai/characters/teytey/Felicia) by teytey, [Percival](https://chub.ai/characters/argalia/Percival) and [Ichitora](https://chub.ai/characters/argalia/ichitora-hoshino-a3dec2cc) by argalia, [Lara Lightland](https://chub.ai/characters/shaolan98/lara-lightland) by shaolan98, and [Setsuna](https://chub.ai/characters/bipbop/setsuna-168a6766) by bipbop. The characters and their art belong to their creators and are not included in this extension. The conversation was written for the screenshot.</sub>

## Installation

**Requirements:** SillyTavern 1.19.1 or newer. Tested with 1.19.1 and 1.20.1.

1. In SillyTavern, open **Extensions** and select **Install extension**.
2. Paste the address below, select **Install just for me**, and confirm.

```
https://github.com/Nyaveller/nyavellers-tavern
```

The interface is ready to use immediately.

### Optional: enable Discover

Browsers cannot search the character sites directly, so Discover uses a small server plugin that runs inside your own SillyTavern.

1. Open the extension's folder inside your SillyTavern folder:
   - Installed just for you: `data/default-user/extensions/nyavellers-tavern`
   - Installed for all users: `public/scripts/extensions/third-party/nyavellers-tavern`
2. Run the setup:
   - **Windows:** double-click `Set up Discover.bat`
   - **Linux and macOS:** run `./set-up-discover.sh`
3. Restart SillyTavern.

<details>
<summary>The setup cannot find SillyTavern</summary>

This happens when your data folder is stored somewhere else. Give the setup the location of SillyTavern:

```
node tools/helper.mjs install "/path/to/SillyTavern"
```

</details>

## Updating

When a new version is out, a small note appears in your library. Select **See what's new**, then **Update now**, and reload the page when it asks. Nothing is installed without you.

You can also check at any time in **Settings**, **Updates**. The note can be turned off there.

Versions before 1.1.0 do not have this note. To update from one of those, open **Extensions**, select **Manage extensions**, and use the update button next to Nyaveller’s Tavern. Then reload the page.

If Discover reports that its helper is out of date, run the Discover setup again and restart SillyTavern.

## Uninstall

**Temporarily:** select **Switch to classic** at the bottom of Settings. A button in the corner brings the interface back.

**Permanently:**

1. If you enabled Discover, run `Remove Discover.bat` on Windows, or `./set-up-discover.sh remove` on Linux and macOS.
2. Open **Extensions**, select **Manage extensions**, and delete Nyaveller’s Tavern. Tick **Also clean up extension data** to remove its settings as well.

Your characters and chats are not affected.

## Privacy

There are no accounts, no analytics, and no servers operated by this project. The extension connects to the internet only in these cases:

| When | What is contacted | What is shared |
| --- | --- | --- |
| You connect an AI service | The service you choose | Your key during setup, and your chats when you use it, as in any SillyTavern installation |
| You generate a picture | The picture service you choose | The picture description |
| The page is open, at most once a day | GitHub, to read this project's changelog and see if there is a new version. Can be turned off in Settings | Your IP address |
| You open Discover | Chub, Wyvern and Pygmalion | Your search and your IP address |
| Discover is enabled | Chub, or a public news file, at most every 6 hours, to look for the creator's new characters | Your IP address |
| You select **Show** on hidden pictures in a character's notes | The websites that host those pictures | Your IP address |

If you turned off SillyTavern's own blocking of external media, pictures in character notes load without asking.

18+ characters are hidden in Discover by default. Characters that appear to be minors are filtered from all results. The filter is automatic and can make mistakes.

<details>
<summary>What the extension changes on your computer</summary>

- It adds its own folder, and its own section in SillyTavern's settings file.
- The guided setup saves your choices, such as your name and AI service, as regular SillyTavern settings.
- If no picture service was ever selected, AI Horde is selected. Nothing is sent until you generate a picture.
- The Moonlit Echoes theme is paused while this interface is active.
- Enabling Discover adds the folder `plugins/velvet-discover` and sets `enableServerPlugins: true` in `config.yaml`. SillyTavern then runs every plugin in its `plugins` folder, so only add plugins you trust. Removing Discover restores the setting if no other plugins are installed.

SillyTavern's own files are not modified, and your installation is not opened to other people or devices.

</details>

## Characters from the creator

With Discover enabled, the extension includes a page with the creator's own public characters and shows one note in the library when a new one is released. It never appears inside chats, and 18+ characters stay hidden unless you choose to see them.

To turn it off, go to **Settings**, **From the creator**, and disable **Bots from the creator**. Nothing is loaded after that.

## Support and contributions

This is a personal project, developed and maintained by Nyaveller. Outside code contributions are not accepted, but bug reports are welcome in the [issue tracker](https://github.com/Nyaveller/nyavellers-tavern/issues). Please leave API keys and private chats out of reports and screenshots.

## License

Created by <!-- by -->Nyaveller<!-- /by --> and released under the [GNU AGPL v3.0](LICENSE), the same license as SillyTavern. Copies and modified versions must keep the credit to Nyaveller, be clearly marked as changed, and use a different name and logo. See [NOTICE.md](NOTICE.md) for the exact terms and [CREDITS.md](CREDITS.md) for fonts, backgrounds and other third-party work.

This is an independent community project and is not affiliated with the SillyTavern team, Chub, Wyvern or Pygmalion.
