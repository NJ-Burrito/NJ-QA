<p align="center"><a href="https://nj-burrito.github.io/NJ-QA/#try"><img src="docs/hero-en.gif" width="1000" alt="NJ-QA at work: a job starts, agents test a form in their own windows, pictures of the proof arrive, then you press Approve on a note that was not really fixed"></a></p>

<p align="center"><a href="https://nj-burrito.github.io/"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/signature/nj-signature-dark.gif"><img src="brand/signature/nj-signature-light.gif" alt="Nader Alzghoul, signature" width="260"></picture></a></p>

# Fixed doesn’t always mean fixed.

NJ-QA is a free Windows app for Claude Code. Its crew checks what was called fixed, takes a picture of the proof, and leaves the decision to you.

**[Take the decision yourself](https://nj-burrito.github.io/NJ-QA/#try)** · [Get NJ-QA](https://github.com/NJ-Burrito/NJ-QA/releases/latest) · [العربية](README.ar.md)

## The film

<a href="https://nj-burrito.github.io/NJ-QA/"><img src="docs/film-en.gif" width="720" alt="Note 07 is stamped Fixed. The crew finds that an expired licence is still accepted. You approve. On Wednesday the client tries it and is refused."></a>

Twenty-four notes say *Fixed*. The client comes on Wednesday. Note 07 was never fixed. [Watch it, 1 minute](https://nj-burrito.github.io/NJ-QA/).

<a href="https://nj-burrito.github.io/NJ-QA/#one-night"><img src="hub/img/demo-film.en.webp" width="720" alt="One night: an empty chair, and a screen where six of the crew are working"></a>

The longer one, *One night*: three services to test before eight, and one engineer. The crew works through the night, floor by floor. [Watch it, 4 minutes with voice](https://nj-burrito.github.io/NJ-QA/#one-night). Both films are in the app too, under **Settings → Demo**.

## Four buttons, all yours

| | |
|---|---|
| **Approve** | The finding is right. The draft may go out. |
| **Edit** | Right, but say it your way. |
| **Reject** | Wrong. It goes no further. |
| **Question** | Not sure yet. Ask the crew. |

Nothing is sent before you press one. No verdict comes without a picture.

## The crew

<img src="docs/crew-en.jpg" width="1000" alt="The fourteen agents of NJ-QA, each in their own room with the thing they work on">

Farid plans. Bonanza splits the work. Hamza reads the live pages first. Amin hands out the test accounts. Tariq tests like a real user. Sana hunts what nobody wrote down. Adil sends weak proof back. Nader keeps the board true. Katib drafts the report. Wafi rings when a ticket needs you. Hafiz tests again when a new version lands. Sani turns a proven path into a script. Awn looks for doors left open. Faddi takes the quick jobs.

## Start

1. [Download it](https://github.com/NJ-Burrito/NJ-QA/releases/latest) and unzip it anywhere.
2. Run `setup.cmd`. It adds only what is missing. `setup.cmd /check` shows what it would do and changes nothing.
3. Open NJ-QA, press **+**, and give it your notes, a website, an app or a document.

You need Windows 10 or 11 and your own Claude Code account. The app opens in Arabic; the switch to English is at the top.

## Good to know

- Test only what you own or may test.
- There is no NJ-QA server. Your runs stay in `NJ-QA-data` in your user folder. The agents run through your own Claude Code account.
- **Updates:** NJ-QA asks GitHub for the latest version number when it opens and tells you when there is a newer one. **Settings → Update NJ-QA → Update now** installs it, and puts the old version back if anything fails. It sends nothing about you, and one switch turns it off.
- This is the public edition. The client work it grew up on is not in it, so Sani writes a plain Playwright project for your site.

<details><summary>For developers</summary>

| Folder | What is in it |
|---|---|
| `hub/` | The app’s screens. Plain HTML, CSS and JavaScript, no build step. |
| `mcp/` | The local server the screens and Claude Code talk to. |
| `agents/`, `skills/` | The crew and the way it works. |
| `extractors/`, `presets/` | What it can read, and the rules for each kind of project. |
| `launcher/`, `tools/`, `engine/` | The Windows starter, setup, and the test browser. |
| `site/` | The website. `node tools/site.mjs` builds it around the real app. |

Built with JavaScript (Node.js), Python, C# and Playwright.

</details>

MIT licence. NJ-Font is under the SIL Open Font License.
