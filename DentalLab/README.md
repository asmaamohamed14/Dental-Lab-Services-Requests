# Dental Lab Services Requests (DentalLab Pro)

A Power Apps **Code App** (React + TypeScript + Vite) that runs the dental lab's case workflow: case requests, production step tracking, pouring tasks, remake approvals, and performance reporting.

- **Status:** Live in Production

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
pac auth select --index <Code App Development profile>   # re-run this every time
pac code push
```
