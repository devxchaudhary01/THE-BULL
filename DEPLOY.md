# Deploying The Bull (Google Cloud Run + MongoDB Atlas)

One container serves both the API and the built React app.

## 1. Database: MongoDB Atlas (free tier works to start)
1. Create a cluster at https://cloud.mongodb.com → choose region **Mumbai (ap-south-1)**.
2. Database Access → add a user with a strong password.
3. Network Access → allow `0.0.0.0/0` (Cloud Run has no fixed IP), or set up VPC peering later.
4. Copy the connection string, e.g. `mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/thebull`.

## 2. Google Cloud project
```sh
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

## 3. Secrets (never commit these)
```sh
# JWT secret: 48 random bytes
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))" | gcloud secrets create JWT_SECRET --data-file=-
printf '%s' 'mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/thebull' | gcloud secrets create MONGO_URI --data-file=-
```
Grant the Cloud Run service account access: `roles/secretmanager.secretAccessor`.

## 4. Build & deploy (from the repo root)
```sh
gcloud run deploy the-bull \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-secrets JWT_SECRET=JWT_SECRET:latest,MONGO_URI=MONGO_URI:latest,ANGEL_API_KEY=ANGEL_API_KEY:latest,ANGEL_CLIENT_CODE=ANGEL_CLIENT_CODE:latest,ANGEL_PIN=ANGEL_PIN:latest,ANGEL_TOTP_SECRET=ANGEL_TOTP_SECRET:latest \
  --min-instances 1 --max-instances 1 --no-cpu-throttling --memory 1Gi
```
- `--min-instances 1 --no-cpu-throttling`: the server-side **order engine** (Limit / SL-M / Target / Stop-loss) runs every 3 s, so the instance must stay alive with CPU even between requests.
- `--max-instances 1`: one engine. Several instances would be safe (versioned saves) but wasteful; to scale out later, move the engine to its own service.
- `--memory 1Gi`: the F&O instrument master (~70k contracts) is held in memory.

Angel One secrets (live option chain / OI / Greeks / option candles):
```sh
printf '%s' 'YOUR_SMARTAPI_KEY' | gcloud secrets create ANGEL_API_KEY --data-file=-
printf '%s' 'YOUR_CLIENT_ID'    | gcloud secrets create ANGEL_CLIENT_CODE --data-file=-
printf '%s' 'YOUR_4_DIGIT_PIN'  | gcloud secrets create ANGEL_PIN --data-file=-
printf '%s' 'YOUR_TOTP_BASE32'  | gcloud secrets create ANGEL_TOTP_SECRET --data-file=-
```
Without them the app still works: expiries, strikes and lots are real; premiums are calculated.

Check: `https://<service-url>/api/health` → `{"ok":true,"db":true}`

## 5. Custom domain
Cloud Run → Manage custom domains → map e.g. `thebull.in`, then add the DNS records it shows. HTTPS is automatic.

## Local development
```sh
cp backend/.env.example backend/.env     # fill in values
npm install && npm --prefix backend install
npm run server        # API on :5000
npm run dev           # UI on :5173 (proxies /api to :5000)
```

## Before a public / commercial launch
- **Market data licence**: the app uses Yahoo Finance's unofficial endpoint (`backend/lib/yahoo.js`), which is not licensed for commercial use. Switch to a licensed feed (NSE-authorised data vendor or a broker API) — only that one file needs to change.
- **Option data** comes from Angel One SmartAPI when configured. SmartAPI market data is licensed for the account holder's own use — for a public multi-user product, confirm redistribution terms with Angel One or use a licensed data vendor.
- Add Terms of Use + Privacy Policy pages, and keep the "paper trading, not investment advice" disclaimers. Offering real trading or advice needs SEBI registration / a broker partnership.
- Rotate any secret that was ever committed to git.
