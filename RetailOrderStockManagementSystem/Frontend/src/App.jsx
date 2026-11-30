import { createBrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Customers from './pages/Customers.jsx';
import Orders from './pages/Orders.jsx';
import OrderDetails from './pages/OrderDetails.jsx';
import './App.css';
import Login from './pages/Login.jsx';
import Reports from './pages/Reports.jsx';
import { AuthProvider } from './auth/authContext.jsx';
import logo from './assets/logo.png';
import LogoutButton from './components/LogoutButton.jsx';
import UserRoleTag from './components/UserRoleTag.jsx'
const role = localStorage.getItem('role');
// A small button that logs the user out.
// It is its own component because only components INSIDE <AuthProvider>
// can call useAuth().
import Registry from './pages/Register.jsx';
import { useEffect, useState } from 'react';
import { ProtectedRoute, ProtectedAdminStaffRoute, ProtectedManagerAdminRoute, ProtectedManagerRoute, ProtectedAdminRoute } from './auth/ProtectedRoute.jsx'
import Products from './pages/Products.jsx';
import CreateOrder from './pages/CreateOrder.jsx';
import QuoteSummary from './pages/QuoteSummary.jsx';
import ProductManagement from './pages/ProductManagement.jsx'
import { AssignedPageFlow } from './components/AssignedPageFlow.jsx';

export default function App() {
  const location = useLocation();
  const [role, setRole] = useState('');
  useEffect(() => {
    setRole(JSON.parse(localStorage.getItem('role')));
  }, [location.pathname]);
  return (

    <div className="app-layout">
      <aside className="app-sidebar">
        <img src={logo} alt="redAcademy" className="sidebar-logo" />




        <p className="sidebar-brand">
          Retail Order
          <br />
          &amp; Stock
        </p>

        <UserRoleTag />
        
        <nav aria-label="Main navigation">
          
          {(role === "Admin" || role === "Staff") && (
            <>

              <NavLink to="/customers" className="sidebar-link">
                Customers
              </NavLink>

              <NavLink to="/products" className="sidebar-link">
                Products
              </NavLink>

              <NavLink to="/create-order" className="sidebar-link">
                Create Order
              </NavLink>

              <NavLink to="/quote-summary" className="sidebar-link">
                Quote Summary
              </NavLink>
            
            </>
            
          )}
          {role === "Admin" && (
            <NavLink to="/product-management" className="sidebar-link">Product Management</NavLink>
          )}
          {(role === "Admin" || role === "Staff") && (
            <NavLink to="/orders" className="sidebar-link">
              Orders
            </NavLink>
          )}
          {(role === "Admin" || role === "Manager") && (
            <NavLink to="/reports" className="sidebar-link">
              Reports
            </NavLink>
          )}
          {(role === "Manager") && (
            <NavLink to="/register" className="sidebar-link">
              Register
            </NavLink>
          )}
        </nav>
        <div className='logout-button'>
          <LogoutButton />
        </div>

      </aside>

      <div className="app-content">

        <AuthProvider>
          <AssignedPageFlow>
            {({ productProps, editorKey, editorProps, draftKey, draftProps, quoteProps }) => (

          <Routes>
            <Route
              path="/login"
              element={<Login />}
            />
            {/* <Route element={<ProtectedRoute/>}> */}
            <Route element={<ProtectedAdminStaffRoute />}>
              <Route
                path="/orders/:orderId"
                element={<OrderDetails />} />
              <Route path="/orders" element={<Orders />} />
              <Route
                path="/"
                element={<Navigate to="/customers" replace />}
              />

              <Route
                path="/customers"
                element={<Customers />}
              />

              <Route path="/products" element={<Products {...productProps} />} />

              <Route path="/create-order" element={<CreateOrder key={draftKey} {...draftProps} />} />

              <Route path="/quote-summary" element={<QuoteSummary {...quoteProps} />} />

            </Route>

            <Route element={<ProtectedRoute />}>
              <Route element={<ProtectedAdminRoute />}>
                <Route path="/product-management" element={<ProductManagement key={editorKey} {...editorProps} />} />
              </Route>
            </Route>

            <Route id="ManagerAdmin" element={<ProtectedManagerAdminRoute />}>
              <Route
                path="/reports"
                element={<Reports />}
              />
            </Route>
            <Route id="Manager" element={<ProtectedManagerRoute />}>
              <Route
                path="/register"
                element={<Registry />} />

            </Route>

          </Routes>
            )}
          </AssignedPageFlow>

        </AuthProvider>
      </div>

    </div>



  )
}
// export const router = createBrowserRouter([
//   {
//     path : "/",
//     element: <Navigate to="/customers" replace />
//   },
//   {
//     path: "/orders/:orderId",
//     element: <OrderDetails />
//   },
//   {
//     path: "/customers",
//     element: <Customers />
//   },
//   {
//     path: "/login",
//     element: <Login />
//   },
//   {
//     path: "/reports",
//     element: <Reports />
//   },
//   {
//     path: "*",
//     element:
//       <main>
//         <h1>Page not found</h1>
//         <Link to="/customers">Go to Customers</Link>
//       </main>
//   }
// ])
