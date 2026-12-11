import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/noto-sans-telugu'
import '@fontsource-variable/noto-sans-devanagari'
import '@fontsource-variable/noto-serif-telugu'
import '@fontsource-variable/noto-serif-devanagari'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n'
import './styles/index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

