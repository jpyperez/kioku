import { createAuthClient } from 'better-auth/client'

/** Cliente do Better Auth; a API responde na mesma origem em `/api/auth` (proxy no dev). */
export const authClient = createAuthClient({ basePath: '/api/auth' })
