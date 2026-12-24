# Privacy and security

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

- The tokens are kept in this browser's storage (`localStorage`) on this device, and are sent only to `api.github.com`; each repo's requests carry its owner's token. Anyone who can use this browser profile could read it, so revoke it on GitHub if a device is lost.
- Make tokens for the notes repos only (*Only select repositories*), with *Contents* as the only permission.
- A local vault's notes stay on the device: in the folder you picked, or in this browser's storage (IndexedDB). They're never sent anywhere.
- A GitHub vault's copy on the device is kept the same way (IndexedDB, or the folder you picked), and only ever filled from GitHub with the same token. **Settings › This device** shows how much each takes, and drops it. When you remove a vault or disconnect, the app asks whether to delete its notes from the browser too.
- The page's Content Security Policy lets it connect to `api.github.com` and to the app's own site (for the example notes a new local vault can start with) only. There's no server, no analytics and no account of ours. (An image a note links from the web loads from that site. A PDF is shown from a copy in the page's own memory, never from another site.)
- The [AI app connector](connector.md), if you set it up, runs on your computer and reads only the vault you give it: the folder, or the repo through `api.github.com` with the token you give it, which stays in your AI app's settings.
- The app's repo holds code only. Your notes are in your repo, private if you made it private; GitHub Pages serves only the app.
- Unsaved drafts stay in this browser until saved or discarded (**Settings › This device**). The released version and the one in development share this browser's storage (the same token, settings and drafts), and each keeps its own offline copy of the app.

## Suggestions

The floating **Suggest an improvement** box is an ordinary external link. It opens Google Forms in a new tab without an opener or referring page address. Nothing is sent to Google by the app while you read or edit notes, and no note content, vault address, token or device identifier is added to the link. There is no click or submission tracking.

The form requests no name or email; that is not a promise of anonymity. Google processes the response under its own policies, the maintainer can read your response, and your words may identify you. Do not include private notes, credentials or other people's personal details. Response results are intended to remain private. Please report any unexpected sign-in, email collection or public results to the maintainer.

The alternative [GitHub issue composer](https://github.com/Snowy-Peak-Studios/commonplace-md/issues/new) requires a GitHub account. Issues and your GitHub profile are public. Both destinations are outside the app and require an internet connection. Review what you share before submitting.

If an AI prepares a link with suggestion text in it, that text reaches the provider when the link is opened, even before submission. Share only text you explicitly approved for that purpose. A plain link lets you enter it yourself.
