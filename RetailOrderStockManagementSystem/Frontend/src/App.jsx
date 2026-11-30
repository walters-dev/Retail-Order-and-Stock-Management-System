import {
  createBrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
} from 'react-router-dom';
import Customers from './pages/Customers.jsx';
import Products from './pages/Products.jsx';
import ProductManagement from './pages/ProductManagement.jsx';
import CreateOrder from './pages/CreateOrder.jsx';
import QuoteSummary from './pages/QuoteSummary.jsx';
import Orders from './pages/Orders.jsx';
import OrderDetails from './pages/OrderDetails.jsx';
import Login from './pages/Login.jsx';
import Reports from './pages/Reports.jsx';
import Register from './pages/Register.jsx';
import logo from './assets/logo.png';
import { AuthProvider, useAuth } from './auth/authContext.jsx';
import { useAssignedPageFlow } from './pages/useAssignedPageFlow.js';
import './App.css';

function RequireRole({ roles, children }) {
  const { token, role } = useAuth();

  if (!token) return <Navigate to="/login" replace />;
  if (!roles.includes(role)) return <p>Access denied.</p>;

  return children;
}

function AppWorkspace() {
  const { role } = useAuth();
  const { productProps, editorKey, editorProps, draftKey, draftProps, quoteProps } = useAssignedPageFlow();

  return (
    <div className="app-content">
      <Routes>
        <Route path="/" element={<Navigate to={role === 'Manager' ? '/reports' : '/customers'} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/customers" element={<RequireRole roles={['Admin', 'Staff']}><Customers /></RequireRole>} />
        <Route path="/orders" element={<RequireRole roles={['Admin']}><Orders /></RequireRole>} />
        <Route path="/orders/:orderId" element={<RequireRole roles={['Admin', 'Staff']}><OrderDetails /></RequireRole>} />
        <Route path="/reports" element={<RequireRole roles={['Admin', 'Manager']}><Reports /></RequireRole>} />
        <Route path="/register" element={<RequireRole roles={['Manager']}><Register /></RequireRole>} />
        <Route
          path="/products"
          element={
            <RequireRole roles={['Admin', 'Staff']}>
              <Products {...productProps} />
            </RequireRole>
          }
        />
        <Route
          path="/product-management"
          element={
            <RequireRole roles={['Admin']}>
              <ProductManagement key={editorKey} {...editorProps} />
            </RequireRole>
          }
        />
        <Route
          path="/create-order"
          element={
            <RequireRole roles={['Admin', 'Staff']}>
              <CreateOrder key={draftKey} {...draftProps} />
            </RequireRole>
          }
        />
        <Route
          path="/quote-summary"
          element={
            <RequireRole roles={['Admin', 'Staff']}>
              <QuoteSummary {...quoteProps} />
            </RequireRole>
          }
        />
        <Route
          path="*"
          element={
            <main>
              <h1>Page not found</h1>
              <Link to="/">Go to home</Link>
            </main>
          }
        />
      </Routes>
    </div>
  );
}

function AppShell() {
  const { token, role, logout } = useAuth();
  const canWorkWithOrders = token && ['Admin', 'Staff'].includes(role);
  const isAdmin = token && role === 'Admin';
  const isManager = token && role === 'Manager';

  return (

    <div className="app-layout">
      <aside className="app-sidebar">
        <img src={logo} alt="redAcademy" className="sidebar-logo" />
        <p className="sidebar-brand">
          Retail Order
          <br />
          &amp; Stock
        </p>

        {token && role && (
          <div className="user-role-wrapper">
            <span className="user-role-tag">Logged in as {role}</span>
          </div>
        )}

        <nav aria-label="Main navigation">
          {canWorkWithOrders && (
            <>
              <NavLink to="/customers" className="sidebar-link">Customers</NavLink>
              <NavLink to="/products" className="sidebar-link">Products</NavLink>
            </>
          )}
          {isAdmin && (
            <NavLink to="/product-management" className="sidebar-link">Product Management</NavLink>
          )}
          {canWorkWithOrders && (
            <>
              <NavLink to="/create-order" className="sidebar-link">Create Order</NavLink>
              <NavLink to="/quote-summary" className="sidebar-link">Quote Summary</NavLink>
            </>
          )}
          {isAdmin && <NavLink to="/orders" className="sidebar-link">Orders</NavLink>}
          {(isAdmin || isManager) && (
            <NavLink to="/reports" className="sidebar-link">Reports</NavLink>
          )}
          {isManager && <NavLink to="/register" className="sidebar-link">Register</NavLink>}
        </nav>

        {token && (
          <button type="button" className="sidebar-logout" onClick={logout}>Log out</button>
        )}
      </aside>

      <AppWorkspace />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

/* eslint-disable react-refresh/only-export-components */
export const router = createBrowserRouter([
  { path: '/*', element: <App /> },
]);