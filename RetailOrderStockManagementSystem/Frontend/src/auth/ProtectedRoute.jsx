import { Navigate, Outlet, useLocation} from "react-router-dom";
import {useAuth} from "./authContext";

/*
 * Route protection handoff
 *
 * The current guard does not inspect the token or check an allowed-role list.
 * Read token and role from useAuth. Redirect users without a token to the
 * existing login route and show a permission message for a disallowed role.
 *
 * Use Staff and Admin for Products, Order Creation, and Quote Summary. Use
 * Admin for Product Management. Coordinate wiring only for these four routes
 * in App.jsx. The current guard renders an Outlet, so use nested routes or
 * explicitly support children if the agreed route wiring wraps the screens.
 *
 * Coordinate with the AuthContext owner so role checks work after reload.
 * The backend remains responsible for enforcing access on direct API calls.
 *
 * Verify anonymous redirection, Staff access to the three permitted screens,
 * Admin access to all four, and Manager denial. An earlier mocked browser
 * trial passed these cases with the proposed guard. The guard is currently
 * unwired from the four screens.
 */
export default function ProtectedRoute(){
    const {role} = useAuth();
    const location = useLocation();

    if (role == null){
        return <Navigate to="/Login" state={{ from: location}} replace/>
    }
    return <Outlet/>;
}
