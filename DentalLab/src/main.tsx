import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Icons render as inline SVG — see lib/fa-init.ts for why.
import './lib/fa-init'

// `latin-*` subset files only — the plain `400.css` etc. bundle every script
// subset (cyrillic, greek, vietnamese, ...) into one @font-face per weight.
// Harmless when fonts are loaded normally (the browser only fetches the
// unicode-range it needs), but these are inlined as base64 (assetsInlineLimit
// in vite.config.ts) to avoid a separate font request the Power Apps host can
// mishandle — inlined, every unused subset's bytes ship on every load
// regardless, which was bloating the initial CSS payload to ~750 KB for glyph
// ranges this UI (English + Arabic, which falls back to system fonts for
// these Latin-only families anyway) never renders.
import '@fontsource/outfit/latin-400.css'
import '@fontsource/outfit/latin-500.css'
import '@fontsource/outfit/latin-600.css'
import '@fontsource/outfit/latin-700.css'
import '@fontsource/outfit/latin-800.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
