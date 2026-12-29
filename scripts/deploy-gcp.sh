#!/usr/bin/env bash
set -euo pipefail

# Idempotent Google Cloud Run Deployment Script for DeskMath Quant Studio
# Follows gcp-nextjs-responsive-app blueprint (Always-Free friendly defaults)

# Check the sign-in settings before any gcloud command, so a mistake changes nothing.
AUTH_REQUIRED="${AUTH_REQUIRED:-}"
ALLOWED_EMAILS="${ALLOWED_EMAILS:-}"
ACCESS_WARNING=""

case "${AUTH_REQUIRED}" in
  true)
    MISSING=""
    [[ -n "${ALLOWED_EMAILS//[[:space:],]/}" ]] || MISSING+=" ALLOWED_EMAILS"
    [[ -n "${NEXT_PUBLIC_FIREBASE_API_KEY:-}" ]] || MISSING+=" NEXT_PUBLIC_FIREBASE_API_KEY"
    [[ -n "${NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:-}" ]] || MISSING+=" NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"
    if [[ -n "${MISSING}" ]]; then
      echo "Error: AUTH_REQUIRED=true also needs:${MISSING}"
      echo "Nothing was changed. See \"Lock the app to your own Google account\" in README.md."
      exit 1
    fi
    ;;
  false)
    ACCESS_WARNING="WARNING: AUTH_REQUIRED=false turns sign-in off. Anyone with the URL can read, change and delete the data."
    ;;
  "")
    ACCESS_WARNING="WARNING: AUTH_REQUIRED was not set. A service that is already locked stays locked; otherwise anyone with the URL can read, change and delete the data."
    ;;
  *)
    echo "Error: AUTH_REQUIRED must be \"true\" or \"false\", not \"${AUTH_REQUIRED}\". Nothing was changed."
    exit 1
    ;;
esac

# The app splits on commas only, so any other separator would lock everyone out.
if [[ "${ALLOWED_EMAILS}" == *";"* || "${ALLOWED_EMAILS}" =~ [^[:space:],][[:space:]]+[^[:space:],] ]]; then
  echo "Error: separate the addresses in ALLOWED_EMAILS with commas. Nothing was changed."
  exit 1
fi

if [[ -n "${ACCESS_WARNING}" ]]; then
  echo "${ACCESS_WARNING}"
fi

RAW_DEFAULT_PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
if [[ "${RAW_DEFAULT_PROJECT}" == "(unset)" ]]; then
  RAW_DEFAULT_PROJECT=""
fi
PROJECT_ID="${PROJECT_ID:-${RAW_DEFAULT_PROJECT}}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "==> No PROJECT_ID set. Checking your existing Google Cloud projects..."
  gcloud projects list --format="table(projectId,name,projectNumber)" || true
  if [[ -t 0 ]]; then
    read -r -p "Enter an existing GCP Project ID (or a new ID to create, e.g. deskmath-$(date +%s)): " INPUT_PROJECT_ID
    PROJECT_ID="${INPUT_PROJECT_ID:-}"
    if [[ -n "${PROJECT_ID}" ]] && ! gcloud projects describe "${PROJECT_ID}" >/dev/null 2>&1; then
      echo "==> Creating new GCP project: ${PROJECT_ID}"
      gcloud projects create "${PROJECT_ID}" --name="DeskMath Quant Studio"
    fi
  fi
fi

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Error: PROJECT_ID is required."
  echo "Usage: PROJECT_ID=your-gcp-project-id GEMINI_API_KEY=optional-key ./scripts/deploy-gcp.sh"
  exit 1
fi

gcloud config set project "${PROJECT_ID}" >/dev/null

# Verify billing is linked cleanly before enabling Cloud Run / Firestore / Cloud Build
BILLING_ENABLED="$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingEnabled)' 2>/dev/null || true)"
if [[ "${BILLING_ENABLED}" != "True" && "${BILLING_ENABLED}" != "true" ]]; then
  echo ""
  echo "WARNING: Billing does not appear enabled on project '${PROJECT_ID}'."
  echo "Cloud Run, Cloud Build, and Secret Manager require a linked billing account (Always Free tier still applies)."
  echo "Link billing here: https://console.cloud.google.com/billing/linkedaccount?project=${PROJECT_ID}"
  if [[ -t 0 ]]; then
    read -r -p "Press Enter once billing is enabled (or Ctrl+C to abort)... " _
  fi
fi

REGION="${REGION:-us-central1}"
SERVICE_NAME="${SERVICE_NAME:-deskmath-quant-studio}"
AR_REPO="${AR_REPO:-deskmath-repo}"
SA_NAME="${SA_NAME:-deskmath-runner}"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
SAFE_PROJECT_SLUG="$(printf '%s' "${PROJECT_ID}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]/-/g')"
GCS_BUCKET="${GCS_BUCKET:-${SAFE_PROJECT_SLUG}-deskmath-media}"
SECRET_NAME="${SECRET_NAME:-deskmath-gemini-api-key}"
GEMINI_PRIMARY_MODEL="${GEMINI_PRIMARY_MODEL:-gemini-3.8-flash}"
GEMINI_LITE_MODEL="${GEMINI_LITE_MODEL:-gemini-3.5-flash-lite}"

echo "==> Deploying ${SERVICE_NAME} to project ${PROJECT_ID} (${REGION})"

echo "==> 1. Enabling required Google Cloud APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  firestore.googleapis.com \
  storage.googleapis.com \
  secretmanager.googleapis.com \
  texttospeech.googleapis.com \
  --project="${PROJECT_ID}"

echo "==> 2. Ensuring runtime Service Account (${SA_EMAIL}) and least-privilege IAM..."
if ! gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" \
    --display-name="DeskMath Cloud Run Runtime SA" \
    --project="${PROJECT_ID}"
  sleep 5
fi

# Only the database role covers the whole project. The bucket and the Gemini key are granted one by one
# below, so the app cannot reach the files and secrets of anything else in the project.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/datastore.user" \
  --condition=None \
  --quiet >/dev/null

echo "==> 3. Ensuring Cloud Firestore (Native mode in ${REGION})..."
if ! gcloud firestore databases describe --database="(default)" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="(default)" \
    --location="${REGION}" \
    --type=firestore-native \
    --project="${PROJECT_ID}"
fi

echo "==> 4. Ensuring Google Cloud Storage bucket (gs://${GCS_BUCKET})..."
if ! gcloud storage buckets describe "gs://${GCS_BUCKET}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${GCS_BUCKET}" \
    --location="${REGION}" \
    --default-storage-class=STANDARD \
    --uniform-bucket-level-access \
    --project="${PROJECT_ID}"
fi
gcloud storage buckets add-iam-policy-binding "gs://${GCS_BUCKET}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/storage.objectAdmin" \
  --project="${PROJECT_ID}" >/dev/null

echo "==> 5. Ensuring Artifact Registry (${AR_REPO}) with 2-image cleanup policy..."
if ! gcloud artifacts repositories describe "${AR_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${AR_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="DeskMath container images" \
    --project="${PROJECT_ID}"
fi

# A Keep policy only protects images; without a Delete policy nothing is ever removed. Both name this
# service, so other images in a shared repository are left alone. Cloud Run keeps its own copy of the
# images it runs.
TMP_POLICY="$(mktemp)"
cat > "${TMP_POLICY}" <<JSON
[
  {
    "name": "delete-old",
    "action": { "type": "Delete" },
    "condition": { "tagState": "any", "packageNamePrefixes": ["${SERVICE_NAME}"] }
  },
  {
    "name": "keep-latest-2",
    "action": { "type": "Keep" },
    "mostRecentVersions": { "packageNamePrefixes": ["${SERVICE_NAME}"], "keepCount": 2 }
  }
]
JSON
if ! gcloud artifacts repositories set-cleanup-policies "${AR_REPO}" \
  --location="${REGION}" \
  --policy="${TMP_POLICY}" \
  --project="${PROJECT_ID}" \
  --no-dry-run >/dev/null; then
  echo "WARNING: the cleanup policy could not be set, so old images will add up and may cost money."
fi
rm -f "${TMP_POLICY}"

echo "==> 6. Configuring Secret Manager (${SECRET_NAME})..."
HAS_SECRET_VERSION="false"
if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud secrets create "${SECRET_NAME}" \
    --replication-policy="automatic" \
    --project="${PROJECT_ID}"
fi
gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="${PROJECT_ID}" >/dev/null

if [[ -n "${GEMINI_API_KEY:-}" ]]; then
  printf "%s" "${GEMINI_API_KEY}" | gcloud secrets versions add "${SECRET_NAME}" --data-file=- --project="${PROJECT_ID}" >/dev/null
  HAS_SECRET_VERSION="true"
elif gcloud secrets versions access latest --secret="${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  HAS_SECRET_VERSION="true"
else
  echo "   (No GEMINI_API_KEY provided yet; deploying with built-in deterministic Quant Coach. You can add a Gemini key later in Settings.)"
fi

IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:latest"

echo "==> 7. Building container image via Google Cloud Build..."
gcloud builds submit --tag "${IMAGE_URI}" --project="${PROJECT_ID}"

echo "==> 8. Deploying to Google Cloud Run..."
# "^;^" makes ";" the separator (see "gcloud topic escaping"): it cannot appear in an email, project ID or key.
ENV_VARS="^;^NODE_ENV=production;STORAGE_BACKEND=gcp;GOOGLE_CLOUD_PROJECT=${PROJECT_ID};GCS_BUCKET_NAME=${GCS_BUCKET};GEMINI_PRIMARY_MODEL=${GEMINI_PRIMARY_MODEL};GEMINI_LITE_MODEL=${GEMINI_LITE_MODEL};ALLOW_LOCAL_AI_FALLBACK=true"

# Sent only when supplied. --update-env-vars leaves everything else on the service as it is,
# so a redeploy without these settings cannot unlock a locked service.
for NAME in \
  AUTH_REQUIRED \
  ALLOWED_EMAILS \
  NEXT_PUBLIC_FIREBASE_API_KEY \
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID \
  NEXT_PUBLIC_FIREBASE_APP_ID; do
  if [[ -n "${!NAME:-}" ]]; then
    ENV_VARS+=";${NAME}=${!NAME}"
  fi
done

DEPLOY_ARGS=(
  run deploy "${SERVICE_NAME}"
  "--image=${IMAGE_URI}"
  "--region=${REGION}"
  "--platform=managed"
  "--service-account=${SA_EMAIL}"
  "--allow-unauthenticated"
  "--min-instances=0"
  "--max-instances=2"
  "--cpu=1"
  "--memory=512Mi"
  "--concurrency=40"
  "--timeout=60"
  "--update-env-vars=${ENV_VARS}"
  "--project=${PROJECT_ID}"
)

if [[ "${HAS_SECRET_VERSION}" == "true" ]]; then
  # The one-click button stores GEMINI_API_KEY as a plain setting, which Cloud Run will not turn into a secret.
  DEPLOY_ARGS+=("--remove-env-vars=GEMINI_API_KEY" "--set-secrets=GEMINI_API_KEY=${SECRET_NAME}:latest")
fi

gcloud "${DEPLOY_ARGS[@]}"

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)')"
echo ""
echo "==> 9. Running live health smoke check..."
# New permissions can take a minute to apply, so a database that is briefly unreachable gets retries.
if ! curl -fsS --max-time 20 --retry 8 --retry-delay 10 --retry-max-time 180 --retry-all-errors "${SERVICE_URL}/api/health"; then
  echo ""
  echo "Error: the new version is deployed, but its health check fails: ${SERVICE_URL}/api/health"
  echo "See its logs: gcloud run services logs read ${SERVICE_NAME} --region=${REGION} --project=${PROJECT_ID}"
  exit 1
fi
echo ""
echo ""
echo "=================================================================="
echo "DeskMath Quant Studio is live 24/7 on Google Cloud Run!"
echo "Open on PC Chrome or iPhone Chrome: ${SERVICE_URL}"
if [[ -n "${ACCESS_WARNING}" ]]; then
  echo "${ACCESS_WARNING}"
fi
echo "=================================================================="
