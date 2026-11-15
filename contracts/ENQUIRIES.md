# Customer enquiries

Core owns enquiries and their private contact data. This is a basic request inbox, not a complete CRM. No email, SMS, WhatsApp or other outbound notification is sent.

## Public submission

`POST /api/v1/enquiries` accepts JSON `{requestId,name,phone,email,subject,message,listingId,consent}` with a valid session CSRF token. `requestId` is a client-generated UUID; name is required (max100), phone normalizes to an optional leading `+` and7–15 digits (input max40), message is optional/max2000, listingId is an optional UUID, and consent must be true. A new vehicle-specific request requires a currently PUBLISHED listing. Its title is retained as a snapshot.

Success is201 `{id,state:"RECEIVED"}` with `Cache-Control:no-store`, matching `enquiry-receipt.schema.json`. The public response never includes contact data, internal notes or processing status, and there is no public read endpoint. Repeating the same normalized content and requestId returns the same receipt, including concurrent submissions and retries after the vehicle is hidden. Reusing a key for different content returns409 `REQUEST_CONFLICT`. The browser retains the pending key in memory for retries; reloading the page or changing the form starts a new request.

The Next app proxies only the fixed CSRF GET and enquiry/subscription POST endpoints. It relays HttpOnly session cookies and the CSRF header, checks POST Origin against the browser-facing authority, requires JSON and caps the streamed body at16KiB. It never stores form values in localStorage. Errors keep entered values; successful receipt clears them.

A bounded single-instance backstop allows30 POST attempts/minute per immediate remote address, with at most2048 live address buckets; rejection returns429/Retry-After60. Forwarded client-address headers are not trusted. Behind the Next proxy this can be a shared bucket, so production needs a trusted edge/shared rate limiter before scaling. This is not a comprehensive anti-spam system.

## Staff inbox

OWNER/ADMIN/MANAGER only; ANALYST has no enquiry access.

- `GET /api/v1/admin/enquiries?page=0&size=20&status=NEW`: page0..100000, size1..100, status empty or NEW/CONTACTED/CLOSED; response `{items,total,page,size}`. Sort is newest `(created_at,id)` first. Offset pagination is live, not a frozen snapshot.
- `GET /api/v1/admin/enquiries/{id}`: one private request, matching `admin-enquiry.schema.json`.
- `PUT /api/v1/admin/enquiries/{id}`: session/CSRF plus `{status,note,revision}`. Note max4000. An atomic optimistic update increments revision, updates the timestamp and writes `ENQUIRY_UPDATE` to the existing audit log without copying contact data into the audit event. A stale revision returns409.

All read/write responses are `no-store`. The staff UI shows the original message, contact phone, vehicle title, status, timestamp and internal note. It has status filtering,20-row pagination and conflict recovery. CLOSED is a workflow state, not deletion. Assignment, reminders, message history, exports and retention/deletion tooling are not implemented.

Migration V11 adds `customer_enquiry` and ordered/status indexes. A physical deletion of a linked listing nulls its ID while retaining the request/title snapshot. Existing publication, source inventory, gallery and automatic-rule settings are unchanged.

## Legacy contact and subscription parity — V12

Enquiries accept optional email (max254, trimmed/lowercased, validated) and subject (max200). Both are returned only to authorized staff and persisted by V12. Empty email/subject preserve pre-V12 idempotency fingerprints; nonempty values participate in conflict detection. The staff inbox displays both.

`POST /api/v1/subscriptions` accepts `{email,consent:true}` with session CSRF. Email is required/max254, normalized and validated. Uniform201 `{state:"RECEIVED"}`/no-store reveals neither address nor prior existence. Unique email prevents concurrent duplicates. It uses its own bounded30/min immediate-IP throttle and the same Next origin/JSON/16KiB proxy protections.

`GET /api/v1/admin/subscriptions?page=0&size=20` is OWNER/ADMIN/MANAGER-only and no-store; ANALYST and anonymous callers cannot read addresses. Page0..100000, size1..100. Response `{items,total,page,size}`; each item is `{id,email,status:"PENDING",createdAt}`. V12 adds `newsletter_request` and ordered index. This is a request list only: no outgoing email, activation, unsubscribe campaign, export or retention/deletion workflow. Existing source inventory/publication rules are unaffected.
