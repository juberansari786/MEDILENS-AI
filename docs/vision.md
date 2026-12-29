# Camera, OCR and comparison

MediLens reads visible label text and compares photos to help the user review a medicine. It does not establish medicine identity, validate a prescription or detect whether someone took a dose. Similar medicines can look identical. Resolve uncertain or conflicting instructions with a pharmacist.

## Local mode

1. Open **Add medicine** and choose **Scan medicine** or **Upload a photo**. Use HTTPS or localhost for camera access. If access is blocked, adjust site permissions or choose a file.
2. Capture the pack front and back. Add only safely visible pill views. Keep sealed packaging closed. Use the container label for other dosage forms. Crop a tilted label by adjusting the four corners.
3. **Use photos and enter by hand** preserves selected references on the medicine record after the editor is saved. Cloud access is optional for this path. A prescription photo is never attached to a medicine.

The browser checks lighting, glare, edge contrast and resolution. These are heuristics, and legible images may be rejected or unclear ones accepted. JPEG, PNG and WebP inputs are limited to 12 MB and 50 megapixels. Images are oriented, scaled and re-encoded to JPEG without EXIF. References are the compressed images the user reviewed, not archival originals. Supported browser TextDetector and BarcodeDetector implementations provide local hints only. Unsupported browsers can use manual entry or the cloud reader.

## Enable cloud analysis

1. Apply the [Supabase migrations](cloud.md). Enable authentication and create a test user. The application requires an authenticated, active session to use the AI endpoint.
2. Configure the project origin in `VITE_APP_URL`. It must match the browser origin including the port. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Create a restricted project key at [OpenAI API keys](https://platform.openai.com/api-keys) with access to Responses. Put it in the server environment as `OPENAI_API_KEY`. Do not include keys in logs, source control or Vite client variables.
4. Set `OPENAI_VISION_MODEL` to an available image-input model with Structured Outputs. The example uses [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) as a cost-oriented starting point. As checked during implementation, [standard short-context pricing](https://developers.openai.com/api/docs/pricing) lists USD 0.10 per million input tokens and USD 0.50 per million output tokens. Image tokens and text count toward usage. Check current prices, account access and region before enabling. No clinical suitability or comparative accuracy benchmark has been established.
5. Leave `OPENAI_REVIEW_MODEL` empty unless a separate second-pass model is desired. A user must explicitly request a second analysis, which consumes quota and may incur an additional charge.
6. Run the full site with `npx vercel dev` or deploy the Vercel project with the server variables configured. Plain `npm run dev` serves the frontend only. Verify server-side routing for `/api/vision` before testing.
7. Before real use, validate accuracy with consented or synthetic test data that represents the intended lighting conditions, scripts, dosage forms, label variations, handwriting and mobile devices. Set spending controls and confirm provider data-handling terms for the intended deployment.

## Consent and privacy

At each submission the user reviews the selected still images and checks consent. Cover unrelated medicines, faces and identifiers before capture. Selected images including visible label text go through the server to the [OpenAI Responses API](https://developers.openai.com/api/docs/guides/images-vision). The app never streams video to OpenAI. The endpoint uses `store: false`. Provider abuse-monitoring logs can still retain customer content, typically for up to 30 days under default [data controls](https://developers.openai.com/api/docs/guides/your-data). Check project-specific retention, privacy and legal requirements before deployment.

Camera frames for comparison and prescription images stay transient in app memory. The separate intake screen records comparison status. Accepted medicine records contain reviewed fields and source evidence excerpts. The doctor and prescription date require an extra opt-in. Photos attached to medicine records sync to the configured private account storage when signed in.

## Decision rules

- Extraction uses [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) with a server-defined schema. The server instructs the model to ignore embedded instructions. Evidence needs a source image and a cue or quotation. Duplicate keys, unclear text and conflicting data require review. Partial expiry dates stay as text. No day, dose, schedule, or medical unit conversion is inferred.
- For a prescription, select each item separately. Resolve unclear names, strengths, written dosage and frequency first. Review quantity, timing and other fields again in the medicine editor. A scan alone creates no alarms.
- For comparison, include clear packaging with the printed name, strength and dosage form. The stored label and current label must each match the user record. If a pill reference exists, a visible pill view is required. Marking conflicts, shape differences, substantial color changes and contradictory details prevent a consistent result. This checks evidence, not authenticity.
- No successful comparison is produced for missing references, offline requests, failed camera access, refusals or invalid responses. The user can leave the flow without recording intake.

## Operations and tests

The API validates bearer tokens, checks session activity and uses server-side quota reservations. The migration limits a user to four requests per rolling minute and 30 per rolling 24 hours. Malformed or rejected images may consume a reservation. Model tokens are logged without image contents. There is a 3.3 MB request cap and at most six images including references. Repeated requests for the same image IDs within one workflow reuse the previous response. No automatic paid retries are made.

Run `npx vitest run tests/vision.test.ts tests/vision-ui.test.tsx`. These tests exercise generated pixel patterns, synthetic structured observations, authorization, consent, rejected camera access, prescription editing and mismatched-strength UI. They do not exercise a live API, real camera, autofocus, torch or on-device OCR.
