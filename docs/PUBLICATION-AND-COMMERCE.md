# Publication and direct book sales

InkFortress compiles the manuscript already held by its shared authoring store. Publication and commerce extend the existing Story Bible, scenes, chapters and revision workflow; they do not maintain a separate manuscript.

## Author workflow

1. Write scenes and assign them to chapters. The order of the chapter array controls chapter order; scene order within each chapter follows the manuscript scene array.
2. Review unresolved notes and mark revised scenes final in Edit.
3. Open Publish. Enter author/pen name, subtitle, language, rights, optional ISBN and description. These fields join the shared draft immediately while typing. The author name is synchronised with the book’s main metadata, including changes made from the Desk. The workspace save indicator reports persistence. The explicit Save button awaits account persistence before reporting success.
4. Review readiness. Counts derive from actual scene text, statuses and notes. Empty scenes and unresolved notes do not prevent working-draft export.
5. Export an EPUB, Word (.docx), text, Markdown or self-contained print HTML edition. Print / save PDF opens the browser print dialogue. Download a JSON project backup for the complete workspace.
6. Open Sell. Enter listing title, a unique 3–80 character lowercase address, description, currency and price. Prices are zero for free editions or 1–10,000 major currency units. Supported currencies are AUD, USD, GBP, EUR, NZD and CAD.
Listing form edits join the workspace draft while typing and survive navigation; they do not change the public product until saved as an edition.

7. Save the listing and EPUB edition. The server stores a new immutable snapshot and returns the listing to draft. Enable the sales page after review. Enabling changes listing state in the running application; it does not deploy anything.
8. Readers open `/store/<slug>`, complete the applicable free or paid checkout, and download their edition. The author can inspect order status in Sell and pause the page.

## Export contract

- Every scene is included. Scenes lacking a valid chapter are appended in an “Unassigned scenes” section, or “Manuscript” when there are no chapters.
- Story Bible chips resolve to current entity names at export time. If the entity is gone, the stored visible label survives.
- TXT and Markdown compile readable text. EPUB, DOCX and HTML retain paragraphs, line breaks, bold and italic emphasis through a strict renderer. Arbitrary source HTML, event handlers, links, scripts, styles and embedded media are excluded.
- HTML supplies a clean print stylesheet. PDF generation uses the user's browser; InkFortress does not run a PDF layout service.
- EPUB is an EPUB 3 package using stored ZIP entries, UTF-8 XML, a package manifest, spine and navigation document. It contains a title page and chapter documents. There is no DRM, cover-image embedding, print trim-size editor or external retailer distribution integration.
- DOCX is a native Office Open XML ZIP package containing document, styles and relationship parts. It uses A4 pages, paragraph styles, chapter page breaks and safe bold/italic runs, suitable for continued editing in Word-compatible applications. It does not contain editorial comments or tracked changes; those remain in the project backup.
- Full backup is the raw versioned project JSON accepted by the existing project importer. It preserves manuscript formatting, Story Bible data, storyboard, revision history and saved planning work. It is not an account/database backup and does not contain private credentials, Stripe orders or publication binaries held by the server.

## API and edition contract

Authenticated author requests use the shared API client's session and CSRF handling.

| Operation | Endpoint | Result |
| --- | --- | --- |
| Read listing and orders | `GET /api/projects/:id/product` | Current product with order records |
| Save an edition | `POST /api/projects/:id/product` | New immutable EPUB version; listing becomes draft |
| Enable or pause | `POST /api/projects/:id/product/status` | `published` or `draft` status |
| Public listing | `GET /api/store/:slug` | Published product only |
| Start reader checkout | `POST /api/store/:slug/checkout` | Free download or Stripe Checkout URL |
| Confirm paid order | `GET /api/orders/claim?session_id=...` | Server-confirmed download URL |
| Download edition | `GET /api/download/:token` | Edition associated with the fulfilled order |

Listing prices use major currency units in the API; the server stores integer minor units for checkout. Publication payloads contain EPUB filename, MIME type and base64 bytes; the server rejects files over 10 MB. The current product points to the newest saved edition. A fulfilled order remains associated with its purchased version when later editions are saved.

The storefront recognises both `/store/<slug>` and `/storefront.html?slug=<slug>`, including Stripe's callback query. A callback can claim an already purchased edition even if the author has since paused the public listing. A `session_id` alone does not unlock a download: the server verifies the payment with Stripe. The page displays test mode when supplied by the server. A failed or cancelled checkout is not presented as a sale.

## Connection and operational limits

No live payment or AI credentials were available to this implementation task. Connection status is read from the server; absent credentials are shown as unconfigured. Free book delivery works through the application server without Stripe. Paid listings require server configuration for `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `PUBLIC_BASE_URL`. Keep those values outside committed source. Stripe webhook delivery and publicly reachable callback URLs require an operational host configured separately.

No application deployment was performed. This document describes application behaviour, not evidence of a live commercial launch. No live payment, external retailer acceptance, outbound marketing campaign or real customer order is claimed.

Tax calculation, shipping, physical books, marketplace distribution, author payouts across independent sellers, refund initiation and customer email delivery are not implemented by these publication modules. Stripe connection belongs to this application operator; it is not a Stripe Connect multi-vendor marketplace. Book marketing and launch materials remain author-reviewed work, with no automatic external publication implied.

## Verification evidence

`verify/exports.test.mjs` exercises chapter ordering, retained unassigned scenes, current entity labels, JSON roundtrip, HTML escaping, safe emphasis EPUB manifest/navigation/spine structure and DOCX package/relationships/emphasis/content ordering. During implementation, Python's ZIP reader independently verified generated CRC values and its XML parser parsed each EPUB XML/XHTML/OPF entry. The DOCX package was also independently parsed through Python’s XML reader and opened with python-docx, including its bold and italic text runs. This is structural verification, not an external EPUBCheck certification or a guarantee of acceptance by a particular book retailer. Browser interaction and backend test results are recorded separately by the integration owner.
