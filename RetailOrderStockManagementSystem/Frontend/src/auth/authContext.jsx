import { useState, useContext, createContext } from 'react'
import { useNavigate } from 'react-router';
//import { defineConfig } from '../../vite.config'

const AuthContext = createContext();
const TOKEN_KEY = "token";
const ROLE_KEY = "role";

/*
 * Auth handoff
 *
 * Login saves the previous role from React state. Save JSON.stringify(result.role)
 * alongside result.token after validating both values. Otherwise a reload can
 * restore the wrong role even though the bearer token is valid.
 *
 * Read the stored role defensively. Catch malformed JSON and treat a missing
 * token or an unrecognized role as an incomplete session. Keep logout clearing
 * both stored values and both state values.
 *
 * Remove console.log(result) because the login response contains the bearer
 * token. Use a safe sign-in error message and keep tokens out of logs.
 *
 * Products, Product Management, Order Creation, and Quote Summary use the
 * context token for API calls. Their future role controls depend on a reliable
 * role after reload. A mocked browser check reproduced the stale-role issue
 * and verified that API calls still used the current token after reload.
 *
 * Verify by signing in with a different role from the stored role, reloading,
 * testing malformed stored JSON, and confirming logout clears the session.
 */
export const AuthProvider = ({children}) => {
    const [role, setRole] = useState(JSON.parse(localStorage.getItem(ROLE_KEY), "{}"));
    const [token, setToken] = useState(localStorage.getItem(TOKEN_KEY) || "");
    const navigation = useNavigate();
    const loginAttempt = async (data) => {
        try {
            const response = await fetch('/api/Auth/Login', {
                method: "POST",
                headers: { "Content-Type": "application/json" },//change cause of swagger??
                body: JSON.stringify(data)//serializer
            });
            if (!response.ok) {
                throw new Error('Login request failed: ${response.status}');
            }
            const result = await response.json();
            if (result) {
                setToken(result.token);
                setRole(result.role);
                localStorage.setItem(TOKEN_KEY, result.token);
                localStorage.setItem(ROLE_KEY, JSON.stringify(role));
                //router.navigate('/',{replace: true});//goes to index
                navigation('/');
                //window.location.reload();
            }
            console.log(result);
            //throw new Error(result.message);
        } catch (error) {
            console.log(error);
        }
        

    }
    const logout = () => {
            setToken("");
            setRole(null);
            localStorage.removeItem(ROLE_KEY);
            localStorage.removeItem(TOKEN_KEY);
        }
    return (
        <AuthContext.Provider value={{token, role, loginAttempt, logout}}>
            {children}
        </AuthContext.Provider>
    )
}



export const useAuth = ()=>{
    return useContext(AuthContext);
}
