import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { NamePrompt } from './components/NamePrompt'
import { Home } from './routes/Home'
import { DocumentPage } from './routes/DocumentPage'
import { loadUser, type LocalUser } from './lib/user'

export default function App() {
  const [user, setUser] = useState<LocalUser | null>(() => loadUser())

  // Gate everything on having an identity: awareness needs a name before the
  // provider connects, otherwise other clients briefly see an anonymous peer.
  if (!user) return <NamePrompt onDone={setUser} />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home user={user} />} />
        <Route path="/livedoc/:id" element={<DocumentPage user={user} />} />
        {/* The PRD's share panel shows /d/<id>; keep it working as an alias. */}
        <Route path="/d/:id" element={<AliasRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

function AliasRedirect() {
  const id = window.location.pathname.split('/').pop() ?? ''
  return <Navigate to={`/livedoc/${id}`} replace />
}
