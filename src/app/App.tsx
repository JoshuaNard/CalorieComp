import { useCallback, useState } from 'react'
import AuthPage from '@/features/auth/pages/AuthPage/AuthPage'
import WorkspacePage from '@/features/workspace/pages/WorkspacePage/WorkspacePage'
import { ThemeProvider } from '@/shared/theme/ThemeProvider/ThemeProvider'
import '@/app/App.css'

const TOKEN_KEY = 'caloriecomp-token'

/**
 * The sign-in lives in localStorage so it survives closing the installed app; iOS clears
 * sessionStorage whenever a Home Screen app is closed. Older sign-ins in sessionStorage move over.
 */
function savedToken() {
  const legacy = sessionStorage.getItem(TOKEN_KEY)

  if (legacy) {
    localStorage.setItem(TOKEN_KEY, legacy)
    sessionStorage.removeItem(TOKEN_KEY)
  }

  return localStorage.getItem(TOKEN_KEY) ?? ''
}

function App() {
  const [token, setToken] = useState(savedToken)

  const signIn = useCallback((nextToken: string) => {
    localStorage.setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
  }, [])

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
  }, [])

  return (
    <ThemeProvider>
      <div className="app-root">
        {token ? <WorkspacePage token={token} onSignOut={signOut} /> : <AuthPage onAuthenticated={signIn} />}
      </div>
    </ThemeProvider>
  )
}

export default App
