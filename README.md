# TECHNICOMBAT setup

The app uses Firebase Authentication (email/password) and Cloud Firestore for accounts, technique metadata, favorites, and reports. Video files are uploaded to Cloudinary with an unsigned upload preset.

## Run locally

Use Node.js 24.12 or newer.

1. Create a Firebase project and register a Web App.
2. Enable **Email/Password** in Authentication and create a Firestore database.
3. In Cloudinary, create an unsigned upload preset for video uploads. Restrict its allowed format to `mp4`, set its maximum file size to 25 MB, and leave transformations and incoming eager transformations disabled.
4. Copy `.env.example` to `.env` and fill in the Firebase Web App configuration plus `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET`.
5. Install the Firebase CLI if needed (`npm install -g firebase-tools`), sign in with `firebase login`, and select your project with `firebase use --add`.
6. Install and start the app:

   ```sh
   npm install
   npm run dev
   ```

The Firebase Web App API key and Cloudinary cloud name are public configuration. The unsigned upload preset is also visible to clients, so configure it with strict format, size, and transformation restrictions; never put a Cloudinary API secret in the client or `.env`.

## Free production hosting (no Firebase Blaze plan)

The website is a static Vite build. Host the generated `dist/` folder on GitHub Pages or Vercel; neither option deploys Firebase Hosting, Cloud Functions, or Firebase Storage. The app continues to use Firebase Authentication and Firestore plus Cloudinary for video files. Firebase and Cloudinary quotas and the hosting provider's free-plan terms still apply.

Build locally with:

```sh
npm ci
npm run build
```

### GitHub Pages

The included `.github/workflows/deploy-pages.yml` builds and deploys on pushes to `main`.

1. Push this project to a GitHub repository. GitHub Pages on the free GitHub plan generally requires a public repository.
2. In **Settings → Secrets and variables → Actions → Variables**, add these repository variables using the values from your local `.env`:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_CLOUDINARY_CLOUD_NAME`
   - `VITE_CLOUDINARY_UPLOAD_PRESET`
3. In **Settings → Pages**, set the source to **GitHub Actions**.
4. Push to `main` (or run the workflow manually from the Actions tab). The workflow sets Vite's base path from the repository name, so project pages such as `https://OWNER.github.io/technicombat/` load their assets correctly.
5. Add the published hostname (for example, `OWNER.github.io`) under **Firebase Console → Authentication → Settings → Authorized domains**. For a custom domain, configure that domain in GitHub Pages and use `/` as the Vite base path in the workflow.

The workflow reads the Firebase and Cloudinary values from GitHub Actions **Variables** at build time. They are public client-side configuration and will be included in the website bundle; never add a Cloudinary API secret.

### Vercel

1. Import the GitHub repository in Vercel and select **Vite** (or configure the project manually).
2. Set the build command to `npm run build` and the output directory to `dist`.
3. Add the same seven `VITE_...` environment variables listed above in **Project Settings → Environment Variables** for Production (and Preview if desired).
4. Deploy. Vercel builds the root-path version of the site by default.
5. Add the deployed hostname (for example, `technicombat.vercel.app`) under **Firebase Console → Authentication → Settings → Authorized domains**.

After adding or changing environment variables, trigger a new deployment so Vite can include them in the build.

### Firebase rules and indexes

Deploy Firestore rules and indexes separately with the Firebase CLI:

```sh
npm run deploy
```

This command deploys Firestore only, not Hosting, Storage, or Functions. It requires Firebase CLI access to the project but does not require the Blaze plan. The app's 1–10 second duration check runs in the browser and can be bypassed; Cloudinary's unsigned preset should restrict uploads to MP4 and 25 MB. Uploads are also subject to Cloudinary's free-plan quotas.

## Data model

- `users/{uid}`: private profile with display name, email, and timestamps.
- `users/{uid}/favorites/{clipId}`: one saved clip per user, keyed by clip ID.
- `techniqueClips/{clipId}`: title, sport, difficulty (1–5), uploader UID, `status: "published"`, Cloudinary `videoUrl`, browser-checked duration and file size, and `createdAt`.
- `reports/{clipId_uid}`: one report per signed-in user per clip, with reason and timestamp. Reports are not readable by clients.

All visitors can read published clips. An authenticated user can upload an MP4 up to 25 MB. The browser checks the MP4 container signature, file size, and decoded duration (1–10 seconds) before upload. After Cloudinary returns a `secure_url`, the browser immediately writes a published clip document to Firestore.

Email/password accounts are required to upload, favorite, or report. The clip feed is limited to the newest 50 published clips, and the favorites page loads up to 100 saved clips.

Firestore rules protect user profiles, favorites, and reports and restrict clip creation to signed-in users with valid metadata and a Cloudinary video URL. **Video format, size, and duration checks happen in the browser, not on a trusted server.** Because Cloudinary uploads use an unsigned preset and Firestore rules cannot verify a remote file, determined clients can bypass these checks or upload directly. The Cloudinary preset's restrictions are important; use a trusted backend validator if server-enforced duration checks become a requirement. Reports can be reviewed by trusted project administrators in Firebase Console; an in-app moderation dashboard is not included.
