# Experimental browser reconnect bridge

This existing Manifest V3 extension provides an owner-initiated temporary connection handoff. It does not import or publish vehicles. It is included as application source, not required or activated by either demo.

Do not install it to try the public preview. Use the synthetic local runner described in the root README. Live provider use needs explicit authorization and the corresponding server-side reconnect configuration. Host permissions are declared in `manifest.json`; no provider credentials or captured sessions are shipped.

Run `node --test test/*.test.mjs` from this directory to check its local protocol logic. The public repository preparation does not claim a successful real browser/provider session.
