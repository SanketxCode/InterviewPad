import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import ReplayPage from './pages/Replay'
import RoomPage from './pages/Room'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
        <Route path="/room/:roomId/replay" element={<ReplayPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  )
}
