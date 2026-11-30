import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../lib/market";

export const AuthContext = createContext(null);

function readUser() {
  try {
    const token = localStorage.getItem("token");
    const user = JSON.parse(localStorage.getItem("userdata") || "null");
    return token && user ? user : null;
  } catch {
    return null;
  }
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(readUser);

  const login = useCallback((token, userData) => {
    localStorage.setItem("token", token);
    localStorage.setItem("userdata", JSON.stringify(userData));
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("userdata");
    setUser(null);
  }, []);

  // Validate a saved session once on load; any 401 later logs out.
  useEffect(() => {
    if (localStorage.getItem("token")) {
      api("/auth/me")
        .then(({ user: u }) => {
          localStorage.setItem("userdata", JSON.stringify(u));
          setUser(u);
        })
        .catch(() => {});
    }
    window.addEventListener("bull:unauthorized", logout);
    return () => window.removeEventListener("bull:unauthorized", logout);
  }, [logout]);

  return <AuthContext.Provider value={{ user, setUser, login, logout }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
