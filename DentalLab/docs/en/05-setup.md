# 5. Setup

Getting the project running on your machine.

[Back to index](index.md)

## Prerequisites

| Tool | Notes |
|---|---|
| Node.js | A current LTS version (the project's dependencies — Vite 7, TypeScript ~5.9 — require a modern Node; no exact minimum is pinned in `package.json`, see [Open Questions](../internal/open-questions.md)) |
| npm | Ships with Node.js |
| Power Platform CLI (`pac`) | Installed via `@microsoft/power-apps-cli` (a dev dependency) or globally; used for authentication and deployment |
| Git | To clone the repository |
| An IDE with TypeScript support | e.g. Visual Studio Code |
| Access to the Andalusia Power Platform tenant | A Microsoft Entra ID account with access to the "Code App Development" Dataverse environment, and a Dataverse security role with the right table privileges in the data environment (see [Data Sources](07-data-sources.md)) |

## 1. Clone the repository

```bash
git clone https://github.com/asmaamohamed14/Dental-Lab-Services-Requests.git
cd Dental-Lab-Services-Requests/DentalLab
```

## 2. Install dependencies

```bash
npm install
```

## 3. Sign in and select the correct environment

```bash
pac auth list
```

Confirm a profile pointing at the **Code App Development** environment exists; if not, create one:

```bash
pac auth create --url https://org998df960.crm4.dynamics.com
```

Select it (always do this before any deploy step, since other `pac` commands can switch the active profile):

```bash
pac auth select --index <index-of-Code-App-Development>
```

## 4. Run locally

```bash
npm run dev
```

This starts the app at `http://localhost:3000` (configured in `power.config.json`). It connects to the **live** Dataverse data environment over the network — there is no offline or mock mode, so treat data changes made during local testing as real.

## 5. Typecheck and lint

```bash
npx tsc -b --noEmit
npm run lint
```

## 6. Build

```bash
npm run build
```

Produces a production build in `./dist`.

## 7. Deploy

```bash
pac auth select --index <index-of-Code-App-Development>
pac code push
```

See [Deployment](11-deployment.md) for the full procedure, including how to point the app at a different Dataverse data environment.

[Previous: Architecture](04-architecture.md) · [Next: Project Structure](06-project-structure.md)
