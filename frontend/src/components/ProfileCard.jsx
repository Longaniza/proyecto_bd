import { Link } from 'react-router'
import { pickImage } from '../api/spotify'
import { useAuth } from '../auth/AuthContext'

/** Encabezado con el usuario autenticado: foto, nombre de usuario y email. */
export default function ProfileCard({ user }) {
  const { nombreUsuario } = useAuth()
  const avatar = pickImage(user.images, 160)

  return (
    <section className="card profile-card">
      <div className="profile">
        {avatar ? (
          <img src={avatar} alt="" className="avatar avatar-lg" />
        ) : (
          <span className="avatar avatar-lg avatar-fallback">{nombreUsuario[0] ?? '?'}</span>
        )}
        <div>
          <h1>{nombreUsuario}</h1>
          {user.email && <p className="muted">{user.email}</p>}
          <div className="button-row">
            <Link to="/perfil" className="btn btn-secondary btn-sm">
              Editar nombre de usuario
            </Link>
            {user.external_urls?.spotify && (
              <a href={user.external_urls.spotify} target="_blank" rel="noreferrer" className="link">
                Ver perfil en Spotify ↗
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
