# QuickLinks 2

QuickLinks is a local Windows workspace for notes, bookmarks, and structured parameters. Organize entries into collections and jump to them with `Ctrl+K`.

## Install on Windows

1. Download the Windows x64 ZIP from [Releases](https://github.com/sulfur/QuickLinks/releases/latest).
2. Extract the entire archive and open `QuickLinks.exe` from the extracted folder.
3. Set up an archive with a six-digit PIN or a password of at least 12 characters.

Link cards open the first web link in the note in your default browser. Use **Modifica** on the card to edit it. QuickLinks fetches a visible card’s favicon directly from the site and uses a link symbol if the icon is unavailable.

## Move or back up your notes

- Use **Impostazioni → Dati → Importa backup** to import notes and collections from a copy of the previous QuickLinks profile that includes its `IndexedDB` folder. Import works on a temporary local copy. An interrupted import may leave that copy in the system’s temporary directory.
- Use **Esporta** to save an encrypted archive. **Ripristina archivio cifrato** is available during setup on a new profile and requires the PIN or password that was in use when the backup was exported.
- Use a long, unique password for archives that may be copied or shared. A six-digit PIN offers less protection against someone who obtains the encrypted file.

## Develop

```sh
npm ci
npm test
npm start
```

The desktop layer handles the encrypted archive, importing, favicons, and operating system integration. The UI is split into modules for sign-in, collections, settings, and the command palette.

To build the Windows portable package after installing dependencies, run the packaging script from PowerShell.

```powershell
.\scripts\package-windows.ps1
```

## License

QuickLinks 2 is available under the [MIT License](LICENSE). The Windows ZIP includes the license and third-party notices for Electron and Chromium.