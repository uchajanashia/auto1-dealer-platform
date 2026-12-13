# AUTO1 browser alerts

The local preview leaves provider delivery off. A manual notification example on the saved page uses the local browser's service worker after user permission. No subscription leaves the browser for this example. No email service is involved.

## Local checks

Use Node 22.13+ with node:sqlite available. Run `npm ci`, `npm test` and `node capacity.mjs` in this directory. The tests use synthetic subscriptions, an in-memory database, a simulated worker and an injected provider. No VAPID credentials are required. From the repository root the independent HTTP tests are `python quality/discovery-check.py`, `node --test quality/discovery-host.test.mjs` and `python quality/journal-seo.py 3247` while the local demo is running.

## Service configuration

- A manual test on the saved page uses the service worker on that device. It works independently of automatic delivery and creates no server subscription.
- The automatic switch appears for supported browsers once a filter is saved and the relay is available. Enabling shares all saved filters for the current browser. Disabling or removing the final search requests deletion. Alerts apply to saved searches, not individual vehicle bookmarks.
- Run one worker with a private writable directory for SQLite. Keep the data and keys outside public files. The relay and worker support an owner-only Unix socket via AUTO1_ALERTS_SOCKET. The web process needs access to the socket only. For a local TCP deployment both processes use the same random AUTO1_ALERTS_KEY of at least 32 characters on loopback port 39481.
- Provider delivery defaults off. Set AUTO1_PUSH_DELIVERY to enabled only on the worker. Use a valid VAPID_SUBJECT and either a private VAPID_KEY_FILE containing publicKey and privateKey or VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY. Keep the key pair stable across restarts. Only publicKey is shared with the browser. Configure CORE_API_URL for the public catalog. Never log subscriptions.
- A search is checked about once an hour when the queue is current. Failed checks back off for ten minutes. The first result page establishes a baseline. Each scan samples the newest 24 entries. The worker combines matches into at most one automatic alert per subscription per rolling 24 hours. It prunes inactive registrations after 90 days and stops on provider responses 404 or 410.
- The icon opens the selected filter from storage on the current device. Clearing it restores normal search. If an installed app uses its own storage, save the filter inside that app. On iPhone use the Home Screen app for notifications.
