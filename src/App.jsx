import React from "react";
import Navbar from "./components/Navbar";
import Singin from "./components/Signup";
import Login from "./components/Login";
import CandleStickChart from "./components/CandleChart";


function App() {
  return (
    <>
      <Navbar />
      <CandleStickChart/>
      <Singin />
      <Login />
    
      {/* Routes */}
    </>
  );
}

export default App;
