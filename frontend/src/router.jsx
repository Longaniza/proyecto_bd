import { createBrowserRouter } from 'react-router'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import PublicOnlyRoute from './components/PublicOnlyRoute'
import Root from './components/Root'
import Callback from './pages/Callback'
import Dashboard from './pages/Dashboard'
import EditarPerfil from './pages/EditarPerfil'
import JamPage from './pages/JamPage'
import JamsPage from './pages/JamsPage'
import ErrorPage from './pages/ErrorPage'
import Login from './pages/Login'
import Registro from './pages/Registro'
import TopPage from './pages/TopPage'
import NotFound from './pages/NotFound'

export const router = createBrowserRouter([
  {
    element: <Root />,
    errorElement: <ErrorPage />,
    children: [
      // Públicas (redirigen a / si ya hay sesión)
      {
        element: <PublicOnlyRoute />,
        children: [{ path: '/login', element: <Login /> }],
      },

      // Retorno desde Spotify
      { path: '/callback', element: <Callback /> },

      // Protegidas (redirigen a /login si no hay sesión)
      {
        element: <ProtectedRoute />,
        children: [
          // Primer inicio de sesión: elegir nombre de usuario (sin el menú de la app).
          { path: '/registro', element: <Registro /> },
          {
            element: <Layout />,
            children: [
              { path: '/', element: <Dashboard /> },
              { path: '/jams', element: <JamsPage /> },
              { path: '/perfil', element: <EditarPerfil /> },
              { path: '/top/:tipo', element: <TopPage /> },
              { path: '/jams/:jamId', element: <JamPage /> },
            ],
          },
        ],
      },

      { path: '*', element: <NotFound /> },
    ],
  },
])
