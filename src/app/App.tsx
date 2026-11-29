import { useState } from 'react'
import AuthPage from '../features/auth/pages/AuthPage'
import WorkspacePage from '../features/workspace/pages/WorkspacePage'
import './App.css'

const TOKEN_KEY = 'caloriecomp-token'

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '')

  function signIn(nextToken: string) {
    sessionStorage.setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
  }

  function signOut() {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
  }

  return <div className="app-root">
    {token
      ? <WorkspacePage token={token} onSignOut={signOut} />
      : <AuthPage onAuthenticated={signIn} />}
  </div>
}

export default App
