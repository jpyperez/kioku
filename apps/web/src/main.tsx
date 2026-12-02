import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { SessionProvider } from './auth/session'
import { registerServiceWorker, requestPersistentStorage } from './pwa/register'
import { router } from './router'
import { SyncProvider } from './sync/sync-provider'
import { ThemeProvider } from './theme/theme-provider'

const root = document.getElementById('root')
if (!root) throw new Error('#root não encontrado')
createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <SessionProvider>
        <SyncProvider>
          <RouterProvider router={router} />
        </SyncProvider>
      </SessionProvider>
    </ThemeProvider>
  </StrictMode>,
)

void requestPersistentStorage()
void registerServiceWorker()
