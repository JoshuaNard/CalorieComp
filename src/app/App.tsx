import { useCallback, useState } from 'react'
import AuthPage from '@/features/auth/pages/AuthPage/AuthPage'
import WorkspacePage from '@/features/workspace/pages/WorkspacePage/WorkspacePage'
import { ThemeProvider } from '@/shared/theme/ThemeProvider/ThemeProvider'
import '@/app/App.css'

const TOKEN_KEY = 'caloriecomp-token'

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '')

  const signIn = useCallback((nextToken: string) => {
    sessionStorage.setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
  }, [])

  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
  }, [])

  return <ThemeProvider><div className="app-root">
    {token ? <WorkspacePage token={token} onSignOut={signOut} /> : <AuthPage onAuthenticated={signIn} />}
  </div></ThemeProvider>
}

export default App
