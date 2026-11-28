import { createContext, useCallback, useContext, useState } from "react";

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

  return <AuthContext.Provider value={{ user, setUser, login, logout }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
