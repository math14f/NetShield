# Privacy Policy for NetShield
**Last Updated:** 22 December 2026

NetShield ("the extension") is committed to protecting student and user privacy. NetShield is a local-first web filtering tool built for schools and does not collect, store, transmit, or sell any personal data or browsing activity.

## Data Collection
We do **not** collect:
- Browsing history or search queries.
- Logs of which sites are blocked or allowed.
- Personally identifiable information (PII) such as name, email, school account, or IP address.
- Analytics, telemetry, crash reports, or advertising identifiers.

## Local Processing
- **Content, script, and AI analysis:** All page inspection (detecting proxies, browser games, illegal streaming/piracy, chatroulettes, NSFW imagery, and AI services) and the built-in 6-class local AI model (3.77 MB) run **100% locally** inside the browser. No page content or screenshots are ever sent outside the device.
- **No remote code:** The extension never downloads or executes remote code.
- **Search engine controls:** SafeSearch (`enforceSafeSearch`) and Google AI search controls (`googleAiMode`) are applied locally via browser rules and local DOM filtering.

## Network Requests
NetShield does not communicate with any developer-controlled servers. External requests occur **only** in two strictly limited cases:
1. **Administrator-configured lists:** Fetching plain text/CSV blocklists and allowlists from URLs defined by the school administrator (`remoteBlocklistUrl` / `remoteAllowlistUrl`). No user or student data is included.
2. **Optional break-time clock check:** Only when the administrator configures break times (`allowanceWindows`), the extension sends a minimal `HEAD` request to `https://www.google.com` solely to read the HTTP `Date` response header and prevent local clock tampering. No user, tab, or URL data is sent.

## How We Use Permissions
- `declarativeNetRequest` / `declarativeNetRequestFeedback`: Applies local blocking, SafeSearch, and search-mode rules in the browser without transmitting web traffic externally.
- `storage`: Reads administrator-managed Google Admin policies (`chrome.storage.managed`) and caches local rule/allowlist state (`chrome.storage.local`).
- `alarms`: Periodically refreshes blocking rules, administrator lists, and break-time schedules (`allowanceWindows`).
- `tabs`: Inspects the top-level URL of tabs to apply school allowlist protection, prevent Back-button/BFCache bypasses in memory only (cleared automatically, never written to disk), and redirect blocked pages to the built-in `blocked.html`.
- `notifications`: Displays local desktop notifications (for example, warning 5 minutes before a break ends).
- `host_permissions` (`<all_urls>`): Required so local filtering rules, content scanners, and search controls can operate across websites.

## Contact
If you have any questions about this privacy policy or NetShield, please open an issue in this GitHub repository: https://github.com/math14f6/NetShield/issues
