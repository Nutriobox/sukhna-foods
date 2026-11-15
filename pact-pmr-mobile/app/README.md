# App — Expo (phone + web)

React Native + TypeScript (expo-router). Same code runs on iOS, Android and web.

## Screens

- **Sign in** — operator name (placeholder auth).
- **Plan Production** — pick a date → group is found/created → **Add product (BOM)**
  from the autofetched list → edit the table (Stage 1/2 qty, batches) with the
  secondary-packaging row auto-shown → **Submit** → **Post to PACT**.
- **Submitted** — every submitted group, expandable to jobs and their batch PMRs,
  each showing its PACT **Job No / PMR No**.

## Run

```bash
cd app
npm install
cp .env.example .env     # defaults to the local server at http://localhost:4000
npx expo start
```

- Press **`w`** for web, **`a`**/**`i`** for an emulator, or scan the QR with **Expo Go**.
- Make sure the API is running: either `node ../backend/local-server.js` (no AWS)
  or set `EXPO_PUBLIC_API_URL` to your deployed `ApiUrl`.

> On a physical phone, `localhost` points at the phone, not your PC — use your PC's
> LAN IP (e.g. `http://192.168.1.20:4000`) in `.env`, or use the deployed URL.

## Checks

```bash
npm run typecheck     # tsc --noEmit (passes)
```

## Before production
- Replace placeholder sign-in (`src/session.tsx`) with **Amazon Cognito**.
- Add a native date picker (`@react-native-community/datetimepicker`).
- Build with EAS (`eas build`) for the stores; web deploys as a static export.
