
import { useAuth } from '../auth/authContext.jsx'
import '../pages/customers.css'
import { useLocation } from 'react-router-dom'

export default function UserRoleTag() {
  const { pathname } = useLocation()
  const token = localStorage.getItem('token')

  let role = null

  try {
    role = JSON.parse(localStorage.getItem('role') || 'null')
  } catch {
    return null
  }

  if (
    pathname === '/login' ||
    !token ||
    typeof role !== 'string' ||
    !role.trim()
  ) {
    return null
  }

  return (
        <div className='user-role-wrapper'>
        <label
            className="user-role-tag"
        >
            {`Logged in as ${role}`}
        </label>
        </div>
    )
}