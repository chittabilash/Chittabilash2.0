# Chittabilash username/password authentication deployment

This branch changes staff login from Google sign-in to admin-issued User ID + Password. Firebase custom tokens are created only by the Express backend. Firestore remains the shared source of truth, so existing products, sales, dues, and ledger documents are not migrated or deleted.

## Required deployment steps

1. Deploy the backend using the included Render Blueprint (render.yaml).
2. In Firebase Console for project platinum-battery-4drm3, create a service-account key from Project settings → Service accounts. Keep the downloaded JSON private; never commit it or send it in chat.
3. In the Render service environment, set:
   - FIREBASE_SERVICE_ACCOUNT_JSON: the complete service-account JSON
   - ADMIN_PASSWORD: a strong one-time bootstrap password (only used if the champak profile does not exist yet)
   - ADMIN_ID: champak
   - APP_ORIGIN: https://chittabilash.github.io
   - GEMINI_API_KEY: optional, for AI features
4. Ensure the service account belongs to project platinum-battery-4drm3 and has permission to access the named Firestore database ai-studio-ef747773-e84b-4866-9e86-1fe768c77719 and Firebase Authentication.
5. After Render deploys, open https://YOUR-RENDER-SERVICE.onrender.com/api/health; it should return JSON with ok: true.
6. In GitHub repository Settings → Secrets and variables → Actions → Variables, create VITE_API_BASE_URL with the Render service URL (no trailing slash), e.g. https://YOUR-RENDER-SERVICE.onrender.com. The Pages workflow uses this when building the frontend.
7. In Firebase Console → Firestore Database, select the named database ai-studio-ef747773-e84b-4866-9e86-1fe768c77719 (not the default database), open Rules, and publish the contents of firestore.rules from this branch.

## Existing data and accounts

- Existing Firestore shop data is kept in place.
- Existing staff profile and scrypt credential documents are reused.
- If the existing admin profile is present, log in with its current User ID and password. The backend bootstrap variables do not overwrite an existing account.
- The admin can continue creating staff users and resetting passwords from the app's Admin panel.
- Staff can sign in on different phones/browsers with the same credentials. Firestore listeners deliver shared live updates.
- The Firestore rules now require server-issued custom-token claims and an active staff profile. Publish the new rules before switching the live app to this build.

## Security notes

- Never put the service-account JSON or admin bootstrap password in frontend code, GitHub source files, or public GitHub Actions variables.
- Store the service-account JSON and bootstrap password only as private Render environment secrets.
- Staff password hashes are verified server-side; clients are no longer allowed to read credential documents.