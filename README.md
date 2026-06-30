# MyApp DevOps Project — Setup Guide

A working sample project for the pipeline:
**Azure Repos → Build Pipeline → Docker Image → Docker Hub → ARM (QA/Prod) → AKS**

This app was tested locally and confirmed working (Express server returning JSON on `/` and `/health`).

## What's in this project
```
myapp-devops-project/
├── server.js                  # Sample Express app
├── package.json
├── Dockerfile                 # Multi-stage build
├── azure-pipelines.yml        # CI pipeline: build + push to Docker Hub
└── deploy/
    ├── arm/
    │   ├── azuredeploy.json                  # ARM template (App Service)
    │   ├── azuredeploy.parameters.qa.json
    │   └── azuredeploy.parameters.prod.json
    └── k8s/
        ├── deployment.yaml                   # For the AKS phase
        └── service.yaml
```

## Step 1 — Test locally (optional but recommended)
```bash
npm install
node server.js
# visit http://localhost:3000 and http://localhost:3000/health
```

Test the Docker build locally if you have Docker installed:
```bash
docker build -t myapp:test .
docker run -p 3000:3000 myapp:test
```

## Step 2 — Push to Azure Repos
```bash
git init
git add .
git commit -m "Initial commit: sample app + pipeline + ARM/K8s manifests"
git remote add origin <your-azure-repos-url>
git push -u origin main
```

## Step 3 — Find-and-replace these placeholders before running the pipeline
Search the whole project for `yourusername` and `CHANGEME` and replace with your real values:

| Placeholder | File(s) | Replace with |
|---|---|---|
| `yourusername/myapp` | `azure-pipelines.yml`, `deploy/arm/*.json`, `deploy/k8s/deployment.yaml` | Your actual Docker Hub `username/repo` |
| `myapp-qa-CHANGEME` | `azuredeploy.parameters.qa.json` | A globally unique App Service name |
| `myapp-prod-CHANGEME` | `azuredeploy.parameters.prod.json` | A globally unique App Service name |
| `dockerhub-connection` | `azure-pipelines.yml` | Only if you name your service connection differently |

## Step 4 — Create the Docker Hub service connection
Azure DevOps → Project Settings → Service connections → New → **Docker Registry** → Docker Hub → enter your Docker Hub username + an access token (Docker Hub → Account Settings → Security → New Access Token). Name it `dockerhub-connection`.

## Step 5 — Run the CI pipeline
Azure DevOps → Pipelines → New Pipeline → Azure Repos Git → select this repo → it should auto-detect `azure-pipelines.yml`. Run it.

Check Docker Hub afterward — you should see your image with two tags: a build-ID tag and `latest`.

## Step 6 — Create Azure resource groups
```bash
az login
az group create --name rg-myapp-qa --location eastus
az group create --name rg-myapp-prod --location eastus
```

## Step 7 — Create the Azure service connection (for ARM/AKS deployment)
Azure DevOps → Project Settings → Service connections → New → **Azure Resource Manager** → Service principal (automatic) → select your subscription → name it `azure-subscription-connection`.

## Step 8 — Build the Release pipeline (QA → Prod with approval gate)
Azure DevOps → Pipelines → Releases → New pipeline → add the CI build as the artifact source → create two stages:

- **QA stage**: ARM Template Deployment task
  - Azure RM connection: `azure-subscription-connection`
  - Resource group: `rg-myapp-qa`
  - Template: `$(System.DefaultWorkingDirectory)/manifests/arm/azuredeploy.json`
  - Parameters: `$(System.DefaultWorkingDirectory)/manifests/arm/azuredeploy.parameters.qa.json`

- **Prod stage**: same task type, pointed at `rg-myapp-prod` and the `.prod.json` parameters file. Add a **pre-deployment approval** on this stage (Releases → Prod stage → Pre-deployment conditions) so production only deploys after manual sign-off.

Trigger a release. Confirm the App Service appears in each resource group and is serving the app.

## Step 9 — (Stretch goal) Deploy to AKS instead
```bash
az aks create --resource-group rg-myapp-prod --name myapp-aks --node-count 2 --enable-managed-identity --generate-ssh-keys
az aks get-credentials --resource-group rg-myapp-prod --name myapp-aks
kubectl apply -f deploy/k8s/deployment.yaml
kubectl apply -f deploy/k8s/service.yaml
kubectl get service myapp-service   # wait for EXTERNAL-IP, then curl it
```

You can also add a `KubernetesManifest@1` task to a pipeline stage to automate this instead of running `kubectl apply` manually — see the earlier runbook for that YAML snippet.

## Troubleshooting
- **Docker push fails with auth error** → service connection token expired or wrong permissions; regenerate the Docker Hub access token.
- **ARM deployment fails with "name already exists"** → App Service names are globally unique across Azure; change `webAppName` in the parameters file.
- **App Service shows default page, not your app** → check `WEBSITES_PORT` matches the port your app listens on (3000 here), and confirm the image tag in the parameters file matches what was actually pushed.
- **AKS LoadBalancer stuck at `<pending>`** → this is normal for 1-3 minutes while Azure provisions a public IP; just wait and re-run `kubectl get service`.
