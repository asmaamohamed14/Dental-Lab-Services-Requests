# Dental Lab Services Requests (DentalLab Pro)

A Power Apps **Code App** (React + TypeScript + Vite) that runs the dental lab's case workflow: case requests, production step tracking, pouring tasks, remake approvals, and performance reporting.

- **Live app:** https://apps.powerapps.com/play/e/cd78a59b-e16f-e4aa-b0a1-8e450a70ed56/app/5db3b879-1e28-4125-87ae-b11f1f3f23b4
- **Status:** Live in Production

## Documentation

Full handover documentation, in English and Arabic:

- **English:** [docs/en/index.md](docs/en/index.md)
- **العربية:** [docs/ar/index.md](docs/ar/index.md)

Each covers the business process and roles (Part 1) and the architecture, data model, Power Automate flows, screens, deployment, and roadmap (Part 2).

## Quick start

```bash
git clone https://github.com/asmaamohamed14/Dental-Lab-Services-Requests.git
cd Dental-Lab-Services-Requests/DentalLab
npm install
npm run dev        # http://localhost:3000 — connects to the live Dataverse environment, no mock data
```

## Deploy

```bash
npx tsc -b --noEmit
npm run build
pac auth select --index <Code App Development profile>   # re-run this every time, see docs/en/11-deployment.md
pac code push
```

See [docs/en/05-setup.md](docs/en/05-setup.md) and [docs/en/11-deployment.md](docs/en/11-deployment.md) for the full procedure and gotchas.
